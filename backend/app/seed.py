"""Initial reference food catalog, starter saved meal templates, and default targets (no mock logs)."""

from sqlalchemy.orm import Session
from .database import RESOURCES_DIR
from .models import DailyTarget, FoodItem, SavedMeal, SavedMealItem
from .seed_catalog import SEED_FOODS
from .services.csv_datasets import ingest_indian_1014_csv, ingest_packaged_india_csv


def seed_database(db: Session) -> None:
    """Populate reference food catalog, default targets, and starter saved meal templates."""
    target = db.query(DailyTarget).first()
    if not target:
        db.add(DailyTarget(preset_name="Maintenance"))
        db.commit()

    existing_by_name = {f.name: f for f in db.query(FoodItem).all()}
    changed = False
    for f in SEED_FOODS:
        existing = existing_by_name.get(f["name"])
        if not existing:
            db.add(FoodItem(**f, source="seed"))
            changed = True
        else:
            if f.get("region") and existing.region == "Everyday" and f["region"] != "Everyday":
                existing.region = f["region"]
                changed = True
            if f.get("key_ingredients") and not existing.key_ingredients:
                existing.key_ingredients = f["key_ingredients"]
                changed = True
            if f.get("food_outcome") and not existing.food_outcome:
                existing.food_outcome = f["food_outcome"]
                changed = True
    if changed:
        db.commit()

    dataset_dir = RESOURCES_DIR / "dataset"
    if dataset_dir.exists():
        has_indian_1014 = db.query(FoodItem.id).filter(FoodItem.source == "indian_1014").first()
        has_pkg_india = db.query(FoodItem.id).filter(FoodItem.source == "packaged_india").first()
        if not has_indian_1014 or not has_pkg_india:
            existing_keys = {(f.name.lower(), f.source) for f in db.query(FoodItem.name, FoodItem.source).all()}
            if not has_indian_1014:
                ingest_indian_1014_csv(db, dataset_dir, existing_keys)
            if not has_pkg_india:
                ingest_packaged_india_csv(db, dataset_dir, existing_keys)

    food_by_name = {f.name: f for f in db.query(FoodItem).all()}

    if db.query(SavedMeal).count() == 0:
        combos = [
            {
                "name": "Morning Protein Breakfast",
                "default_meal_slot": "Breakfast",
                "default_source_tag": "Homemade",
                "notes": "Quick high-protein start to the day",
                "items": [("Boiled Egg", 2.0), ("Whole Wheat Bread", 2.0), ("Black Coffee (Unsweetened)", 1.0)],
            },
            {
                "name": "Power Oats Bowl",
                "default_meal_slot": "Breakfast",
                "default_source_tag": "Homemade",
                "notes": "Oats + Whey + Banana + Almonds",
                "items": [("Rolled Oats (Dry)", 1.0), ("Whey Protein Isolate", 1.0), ("Banana (Medium)", 1.0), ("Almonds (Raw)", 0.5)],
            },
            {
                "name": "Classic Dal Roti Lunch",
                "default_meal_slot": "Lunch",
                "default_source_tag": "Homemade",
                "notes": "Balanced home-cooked Indian thali",
                "items": [("Whole Wheat Roti (Chapati)", 2.0), ("Yellow Dal Tadka", 1.0), ("Mixed Vegetable Sabzi", 1.0), ("Plain Curd / Yogurt", 1.0)],
            },
            {
                "name": "Evening Chai & Makhana",
                "default_meal_slot": "Snacks",
                "default_source_tag": "Homemade",
                "notes": "Light tea-time snack",
                "items": [("Masala Chai (With Milk & Sugar)", 1.0), ("Roasted Makhana (Fox Nuts)", 1.0)],
            },
        ]
        for combo in combos:
            sm = SavedMeal(
                name=combo["name"],
                default_meal_slot=combo["default_meal_slot"],
                default_source_tag=combo["default_source_tag"],
                notes=combo["notes"],
            )
            db.add(sm)
            db.flush()
            for fname, qty in combo["items"]:
                food = food_by_name.get(fname)
                if food:
                    db.add(SavedMealItem(saved_meal_id=sm.id, food_item_id=food.id, servings=qty))
        db.commit()
