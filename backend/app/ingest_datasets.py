"""Ingest all datasets from dataset/ into SQLite (food_items + OpenFoodFacts FTS5)."""

import csv
from pathlib import Path
import re
import sqlite3
import sys
import time
import pymupdf
from sqlalchemy.orm import Session

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent
DATASET_DIR = PROJECT_ROOT / "dataset"
OFF_DB_PATH = BASE_DIR / "data" / "openfoodfacts_local.db"

BACKEND_ROOT = BASE_DIR
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.models import FoodItem  # noqa: E402
from app.seed import seed_database  # noqa: E402
from app.services.nutrition import auto_categorize_food_group, generate_food_outcome, round1  # noqa: E402


def _to_float(val: str | None, default: float = 0.0) -> float:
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


def _ifct_category(code: str, name: str) -> str:
    prefix = code[:1].upper()
    mapping = {
        "A": "Grains & Breads",
        "B": "Protein & Dairy",
        "C": "Vegetables",
        "D": "Vegetables",
        "E": "Fruits",
        "F": "Vegetables",
        "G": "Oils & Fats",
        "H": "Oils & Fats",
        "I": "Snacks & Sweets",
        "J": "Vegetables",
        "L": "Protein & Dairy",
        "M": "Protein & Dairy",
        "N": "Protein & Dairy",
        "O": "Protein & Dairy",
        "P": "Protein & Dairy",
        "Q": "Protein & Dairy",
        "R": "Protein & Dairy",
        "S": "Oils & Fats",
    }
    return mapping.get(prefix) or auto_categorize_food_group(name)


def _packaged_category(cat: str, subcat: str, name: str) -> str:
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


