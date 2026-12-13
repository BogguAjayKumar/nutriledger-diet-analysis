"""Backend API integration tests using an isolated temporary SQLite database."""

from datetime import date
from pathlib import Path
import sys
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed_database  # noqa: E402


@pytest.fixture()
def client(tmp_path):
    db_file = tmp_path / "test_diet.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()
    seed_database(db)
    db.close()

    def override_get_db():
        s = TestingSessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_health_and_seeded_foods(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    foods = client.get("/api/foods").json()
    assert len(foods) >= 120

    north_foods = client.get("/api/foods", params={"region": "North India"}).json()
    north_names = {f["name"] for f in north_foods}
    assert {"Butter Chicken", "Rogan Josh", "Chole Bhature", "Dal Makhani"}.issubset(north_names)
    assert all(f["food_outcome"] for f in north_foods)

    ne_foods = client.get("/api/foods", params={"region": "Northeast India"}).json()
    assert {"Momos", "Thukpa", "Khar", "Smoked Pork with Bamboo Shoot"}.issubset({f["name"] for f in ne_foods})

    est = client.post(
        "/api/foods/estimate",
        json={
            "name": "Milk smoothie with banana",
            "ingredients_text": "Milk (410ml) , banana(2), peanut butter (1tsp) , channa (handful), groundnuts(handful), jaggery",
        },
    )
    assert est.status_code == 200
    est_data = est.json()
    assert len(est_data["breakdown"]) == 6
    assert all(b["matched_food_id"] is not None for b in est_data["breakdown"])
    assert est_data["calories"] > 600
    assert est_data["protein_g"] > 20
    assert "High-Protein" in est_data["food_outcome"]

    created_custom = client.post(
        "/api/foods",
        json={
            "name": "Quick Protein Bowl",
            "category": "Protein & Dairy",
            "calories": 320,
            "protein_g": 24,
            "carbs_g": 28,
            "fat_g": 10,
            "fiber_g": 6,
        },
    )
    assert created_custom.status_code == 201
    assert "High-Protein" in created_custom.json()["food_outcome"]

    saved = client.get("/api/saved-meals").json()
    assert len(saved) >= 4
    assert saved[0]["totals"]["calories"] > 0


def test_create_parse_duplicate_and_delete_meal_log(client: TestClient):
    today = date.today().isoformat()
    foods = client.get("/api/foods", params={"q": "Boiled Egg"}).json()
    egg_id = foods[0]["id"]

    # Create log referencing food_item_id -> auto scales & auto tags
    created = client.post(
        "/api/logs",
        json={
            "log_date": today,
            "meal_slot": "Breakfast",
            "food_name": "Boiled Egg",
            "food_item_id": egg_id,
            "servings": 3,
            "serving_unit": "piece",
            "source_tag": "Homemade",
        },
    )
    assert created.status_code == 201
    data = created.json()
    assert data["calories"] == pytest.approx(234.0, rel=0.01)
    assert "High Protein" in data["tags"]
    assert "Homemade" in data["tags"]

    # Natural-language parser
    parsed = client.post(
        "/api/logs/parse",
        json={"text": "2 boiled eggs, 150g paneer, 1 cup masala chai", "meal_slot": "Lunch"},
    )
    assert parsed.status_code == 200
    candidates = parsed.json()
    assert len(candidates) == 3
    assert candidates[0]["matched_food_id"] is not None
    assert candidates[1]["servings"] == pytest.approx(1.5, rel=0.01)

    # Full sentence parsing ("I had ... with ... and ...")
    sentence_res = client.post(
        "/api/logs/parse",
        json={"text": "I had 2 roti with butter chicken, 1 bowl curd and 1 rasgulla", "meal_slot": "Lunch"},
    )
    assert sentence_res.status_code == 200
    s_items = sentence_res.json()
    assert len(s_items) == 4
    assert [x["food_name"] for x in s_items] == [
        "Whole Wheat Roti (Chapati)",
        "Butter Chicken",
        "Plain Curd / Yogurt",
        "Rasgulla",
    ]
    assert s_items[0]["servings"] == 2.0

    # Duplicate
    dup = client.post(f"/api/logs/{data['id']}/duplicate", params={"target_date": today})
    assert dup.status_code == 201
    dup_id = dup.json()["id"]
    assert dup_id != data["id"]

    # Delete
    del_res = client.delete(f"/api/logs/{dup_id}")
    assert del_res.status_code == 204


def test_saved_meal_logging_targets_dashboard_and_reports(client: TestClient):
    today = date.today().isoformat()
    saved = client.get("/api/saved-meals").json()
    meal_id = saved[0]["id"]

    logged = client.post(
        f"/api/saved-meals/{meal_id}/log",
        json={"log_date": today, "meal_slot": "Breakfast", "multiplier": 1.0},
    )
    assert logged.status_code == 201
    assert len(logged.json()) >= 2

    # Apply preset target
    preset = client.post("/api/targets/preset/Fat Loss")
    assert preset.status_code == 200
    assert preset.json()["calories"] == 1650.0

    # Add water & weight
    w = client.post("/api/water", json={"log_date": today, "amount_ml": 500})
    assert w.status_code == 201
    wt = client.post("/api/weight", json={"log_date": today, "weight_kg": 71.2})
    assert wt.status_code == 201

    # Dashboard
    dash = client.get("/api/analytics/dashboard", params={"log_date": today})
    assert dash.status_code == 200
    dash_data = dash.json()
    assert dash_data["totals"]["calories"] > 0
    assert len(dash_data["budgets"]) == 9
    assert len(dash_data["weekly_trend"]) == 7

    # Reports & CSV export
    rep = client.get("/api/analytics/reports")
    assert rep.status_code == 200
    assert rep.json()["total_entries"] > 0

    csv_res = client.get("/api/analytics/export.csv")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "Calories (kcal)" in csv_res.text


def test_body_profile_minimum_target_and_photo_identification(client: TestClient):
    # Initially unconfigured
    prof_initial = client.get("/api/profile")
    assert prof_initial.status_code == 200
    assert prof_initial.json()["is_configured"] is False

    # Preview calculation from Age, Height, Weight
    preview = client.post(
        "/api/profile/preview",
        json={
            "age": 30,
            "height_cm": 175.0,
            "weight_kg": 76.0,
            "sex": "male",
            "activity_level": "moderate",
            "goal_type": "minimum",
        },
    )
    assert preview.status_code == 200
    p_data = preview.json()
    assert p_data["bmi"] == pytest.approx(24.8, abs=0.2)
    assert p_data["bmr_calories"] > 1600
    assert p_data["tdee_calories"] > p_data["bmr_calories"]
    assert p_data["minimum_calories"] >= p_data["bmr_calories"]
    assert p_data["recommended_target"]["calories"] == p_data["minimum_calories"]
    assert p_data["recommended_target"]["water_ml"] >= 2500

    # Save profile & auto-apply to daily target
    saved_prof = client.put(
        "/api/profile",
        json={
            "age": 30,
            "height_cm": 175.0,
            "weight_kg": 76.0,
            "sex": "male",
            "activity_level": "moderate",
            "goal_type": "minimum",
            "apply_target": True,
        },
    )
    assert saved_prof.status_code == 200
    sp_data = saved_prof.json()
    assert sp_data["is_configured"] is True
    assert sp_data["applied_target"]["calories"] == p_data["minimum_calories"]
    assert sp_data["applied_target"]["preset_name"] == "Personal Minimum"

    # Food photo identification using a generated PNG image
    import pymupdf

    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 32, 32), False)
    pix.set_rect(pix.irect, (210, 95, 45))  # Warm curry orange-red plate tone
    png_bytes = pix.tobytes("png")

    ident = client.post(
        "/api/logs/identify-photo",
        files={"file": ("butter_chicken_plate.png", png_bytes, "image/png")},
        data={"hint": "2 roti with butter chicken", "vision_provider": "local"},
    )
    assert ident.status_code == 200
    id_data = ident.json()
    assert id_data["method"] == "local_visual"
    assert id_data["photo_url"].startswith("/uploads/")
    assert len(id_data["detected_tags"]) >= 1
    assert len(id_data["candidates"]) >= 2
    cand_names = [c["food_name"] for c in id_data["candidates"]]
    assert "Butter Chicken" in cand_names
    assert "Whole Wheat Roti (Chapati)" in cand_names
