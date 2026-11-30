"""Lightweight CSV dataset importers (no PDF/heavy dependencies) for bundled Indian food datasets."""

import csv
from pathlib import Path
import re
from sqlalchemy.orm import Session
from ..models import FoodItem
from .nutrition import auto_categorize_food_group, generate_food_outcome, round1


def to_float(val: str | None, default: float = 0.0) -> float:
    if not val:
        return default
    cleaned = str(val).strip().split("±")[0].replace(",", "")
    m = re.search(r"-?\d+(?:\.\d+)?", cleaned)
    if not m:
        return default
    try:
        v = float(m.group(0))
        return v if v >= 0 else default
    except ValueError:
        return default


def packaged_category(cat: str, subcat: str, name: str) -> str:
    combined = f"{cat} {subcat} {name}".lower()
    if any(k in combined for k in ("biscuit", "cookie", "chip", "namkeen", "snack", "chocolate", "candy", "sweet", "cake", "ice cream")):
        return "Snacks & Sweets"
    if any(k in combined for k in ("drink", "juice", "beverage", "tea", "coffee", "soda", "cola", "water")):
        return "Beverages"
    if any(k in combined for k in ("milk", "paneer", "curd", "yogurt", "cheese", "protein", "butter", "ghee", "oil")):
        if "oil" in combined or "ghee" in combined or "butter" in combined:
            return "Oils & Fats"
        return "Protein & Dairy"
    if any(k in combined for k in ("noodle", "pasta", "oat", "cereal", "bread", "rice", "flour", "atta", "vermicelli")):
        return "Grains & Breads"
    return auto_categorize_food_group(name)


def ingest_indian_1014_csv(db: Session, dataset_dir: Path, existing_keys: set[tuple[str, str]]) -> int:
    csv_path = dataset_dir / "indian_foods_nutrition_1014.csv"
    if not csv_path.exists():
        return 0
    added = 0
    with csv_path.open("r", encoding="utf-8-sig", errors="replace", newline="") as f:
        for row in csv.DictReader(f):
            name = (row.get("food_name") or "").strip()[:160]
            if not name:
                continue
            key = (name.lower(), "indian_1014")
            if key in existing_keys:
                continue
            kcal = round1(to_float(row.get("kcal_per_100g")))
            prot = round1(to_float(row.get("protein_g")))
            carbs = round1(to_float(row.get("carb_g")))
            fat = round1(to_float(row.get("fat_g")))
            fiber = round1(to_float(row.get("fibre_g")))
            sugar = round1(to_float(row.get("freesugar_g")))
            sodium = round1(to_float(row.get("sodium_mg")))
            cat = auto_categorize_food_group(name)
            outcome = generate_food_outcome(kcal, prot, carbs, fat, round1(fat * 0.35), fiber, sugar, sodium, cat)
            db.add(
                FoodItem(
                    name=name,
                    brand=None,
                    category=cat,
                    region="India",
                    key_ingredients=f"Indian Recipe Dataset ({row.get('food_code', '').strip()}) • per 100g",
                    food_outcome=outcome[:260],
                    serving_unit="100g",
                    serving_grams=100.0,
                    calories=kcal,
                    protein_g=prot,
                    carbs_g=carbs,
                    fat_g=fat,
                    saturated_fat_g=round1(fat * 0.35),
                    fiber_g=fiber,
                    sugar_g=sugar,
                    sodium_mg=sodium,
                    source="indian_1014",
                    is_favorite=False,
                )
            )
            existing_keys.add(key)
            added += 1
    if added:
        db.commit()
    return added


def ingest_packaged_india_csv(db: Session, dataset_dir: Path, existing_keys: set[tuple[str, str]]) -> int:
    csv_path = dataset_dir / "packaged_foods_india.csv"
    if not csv_path.exists():
        return 0
    added = 0
    with csv_path.open("r", encoding="utf-8-sig", errors="replace", newline="") as f:
        for row in csv.DictReader(f):
            raw_name = (row.get("Item name") or "").strip().replace("®", "").strip()
            brand = (row.get("Brand_Name") or "").strip()[:120] or None
            if not raw_name:
                continue
            full_name = f"{brand} {raw_name}".strip() if brand and brand.lower() not in raw_name.lower() else raw_name
            full_name = full_name[:160]
            key = (full_name.lower(), "packaged_india")
            if key in existing_keys:
                continue

            serving_g = to_float(row.get("Serving_Size_g"), 100.0)
            if serving_g <= 0:
                serving_g = 100.0
            kcal = round1(to_float(row.get("Calories_kcal")))
            carbs = round1(to_float(row.get("Carbohydrates_g")))
            prot = round1(to_float(row.get("Proteins_g")))
            fat = round1(to_float(row.get("Total_Fat_g")))
            sat_fat = round1(to_float(row.get("Saturated_Fat_g")))
            sugar = round1(to_float(row.get("Sugar_g")))
            sodium = round1(to_float(row.get("Sodium_mg")))
            fiber = round1(to_float(row.get("Dietary_Fiber_g")))
            ingredients = (row.get("Ingredients") or "").strip()[:240] or None
            cat = packaged_category(row.get("Category") or "", row.get("Sub_Category") or "", full_name)
            outcome = generate_food_outcome(kcal, prot, carbs, fat, sat_fat, fiber, sugar, sodium, cat)

            db.add(
                FoodItem(
                    name=full_name,
                    brand=brand,
                    category=cat,
                    region="India",
                    key_ingredients=ingredients,
                    food_outcome=outcome[:260],
                    serving_unit="100g" if serving_g == 100 else f"{int(serving_g)}g",
                    serving_grams=serving_g,
                    calories=kcal,
                    protein_g=prot,
                    carbs_g=carbs,
                    fat_g=fat,
                    saturated_fat_g=sat_fat,
                    fiber_g=fiber,
                    sugar_g=sugar,
                    sodium_mg=sodium,
                    source="packaged_india",
                    is_favorite=False,
                )
            )
            existing_keys.add(key)
            added += 1
    if added:
        db.commit()
    return added