def ingest_indian_1014(db: Session, existing_keys: set[tuple[str, str]]) -> int:
    csv_path = DATASET_DIR / "indian_foods_nutrition_1014.csv"
    if not csv_path.exists():
        return 0
    added = 0
    with csv_path.open("r", encoding="utf-8-sig", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            name = (row.get("food_name") or "").strip()[:160]
            if not name:
                continue
            key = (name.lower(), "indian_1014")
            if key in existing_keys:
                continue
            kcal = round1(_to_float(row.get("kcal_per_100g")))
            prot = round1(_to_float(row.get("protein_g")))
            carbs = round1(_to_float(row.get("carb_g")))
            fat = round1(_to_float(row.get("fat_g")))
            fiber = round1(_to_float(row.get("fibre_g")))
            sugar = round1(_to_float(row.get("freesugar_g")))
            sodium = round1(_to_float(row.get("sodium_mg")))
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
    db.commit()
    return added


def ingest_packaged_india(db: Session, existing_keys: set[tuple[str, str]]) -> int:
    csv_path = DATASET_DIR / "packaged_foods_india.csv"
    if not csv_path.exists():
        return 0
    added = 0
    with csv_path.open("r", encoding="utf-8-sig", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            raw_name = (row.get("Item name") or "").strip().replace("®", "").strip()
            brand = (row.get("Brand_Name") or "").strip()[:120] or None
            if not raw_name:
                continue
            full_name = f"{brand} {raw_name}".strip() if brand and brand.lower() not in raw_name.lower() else raw_name
            full_name = full_name[:160]
            key = (full_name.lower(), "packaged_india")
            if key in existing_keys:
                continue

            serving_g = _to_float(row.get("Serving_Size_g"), 100.0)
            if serving_g <= 0:
                serving_g = 100.0
            kcal = round1(_to_float(row.get("Calories_kcal")))
            carbs = round1(_to_float(row.get("Carbohydrates_g")))
            prot = round1(_to_float(row.get("Proteins_g")))
            fat = round1(_to_float(row.get("Total_Fat_g")))
            sat_fat = round1(_to_float(row.get("Saturated_Fat_g")))
            sugar = round1(_to_float(row.get("Sugar_g")))
            sodium = round1(_to_float(row.get("Sodium_mg")))
            fiber = round1(_to_float(row.get("Dietary_Fiber_g")))
            ingredients = (row.get("Ingredients") or "").strip()[:240] or None
            cat = _packaged_category(row.get("Category") or "", row.get("Sub_Category") or "", full_name)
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
    db.commit()
    return added


def _extract_ifct_lookup_tables(doc: pymupdf.Document) -> tuple[dict[str, float], dict[str, float]]:
    """Extract free sugar (Table 6) and sodium (Table 5) keyed by IFCT food_code."""
    sugars: dict[str, float] = {}
    sodium: dict[str, float] = {}

    # Table 6: Individual Sugars (PDF pages 209..224 -> indices 208..223)
    for pno in range(208, min(225, len(doc))):
        txt = doc[pno].get_text("text")
        lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
        i = 0
        while i < len(lines):
            if re.match(r"^[A-S]\d{3}$", lines[i]):
                code = lines[i]
                # collect trailing numeric values before next food code
                nums: list[float] = []
                j = i + 1
                while j < len(lines) and not re.match(r"^[A-S]\d{3}$", lines[j]) and not re.match(r"^[A-S]$", lines[j]):
                    if re.match(r"^\d+(?:\.\d+)?(?:±\d+(?:\.\d+)?)?$", lines[j]):
                        nums.append(_to_float(lines[j]))
                    j += 1
                if nums:
                    sugars[code] = round1(nums[-1])
                i = j
            else:
                i += 1

    # Table 5 facing pages: Sodium (NA) is second-to-last numeric column before Zinc (ZN)
    for pno in range(150, min(207, len(doc))):
        txt = doc[pno].get_text("text")
        if "Sodium" not in txt and "NA" not in txt:
            continue
        lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
        i = 0
        while i < len(lines):
            if re.match(r"^[A-S]\d{3}$", lines[i]):
                code = lines[i]
                nums = []
                j = i + 1
                while j < len(lines) and not re.match(r"^[A-S]\d{3}$", lines[j]) and not re.match(r"^[A-S]$", lines[j]):
                    if re.match(r"^\d+(?:\.\d+)?(?:±\d+(?:\.\d+)?)?$", lines[j]):
                        nums.append(_to_float(lines[j]))
                    j += 1
                # On Magnesium..Sodium..Zinc page, Sodium is second-to-last if >= 2 cols
                if len(nums) >= 2:
                    sodium[code] = round1(nums[-2])
                i = j
            else:
                i += 1

    return sugars, sodium


def ingest_ifct2017(db: Session, existing_keys: set[tuple[str, str]]) -> int:
    pdf_path = DATASET_DIR / "IFCT2017.pdf"
    if not pdf_path.exists():
        return 0

    doc = pymupdf.open(str(pdf_path))
    sugars_by_code, sodium_by_code = _extract_ifct_lookup_tables(doc)
    added = 0

    num_re = re.compile(r"^\d+(?:\.\d+)?(?:±\d+(?:\.\d+)?)?$")
    code_re = re.compile(r"^[A-S]\d{3}$")

    # Table 1: Proximate Principles & Dietary Fiber (PDF pages 41..68 -> indices 40..67)
    for pno in range(40, min(69, len(doc))):
        txt = doc[pno].get_text("text")
        has_fiber_cols = "FIBTG" in txt or "CHOAVLDF" in txt
        lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]

        i = 0
        while i < len(lines):
            if code_re.match(lines[i]):
                code = lines[i]
                j = i + 1
                name_parts: list[str] = []
                # Collect name lines until the region count integer (e.g. '1'..'6')
                while j < len(lines) and not re.match(r"^\d{1,2}$", lines[j]) and not code_re.match(lines[j]):
                    if num_re.match(lines[j]):
                        break
                    name_parts.append(lines[j])
                    j += 1

                # Skip the No. of Regions integer line
                if j < len(lines) and re.match(r"^\d{1,2}$", lines[j]):
                    j += 1

                nums: list[float] = []
                while j < len(lines) and not code_re.match(lines[j]) and not re.match(r"^[A-S]$", lines[j]):
                    if num_re.match(lines[j]):
                        nums.append(_to_float(lines[j]))
                    elif len(nums) > 0:
                        break
                    j += 1

                raw_name = re.sub(r"\s+", " ", " ".join(name_parts)).strip()
                if raw_name and len(nums) >= 5:
                    clean_name = f"{raw_name} [IFCT {code}]"[:160]
                    key = (clean_name.lower(), "ifct2017")
                    if key not in existing_keys:
                        if has_fiber_cols and len(nums) >= 9:
                            prot = round1(nums[1])
                            fat = round1(nums[3])
                            fiber = round1(nums[4])
                            carbs = round1(nums[7])
                            kj = nums[8]
                        elif has_fiber_cols and len(nums) >= 7:
                            prot = round1(nums[1])
                            fat = round1(nums[3])
                            fiber = round1(nums[4])
                            carbs = round1(nums[-2])
                            kj = nums[-1]
                        else:
                            prot = round1(nums[1])
                            fat = round1(nums[3])
                            fiber = 0.0
                            carbs = 0.0
                            kj = nums[4] if len(nums) >= 5 else 0.0

                        kcal = round1(kj / 4.184) if kj > 0 else round1(prot * 4 + carbs * 4 + fat * 9)
                        sugar = sugars_by_code.get(code, 0.0)
                        na = sodium_by_code.get(code, 0.0)
                        sat_fat = round1(fat * 0.3)
                        cat = _ifct_category(code, raw_name)
                        outcome = generate_food_outcome(kcal, prot, carbs, fat, sat_fat, fiber, sugar, na, cat)

                        db.add(
                            FoodItem(
                                name=clean_name,
                                brand=None,
                                category=cat,
                                region="India",
                                key_ingredients=f"IFCT 2017 Raw Food Composition ({code}) • per 100g",
                                food_outcome=outcome[:260],
                                serving_unit="100g",
                                serving_grams=100.0,
                                calories=kcal,
                                protein_g=prot,
                                carbs_g=carbs,
                                fat_g=fat,
                                saturated_fat_g=sat_fat,
                                fiber_g=fiber,
                                sugar_g=sugar,
                                sodium_mg=na,
                                source="ifct2017",
                                is_favorite=False,
                            )
                        )
                        existing_keys.add(key)
                        added += 1
                i = j
            else:
                i += 1
    db.commit()
    return added


def ingest_openfoodfacts_fts(force_rebuild: bool = False) -> int:
    """Stream the 14GB en.openfoodfacts.org.products.csv into an FTS5-indexed SQLite database."""
    tsv_path = DATASET_DIR / "en.openfoodfacts.org.products.csv"
    if not tsv_path.exists():
        return 0

    OFF_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    if OFF_DB_PATH.exists() and not force_rebuild:
        conn = sqlite3.connect(str(OFF_DB_PATH))
        try:
            cnt = conn.execute("SELECT COUNT(*) FROM off_products").fetchone()[0]
            if cnt > 0:
                return cnt
        except Exception:
            pass
        finally:
            conn.close()

    if OFF_DB_PATH.exists():
        OFF_DB_PATH.unlink()

    conn = sqlite3.connect(str(OFF_DB_PATH))
    conn.execute("PRAGMA journal_mode=OFF")
    conn.execute("PRAGMA synchronous=OFF")
    conn.execute("PRAGMA temp_store=MEMORY")
    conn.execute("PRAGMA cache_size=-131072")

    conn.execute(
        """
        CREATE TABLE off_products (
            id INTEGER PRIMARY KEY,
            code TEXT,
            product_name TEXT NOT NULL,
            brands TEXT,
            categories_en TEXT,
            countries_en TEXT,
            serving_size TEXT,
            calories REAL NOT NULL,
            protein_g REAL NOT NULL,
            carbs_g REAL NOT NULL,
            fat_g REAL NOT NULL,
            saturated_fat_g REAL NOT NULL,
            fiber_g REAL NOT NULL,
            sugar_g REAL NOT NULL,
            sodium_mg REAL NOT NULL
        )
        """
    )

    t0 = time.time()
    batch: list[tuple] = []
    inserted = 0

    with tsv_path.open("r", encoding="utf-8", errors="replace") as f:
        header = f.readline().rstrip("\r\n").split("\t")
        idx = {name: i for i, name in enumerate(header)}

        i_code = idx.get("code", 0)
        i_name = idx.get("product_name", 10)
        i_brands = idx.get("brands", 18)
        i_cats = idx.get("categories_en", 23)
        i_countries = idx.get("countries_en", 41)
        i_srv = idx.get("serving_size", 50)
        i_kcal = idx.get("energy-kcal_100g", 89)
        i_kj = idx.get("energy_100g", 90)
        i_fat = idx.get("fat_100g", 92)
        i_sat = idx.get("saturated-fat_100g", 93)
        i_carbs = idx.get("carbohydrates_100g", 129)
        i_sugar = idx.get("sugars_100g", 130)
        i_fiber = idx.get("fiber_100g", 146)
        i_prot = idx.get("proteins_100g", 150)
        i_na = idx.get("sodium_100g", 156)

        max_req = max(i_name, i_kcal, i_kj)

        for line in f:
            cols = line.rstrip("\r\n").split("\t")
            if len(cols) <= max_req:
                continue
            pname = cols[i_name].strip()
            if not pname:
                continue

            kcal_str = cols[i_kcal] if i_kcal < len(cols) else ""
            kj_str = cols[i_kj] if i_kj < len(cols) else ""
            kcal = 0.0
            if kcal_str:
                try:
                    kcal = float(kcal_str)
                except ValueError:
                    kcal = 0.0
            elif kj_str:
                try:
                    kcal = float(kj_str) / 4.184
                except ValueError:
                    kcal = 0.0

            if kcal <= 0 or kcal > 1200:
                continue

            def _num(pos: int, mult: float = 1.0) -> float:
                if pos >= len(cols) or not cols[pos]:
                    return 0.0
                try:
                    v = float(cols[pos]) * mult
                    return round(v, 1) if 0 <= v <= 100000 else 0.0
                except ValueError:
                    return 0.0

            batch.append(
                (
                    cols[i_code][:40] if i_code < len(cols) else "",
                    pname[:160],
                    cols[i_brands][:120] if i_brands < len(cols) else "",
                    cols[i_cats][:160] if i_cats < len(cols) else "",
                    cols[i_countries][:120] if i_countries < len(cols) else "",
                    cols[i_srv][:40] if i_srv < len(cols) else "",
                    round(kcal, 1),
                    _num(i_prot),
                    _num(i_carbs),
                    _num(i_fat),
                    _num(i_sat),
                    _num(i_fiber),
                    _num(i_sugar),
                    _num(i_na, 1000.0),
                )
            )
            if len(batch) >= 20000:
                conn.executemany(
                    """
                    INSERT INTO off_products (
                        code, product_name, brands, categories_en, countries_en, serving_size,
                        calories, protein_g, carbs_g, fat_g, saturated_fat_g, fiber_g, sugar_g, sodium_mg
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    batch,
                )
                inserted += len(batch)
                batch.clear()
                if inserted % 200000 == 0:
                    print(f"OFF ingested {inserted:,} products in {time.time() - t0:.1f}s...", flush=True)

    if batch:
        conn.executemany(
            """
            INSERT INTO off_products (
                code, product_name, brands, categories_en, countries_en, serving_size,
                calories, protein_g, carbs_g, fat_g, saturated_fat_g, fiber_g, sugar_g, sodium_mg
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            batch,
        )
        inserted += len(batch)

    conn.commit()
    print(f"Building FTS5 index over {inserted:,} OpenFoodFacts products...", flush=True)
    conn.execute(
        """
        CREATE VIRTUAL TABLE off_fts USING fts5(
            product_name,
            brands,
            categories_en,
            content='off_products',
            content_rowid='id',
            tokenize='unicode61'
        )
        """
    )
    conn.execute("INSERT INTO off_fts(off_fts) VALUES('rebuild')")
    conn.commit()
    conn.close()
    print(f"Completed OpenFoodFacts FTS5 index ({inserted:,} products) in {time.time() - t0:.1f}s", flush=True)
    return inserted


def run_all(include_openfoodfacts: bool = True, force_off: bool = False) -> dict[str, int]:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
        existing_keys = {(f.name.lower(), f.source) for f in db.query(FoodItem.name, FoodItem.source).all()}
        c_indian = ingest_indian_1014(db, existing_keys)
        c_pkg = ingest_packaged_india(db, existing_keys)
        c_ifct = ingest_ifct2017(db, existing_keys)
    finally:
        db.close()

    c_off = ingest_openfoodfacts_fts(force_rebuild=force_off) if include_openfoodfacts else 0
    return {
        "indian_1014_added": c_indian,
        "packaged_india_added": c_pkg,
        "ifct2017_added": c_ifct,
        "openfoodfacts_indexed": c_off,
    }


if __name__ == "__main__":
    summary = run_all(include_openfoodfacts=True, force_off="--rebuild-off" in sys.argv)
    print("INGESTION_SUMMARY:", summary)
