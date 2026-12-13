"""Nutrition calculation, auto-tagging, natural-language parsing, and Open Food Facts search."""

from difflib import SequenceMatcher
import re
import sqlite3
import httpx
from ..database import DATA_DIR
from ..models import FoodItem
from ..schemas import (
    DailyTargetUpdate,
    FoodEstimateResponse,
    NutrientProfile,
    OpenFoodFactsItem,
    ParsedMealCandidate,
    ProfileTargetCalculation,
)

OFF_LOCAL_DB_PATH = DATA_DIR / "openfoodfacts_local.db"

FOOD_GROUP_KEYWORDS: dict[str, tuple[str, ...]] = {
    "Protein & Dairy": (
        "egg", "chicken", "paneer", "tofu", "fish", "salmon", "tuna", "mutton",
        "dal", "lentil", "rajma", "chole", "chickpea", "curd", "yogurt", "milk",
        "cheese", "whey", "protein", "soy", "sprout", "meat", "prawn",
        "rogan", "machher", "jhol", "vindaloo", "chettinad", "dalma", "pork",
    ),
    "Grains & Breads": (
        "roti", "chapati", "paratha", "naan", "rice", "biryani", "pulao", "oat",
        "bread", "toast", "idli", "dosa", "poha", "upma", "pasta", "noodle",
        "quinoa", "millets", "bhakri", "bajra", "jowar", "sabudana", "cereal", "muesli",
    ),
    "Fruits": (
        "banana", "apple", "mango", "orange", "berry", "berries", "papaya",
        "watermelon", "grape", "guava", "pomegranate", "avocado", "fruit",
    ),
    "Vegetables": (
        "salad", "broccoli", "spinach", "palak", "bhindi", "okra", "carrot",
        "cucumber", "tomato", "potato", "aloo", "gobi", "cauliflower", "beans",
        "sabzi", "veg", "vegetable", "mushroom", "khar",
    ),
    "Beverages": (
        "coffee", "tea", "chai", "latte", "juice", "smoothie", "shake",
        "buttermilk", "chaas", "lassi", "cola", "soda", "drink", "coconut water",
    ),
    "Oils & Fats": (
        "ghee", "butter", "oil", "peanut butter", "almond", "walnut", "cashew",
        "nuts", "seeds", "chia", "flax", "mayo", "cream",
    ),
    "Snacks & Sweets": (
        "biscuit", "cookie", "cake", "chocolate", "ice cream", "samosa", "pakora",
        "chips", "namkeen", "gulab", "laddu", "jalebi", "halwa", "brownie",
        "pizza", "burger", "fries", "maggi", "pastry", "donut", "bar",
        "dhokla", "rasgulla", "bhutte",
    ),
}

UNIT_WORDS = {
    "cup", "cups", "bowl", "bowls", "piece", "pieces", "pc", "pcs",
    "slice", "slices", "tbsp", "tablespoon", "tablespoons", "tsp", "teaspoon",
    "teaspoons", "glass", "glasses", "plate", "plates", "scoop", "scoops",
    "serving", "servings", "packet", "pack", "bar", "handful", "katori",
}

FRACTION_WORDS = {
    "half": 0.5,
    "quarter": 0.25,
    "a": 1.0,
    "an": 1.0,
    "one": 1.0,
    "two": 2.0,
    "three": 3.0,
    "four": 4.0,
    "five": 5.0,
    "six": 6.0,
}


def round1(val: float) -> float:
    return round(float(val or 0.0), 1)


def scale_nutrients(food: FoodItem, servings: float) -> NutrientProfile:
    return NutrientProfile(
        calories=round1(food.calories * servings),
        protein_g=round1(food.protein_g * servings),
        carbs_g=round1(food.carbs_g * servings),
        fat_g=round1(food.fat_g * servings),
        saturated_fat_g=round1(food.saturated_fat_g * servings),
        fiber_g=round1(food.fiber_g * servings),
        sugar_g=round1(food.sugar_g * servings),
        sodium_mg=round1(food.sodium_mg * servings),
    )


def auto_categorize_food_group(food_name: str, explicit_group: str | None = None) -> str:
    if explicit_group and explicit_group.strip():
        return explicit_group.strip()
    lowered = food_name.lower()
    for group, keywords in FOOD_GROUP_KEYWORDS.items():
        if any(kw in lowered for kw in keywords):
            return group
    return "Mixed Meals"


def auto_generate_tags(
    source_tag: str,
    calories: float,
    protein_g: float,
    fat_g: float,
    fiber_g: float,
    sugar_g: float,
    sodium_mg: float,
    existing_tags: list[str] | None = None,
) -> list[str]:
    tags: list[str] = []
    seen: set[str] = set()

    def add_tag(tag: str) -> None:
        clean = tag.strip()
        if clean and clean.lower() not in seen:
            seen.add(clean.lower())
            tags.append(clean)

    for t in existing_tags or []:
        add_tag(t)

    add_tag(source_tag)

    if protein_g >= 15 or (calories > 0 and (protein_g * 4 / calories) >= 0.25):
        add_tag("High Protein")
    if fiber_g >= 5:
        add_tag("High Fiber")
    if sugar_g >= 12:
        add_tag("High Sugar")
    if sodium_mg >= 500:
        add_tag("High Sodium")
    if fat_g >= 18:
        add_tag("High Fat")
    if 0 < calories <= 150:
        add_tag("Light")

    return tags


COMMON_ALIASES: dict[str, str] = {
    "rice": "Steamed White Rice",
    "roti": "Whole Wheat Roti (Chapati)",
    "rotis": "Whole Wheat Roti (Chapati)",
    "chapati": "Whole Wheat Roti (Chapati)",
    "chapatis": "Whole Wheat Roti (Chapati)",
    "curd": "Plain Curd / Yogurt",
    "yogurt": "Plain Curd / Yogurt",
    "dal": "Yellow Dal Tadka",
    "chai": "Masala Chai (With Milk & Sugar)",
    "tea": "Masala Chai (With Milk & Sugar)",
    "coffee": "Black Coffee (Unsweetened)",
    "egg": "Boiled Egg",
    "eggs": "Boiled Egg",
    "idli": "Idli (Steamed)",
    "idlis": "Idli (Steamed)",
    "dosa": "Masala Dosa",
    "poha": "Vegetable Poha",
    "oats": "Rolled Oats (Dry)",
    "sabzi": "Mixed Vegetable Sabzi",
    "salad": "Cucumber Tomato Kachumber Salad",
    "milk": "Toned Milk",
    "whole milk": "Whole Milk",
    "skim milk": "Skim Milk",
    "almond milk": "Almond Milk (Unsweetened)",
    "soy milk": "Soy Milk (Unsweetened)",
    "ghee": "Desi Ghee",
    "momo": "Momos",
    "samosa": "Samosa (1 Piece)",
    "chana": "Roasted Chana (Bengal Gram)",
    "channa": "Roasted Chana (Bengal Gram)",
    "roasted chana": "Roasted Chana (Bengal Gram)",
    "roasted channa": "Roasted Chana (Bengal Gram)",
    "groundnut": "Groundnuts / Peanuts (Roasted)",
    "groundnuts": "Groundnuts / Peanuts (Roasted)",
    "peanut": "Groundnuts / Peanuts (Roasted)",
    "peanuts": "Groundnuts / Peanuts (Roasted)",
    "jaggery": "Jaggery (Gud)",
    "gud": "Jaggery (Gud)",
    "peanut butter": "Peanut Butter",
    "banana": "Banana (Medium)",
    "bananas": "Banana (Medium)",
    "apple": "Apple (Medium)",
    "mango": "Mango (Ripe)",
    "orange": "Orange (Medium)",
    "ice cream": "Vanilla Ice Cream",
    "vanilla ice cream": "Vanilla Ice Cream",
    "chocolate ice cream": "Chocolate Ice Cream",
    "kulfi": "Kulfi (Malai / Mango)",
    "chicken": "Grilled Chicken Breast",
    "salmon": "Grilled Salmon",
    "tuna": "Tuna (Canned in Water)",
    "prawns": "Prawns / Shrimp (Cooked)",
    "shrimp": "Prawns / Shrimp (Cooked)",
    "mutton": "Mutton / Lamb Curry",
    "pizza": "Margherita Pizza (2 Slices)",
    "burger": "Chicken Burger",
    "fries": "French Fries (Medium)",
    "popcorn": "Air-Popped Popcorn",
    "cola": "Cola / Carbonated Soft Drink",
    "coke": "Cola / Carbonated Soft Drink",
    "honey": "Honey",
    "sugar": "Sugar (White/Brown)",
    "dates": "Dates (Khajoor)",
    "date": "Dates (Khajoor)",
    "raisins": "Raisins (Kishmish)",
    "almonds": "Almonds (Raw)",
    "walnuts": "Walnuts",
    "cashews": "Cashews (Kaju)",
    "chia": "Chia Seeds",
    "flax": "Flax Seeds (Alsi)",
}

UNIT_GRAM_EQUIV: dict[str, float] = {
    "g": 1.0,
    "gm": 1.0,
    "gms": 1.0,
    "gram": 1.0,
    "grams": 1.0,
    "ml": 1.0,
    "l": 1000.0,
    "kg": 1000.0,
    "tsp": 5.0,
    "teaspoon": 5.0,
    "teaspoons": 5.0,
    "tbsp": 15.0,
    "tablespoon": 15.0,
    "tablespoons": 15.0,
    "cup": 240.0,
    "cups": 240.0,
    "glass": 240.0,
    "glasses": 240.0,
    "bowl": 180.0,
    "bowls": 180.0,
    "katori": 150.0,
    "handful": 30.0,
}

SENTENCE_FILLER_RE = re.compile(
    r"^(?:(?:today|yesterday|this\s+morning|this\s+afternoon|this\s+evening|tonight|just|now|"
    r"for\s+(?:breakfast|lunch|dinner|snacks?|brunch)|"
    r"i\s+(?:have\s+)?(?:had|ate|eat|took|drank|consumed)|"
    r"we\s+(?:had|ate)|had|ate|took|drank|some)\b[\s,:-]*)+",
    flags=re.IGNORECASE,
)


def _strip_sentence_fillers(text: str) -> str:
    cleaned = text.strip().rstrip(".!?")
    cleaned = SENTENCE_FILLER_RE.sub("", cleaned).strip()
    return cleaned


def _score_food_match(query: str, food_name: str) -> float:
    q = query.lower().strip()
    q_singular = q[:-1] if len(q) > 3 and q.endswith("s") and not q.endswith("ss") else q
    f = food_name.lower().strip()
    f_base = re.sub(r"\s*\([^)]*\)", "", f).strip()

    if q in COMMON_ALIASES and food_name == COMMON_ALIASES[q]:
        return 0.99

    if q == f or q == f_base or q_singular == f_base:
        return 1.0
    if f_base.startswith(q) or f.startswith(q) or f_base.startswith(q_singular):
        return 0.92 + 0.06 * (len(q) / max(len(f_base), 1))
    if q in f_base or q_singular in f_base:
        return 0.85 + 0.06 * (len(q) / max(len(f_base), 1))
    q_tokens = set(re.findall(r"[a-z0-9]+", q))
    f_tokens = set(re.findall(r"[a-z0-9]+", f))
    overlap = len(q_tokens & f_tokens) / max(len(q_tokens | f_tokens), 1)
    seq = SequenceMatcher(None, q, f).ratio()
    return 0.6 * overlap + 0.4 * seq


def _best_food_match(query: str, foods: list[FoodItem]) -> tuple[FoodItem | None, float]:
    best_food: FoodItem | None = None
    best_score = 0.0
    for food in foods:
        score = _score_food_match(query, food.name)
        if food.source in ("seed", "custom"):
            score += 0.015
        if score > best_score:
            best_score = score
            best_food = food
    return best_food, best_score


def _parse_qty_and_unit(spec: str) -> tuple[float, str | None, float | None]:
    """Parse specs like '410ml', '2', '1tsp', '1.5 tbsp', 'handful' into (qty, unit, grams_override)."""
    s = spec.strip().lower()
    if not s:
        return 1.0, None, None
    if s in UNIT_WORDS or s in UNIT_GRAM_EQUIV:
        g = UNIT_GRAM_EQUIV.get(s)
        return 1.0, s, g

    m = re.match(r"^(\d+(?:\.\d+)?|\d+/\d+|half|quarter|a|an|one|two|three|four|five|six)\s*([a-z]+)?$", s)
    if not m:
        return 1.0, None, None

    raw_qty = m.group(1)
    unit = m.group(2)
    if "/" in raw_qty:
        num, den = raw_qty.split("/", 1)
        qty = float(num) / max(float(den), 1.0)
    elif raw_qty in FRACTION_WORDS:
        qty = FRACTION_WORDS[raw_qty]
    else:
        qty = float(raw_qty)

    if unit in ("g", "gm", "gms", "gram", "grams", "ml"):
        return qty, unit, qty
    if unit in ("l", "kg"):
        return qty, unit, qty * 1000.0
    if unit and unit in UNIT_GRAM_EQUIV:
        return qty, unit, qty * UNIT_GRAM_EQUIV[unit]
    return qty, unit, None


def parse_meal_text(text: str, foods: list[FoodItem]) -> list[ParsedMealCandidate]:
    """Parse meal sentences or ingredient lists like 'Milk (410ml), banana(2), peanut butter (1tsp)'."""
    cleaned_input = _strip_sentence_fillers(text)
    normalized = re.sub(r"\s+(?:and|\+|&|plus|also|then)\s+", ", ", cleaned_input, flags=re.IGNORECASE)
    raw_segments = [seg.strip() for seg in re.split(r"[,;\n]+", normalized) if seg.strip()]

    # Expand "X with Y" when it is not a single known dish (e.g., "2 roti with butter chicken")
    segments: list[str] = []
    for seg in raw_segments:
        seg_clean = _strip_sentence_fillers(seg)
        if not seg_clean:
            continue
        if re.search(r"\s+with\s+", seg_clean, flags=re.IGNORECASE):
            _, direct_score = _best_food_match(seg_clean, foods)
            if direct_score < 0.78:
                parts = [p.strip() for p in re.split(r"\s+with\s+", seg_clean, flags=re.IGNORECASE) if p.strip()]
                segments.extend(parts)
                continue
        segments.append(seg_clean)

    candidates: list[ParsedMealCandidate] = []

    for seg in segments:
        servings = 1.0
        spec_unit: str | None = None
        grams_override: float | None = None
        working = _strip_sentence_fillers(seg)
        if not working:
            continue

        # Pattern 1: "Milk (410ml)", "banana(2)", "channa (handful)", "peanut butter (1tsp)"
        paren_match = re.match(r"^(.+?)\s*\(([^)]+)\)\s*$", working)
        if paren_match:
            working = paren_match.group(1).strip()
            servings, spec_unit, grams_override = _parse_qty_and_unit(paren_match.group(2))
        else:
            # Pattern 2: "410ml milk", "1tsp peanut butter", "150g paneer"
            gram_match = re.match(r"^(\d+(?:\.\d+)?)\s*(g|gm|gms|grams|ml|tsp|tbsp|cup|cups|bowl|bowls|glass|glasses|handful)\b\s*(?:of\s+)?(.+)$", working, re.IGNORECASE)
            if gram_match:
                qty_val = float(gram_match.group(1))
                spec_unit = gram_match.group(2).lower()
                working = gram_match.group(3).strip()
                servings = qty_val
                if spec_unit in UNIT_GRAM_EQUIV:
                    grams_override = qty_val * UNIT_GRAM_EQUIV[spec_unit]
            else:
                # Pattern 3: "handful channa" or "2 boiled eggs"
                first_word = working.split(maxsplit=1)
                if len(first_word) == 2 and first_word[0].lower() in UNIT_WORDS:
                    spec_unit = first_word[0].lower()
                    servings = 1.0
                    grams_override = UNIT_GRAM_EQUIV.get(spec_unit)
                    working = first_word[1].strip()
                else:
                    qty_match = re.match(r"^(\d+(?:\.\d+)?|\d+/\d+|half|quarter|a|an|one|two|three|four|five|six)\b\s*(.*)$", working, re.IGNORECASE)
                    if qty_match:
                        raw_qty = qty_match.group(1).lower()
                        rest = qty_match.group(2).strip()
                        if "/" in raw_qty:
                            num, den = raw_qty.split("/", 1)
                            servings = float(num) / max(float(den), 1.0)
                        elif raw_qty in FRACTION_WORDS:
                            servings = FRACTION_WORDS[raw_qty]
                        else:
                            servings = float(raw_qty)

                        rest_parts = rest.split(maxsplit=1)
                        if rest_parts and rest_parts[0].lower() in UNIT_WORDS and len(rest_parts) > 1:
                            spec_unit = rest_parts[0].lower()
                            grams_override = servings * UNIT_GRAM_EQUIV[spec_unit] if spec_unit in UNIT_GRAM_EQUIV else None
                            rest = rest_parts[1].strip()
                            if rest.lower().startswith("of "):
                                rest = rest[3:].strip()
                        working = rest or seg

        best_food, best_score = _best_food_match(working, foods)

        if best_food is not None and best_score >= 0.42:
            eff_servings = servings
            # Respect unit match when e.g. 'handful' == 'handful' or 'cup' == 'cup', otherwise convert via grams
            unit_matches = spec_unit and (
                spec_unit.rstrip("s") == best_food.serving_unit.lower().rstrip("s")
            )
            if not unit_matches and grams_override is not None and best_food.serving_grams > 0:
                eff_servings = round(grams_override / best_food.serving_grams, 2)
            scaled = scale_nutrients(best_food, eff_servings)
            confidence = "exact" if best_score >= 0.85 else "fuzzy"
            candidates.append(
                ParsedMealCandidate(
                    raw_segment=seg,
                    matched_food_id=best_food.id,
                    food_name=best_food.name,
                    servings=round(eff_servings, 2),
                    serving_unit=best_food.serving_unit,
                    food_group=best_food.category,
                    calories=scaled.calories,
                    protein_g=scaled.protein_g,
                    carbs_g=scaled.carbs_g,
                    fat_g=scaled.fat_g,
                    saturated_fat_g=scaled.saturated_fat_g,
                    fiber_g=scaled.fiber_g,
                    sugar_g=scaled.sugar_g,
                    sodium_mg=scaled.sodium_mg,
                    confidence=confidence,
                )
            )
        else:
            food_group = auto_categorize_food_group(working)
            est_servings = round(grams_override / 100.0, 2) if grams_override else servings
            candidates.append(
                ParsedMealCandidate(
                    raw_segment=seg,
                    matched_food_id=None,
                    food_name=working.title(),
                    servings=est_servings,
                    serving_unit="100g" if grams_override else "serving",
                    food_group=food_group,
                    calories=round1(180.0 * est_servings),
                    protein_g=round1(6.0 * est_servings),
                    carbs_g=round1(22.0 * est_servings),
                    fat_g=round1(7.0 * est_servings),
                    saturated_fat_g=round1(2.0 * est_servings),
                    fiber_g=round1(2.5 * est_servings),
                    sugar_g=round1(3.0 * est_servings),
                    sodium_mg=round1(180.0 * est_servings),
                    confidence="estimated",
                )
            )

    return candidates


def generate_food_outcome(
    calories: float,
    protein_g: float,
    carbs_g: float,
    fat_g: float,
    saturated_fat_g: float,
    fiber_g: float,
    sugar_g: float,
    sodium_mg: float,
    category: str = "Mixed Meals",
) -> str:
    """Automatically describe the nutritional outcome & best use case of a food."""
    highlights: list[str] = []
    notes: list[str] = []

    if protein_g >= 20:
        highlights.append(f"High-Protein ({protein_g:.0f}g)")
    elif protein_g >= 10:
        highlights.append(f"Good Protein ({protein_g:.0f}g)")

    if fiber_g >= 6:
        highlights.append(f"High-Fiber ({fiber_g:.0f}g)")
    elif fiber_g >= 3:
        highlights.append("Steady Fiber")

    if calories >= 550:
        highlights.append("Energy-Dense Fuel")
    elif 0 < calories <= 150:
        highlights.append("Light & Low-Calorie")

    if fat_g >= 20 and saturated_fat_g >= 8:
        notes.append("rich in dairy/saturated fat")
    elif fat_g >= 18:
        notes.append("rich in healthy/dietary fats")
    elif fat_g <= 3 and calories > 0:
        notes.append("very low fat")

    if sugar_g >= 22:
        notes.append(f"high sugar ({sugar_g:.0f}g — fast energy boost)")
    elif sugar_g >= 12:
        notes.append("moderate natural/added sugars")

    if sodium_mg >= 650:
        notes.append("high sodium")

    if protein_g >= 18 and calories >= 450:
        fit = "great for muscle gain or post-workout recovery"
    elif protein_g >= 12 and calories <= 380 and sugar_g < 12:
        fit = "ideal for fat loss & lasting fullness"
    elif fiber_g >= 5 and sugar_g < 15:
        fit = "supports gut health & steady blood sugar"
    elif sugar_g >= 20 and protein_g < 8:
        fit = "best as a portioned sweet treat or quick energy"
    else:
        fit = f"balanced {category.lower()} choice for daily nutrition"

    headline = " & ".join(highlights) if highlights else "Everyday Nutrition"
    detail_parts = notes + [fit]
    return f"{headline} • {', '.join(detail_parts).capitalize()}"


def estimate_custom_food(
    name: str,
    ingredients_text: str,
    foods: list[FoodItem],
    explicit_category: str | None = None,
) -> FoodEstimateResponse:
    """Calculate total nutrition and food outcome from an ingredients list or dish name."""
    source_text = ingredients_text.strip() or name.strip()
    breakdown = parse_meal_text(source_text, foods) if source_text else []

    food_by_id = {f.id: f for f in foods}
    calories = sum(b.calories for b in breakdown)
    protein_g = sum(b.protein_g for b in breakdown)
    carbs_g = sum(b.carbs_g for b in breakdown)
    fat_g = sum(b.fat_g for b in breakdown)
    saturated_fat_g = sum(b.saturated_fat_g for b in breakdown)
    fiber_g = sum(b.fiber_g for b in breakdown)
    sugar_g = sum(b.sugar_g for b in breakdown)
    sodium_mg = sum(b.sodium_mg for b in breakdown)

    serving_grams = 0.0
    for b in breakdown:
        if b.matched_food_id and b.matched_food_id in food_by_id:
            serving_grams += b.servings * food_by_id[b.matched_food_id].serving_grams
        else:
            serving_grams += b.servings * 100.0
    serving_grams = round1(serving_grams) if serving_grams > 0 else 100.0

    category = auto_categorize_food_group(name or source_text, explicit_category)
    outcome = generate_food_outcome(
        calories=round1(calories),
        protein_g=round1(protein_g),
        carbs_g=round1(carbs_g),
        fat_g=round1(fat_g),
        saturated_fat_g=round1(saturated_fat_g),
        fiber_g=round1(fiber_g),
        sugar_g=round1(sugar_g),
        sodium_mg=round1(sodium_mg),
        category=category,
    )
    return FoodEstimateResponse(
        calories=round1(calories),
        protein_g=round1(protein_g),
        carbs_g=round1(carbs_g),
        fat_g=round1(fat_g),
        saturated_fat_g=round1(saturated_fat_g),
        fiber_g=round1(fiber_g),
        sugar_g=round1(sugar_g),
        sodium_mg=round1(sodium_mg),
        serving_grams=serving_grams,
        category=category,
        food_outcome=outcome,
        breakdown=breakdown,
    )


def get_local_off_count() -> int:
    if not OFF_LOCAL_DB_PATH.exists():
        return 0
    try:
        conn = sqlite3.connect(str(OFF_LOCAL_DB_PATH), timeout=1.0)
        try:
            row = conn.execute("SELECT COUNT(*) FROM off_products").fetchone()
            return int(row[0]) if row else 0
        finally:
            conn.close()
    except Exception:
        return 0


def search_local_open_food_facts(query: str, limit: int = 20) -> list[OpenFoodFactsItem]:
    """Query the local FTS5-indexed 14GB Open Food Facts SQLite catalog."""
    if not OFF_LOCAL_DB_PATH.exists():
        return []
    tokens = re.findall(r"[A-Za-z0-9]+", query.strip())
    if not tokens:
        return []
    fts_expr = " AND ".join(f'"{t}"*' for t in tokens[:6])
    try:
        conn = sqlite3.connect(str(OFF_LOCAL_DB_PATH), timeout=2.0)
        conn.row_factory = sqlite3.Row
        try:
            rows = conn.execute(
                """
                SELECT p.product_name, p.brands, p.categories_en, p.countries_en, p.serving_size,
                       p.calories, p.protein_g, p.carbs_g, p.fat_g, p.saturated_fat_g,
                       p.fiber_g, p.sugar_g, p.sodium_mg
                FROM off_fts f
                JOIN off_products p ON p.id = f.rowid
                WHERE off_fts MATCH ?
                LIMIT ?
                """,
                (fts_expr, limit),
            ).fetchall()
        finally:
            conn.close()
    except Exception:
        return []

    results: list[OpenFoodFactsItem] = []
    for r in rows:
        name = (r["product_name"] or "").strip()
        if not name:
            continue
        cat = auto_categorize_food_group(f"{name} {r['categories_en'] or ''}")
        kcal = round1(r["calories"])
        prot = round1(r["protein_g"])
        carbs = round1(r["carbs_g"])
        fat = round1(r["fat_g"])
        sat = round1(r["saturated_fat_g"])
        fib = round1(r["fiber_g"])
        sug = round1(r["sugar_g"])
        na = round1(r["sodium_mg"])
        outcome = generate_food_outcome(kcal, prot, carbs, fat, sat, fib, sug, na, cat)
        results.append(
            OpenFoodFactsItem(
                name=name[:160],
                brand=(r["brands"] or None),
                category=cat,
                serving_unit="100g",
                serving_grams=100.0,
                calories=kcal,
                protein_g=prot,
                carbs_g=carbs,
                fat_g=fat,
                saturated_fat_g=sat,
                fiber_g=fib,
                sugar_g=sug,
                sodium_mg=na,
                key_ingredients=(r["categories_en"] or None),
                food_outcome=outcome,
                countries=(r["countries_en"] or None),
            )
        )
    return results


async def search_open_food_facts(query: str, limit: int = 12) -> list[OpenFoodFactsItem]:
    """Query local 14GB Open Food Facts FTS5 index first, falling back to live web API."""
    local_hits = search_local_open_food_facts(query, limit=limit)
    if local_hits:
        return local_hits

    url = "https://world.openfoodfacts.org/cgi/search.pl"
    params = {
        "search_terms": query,
        "search_simple": 1,
        "action": "process",
        "json": 1,
        "page_size": limit,
        "fields": "product_name,brands,nutriments,categories_tags",
    }
    try:
        async with httpx.AsyncClient(timeout=6.5) as client:
            resp = await client.get(url, params=params, headers={"User-Agent": "DietExpenseTracker/1.0"})
            resp.raise_for_status()
            data = resp.json()
    except Exception:
        return []

    results: list[OpenFoodFactsItem] = []
    for prod in data.get("products", []):
        name = (prod.get("product_name") or "").strip()
        if not name:
            continue
        nutr = prod.get("nutriments") or {}
        kcal = float(nutr.get("energy-kcal_100g") or nutr.get("energy-kcal") or 0.0)
        if kcal <= 0 and nutr.get("energy_100g"):
            kcal = float(nutr["energy_100g"]) / 4.184
        cat = auto_categorize_food_group(name)
        prot = round1(nutr.get("proteins_100g") or 0.0)
        carbs = round1(nutr.get("carbohydrates_100g") or 0.0)
        fat = round1(nutr.get("fat_100g") or 0.0)
        sat = round1(nutr.get("saturated-fat_100g") or 0.0)
        fib = round1(nutr.get("fiber_100g") or 0.0)
        sug = round1(nutr.get("sugars_100g") or 0.0)
        na = round1(float(nutr.get("sodium_100g") or 0.0) * 1000.0)
        results.append(
            OpenFoodFactsItem(
                name=name[:160],
                brand=(prod.get("brands") or None),
                category=cat,
                serving_unit="100g",
                serving_grams=100.0,
                calories=round1(kcal),
                protein_g=prot,
                carbs_g=carbs,
                fat_g=fat,
                saturated_fat_g=sat,
                fiber_g=fib,
                sugar_g=sug,
                sodium_mg=na,
                food_outcome=generate_food_outcome(round1(kcal), prot, carbs, fat, sat, fib, sug, na, cat),
            )
        )
    return results


ACTIVITY_MULTIPLIERS: dict[str, float] = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
}


def calculate_targets_from_profile(
    age: int,
    height_cm: float,
    weight_kg: float,
    sex: str = "unspecified",
    activity_level: str = "light",
    goal_type: str = "minimum",
) -> ProfileTargetCalculation:
    """Calculate BMI, BMR, TDEE, and minimum safe daily targets matching age, height, and weight."""
    height_m = max(height_cm / 100.0, 0.8)
    bmi = round1(weight_kg / (height_m * height_m))
    if bmi < 18.5:
        bmi_category = "Underweight"
    elif bmi < 25.0:
        bmi_category = "Healthy Weight"
    elif bmi < 30.0:
        bmi_category = "Overweight"
    else:
        bmi_category = "Obese"

    healthy_min_kg = round1(18.5 * (height_m * height_m))
    healthy_max_kg = round1(24.9 * (height_m * height_m))

    # Mifflin-St Jeor equation directly integrates weight, height, and age
    sex_offset = 5 if sex == "male" else (-161 if sex == "female" else -78)
    bmr = round((10.0 * weight_kg) + (6.25 * height_cm) - (5.0 * age) + sex_offset)
    bmr = max(bmr, 900)

    mult = ACTIVITY_MULTIPLIERS.get(activity_level, 1.375)
    tdee = round(bmr * mult)

    safe_floor = 1400 if sex == "male" else (1200 if sex == "female" else 1300)
    if age < 18:
        safe_floor = max(safe_floor, 1500)

    # Minimum safe daily target matching all three factors (never starves below BMR/safe floor;
    # for underweight users, minimum target is at least TDEE so they don't lose needed mass).
    if bmi < 18.5:
        minimum_calories = float(max(safe_floor, tdee))
    else:
        minimum_calories = float(max(safe_floor, min(tdee, max(bmr, tdee - 400))))

    if goal_type == "maintenance":
        target_calories = float(max(safe_floor, tdee))
        preset_label = "Personal Maintenance"
    elif goal_type == "muscle_gain":
        target_calories = float(max(safe_floor, tdee + 300))
        preset_label = "Personal Muscle Gain"
    else:
        target_calories = minimum_calories
        preset_label = "Personal Minimum"

    # Reference weight prevents inflated protein for high BMI while honoring weight + age
    ref_weight = (
        min(weight_kg, healthy_max_kg + 0.25 * (weight_kg - healthy_max_kg))
        if bmi > 27.0
        else weight_kg
    )
    protein_factor = 1.45 if goal_type == "muscle_gain" else (1.15 if goal_type == "minimum" else 1.0)
    if age >= 50:
        protein_factor = max(protein_factor, 1.15)  # Higher protein floor for adults 50+
    protein_g = round(max(45.0, ref_weight * protein_factor))

    fat_g = round(max(40.0, (target_calories * 0.28) / 9.0))
    sat_fat_g = round(max(12.0, (target_calories * 0.09) / 9.0))
    remaining_cal = max(target_calories - (protein_g * 4.0) - (fat_g * 9.0), 360.0)
    carbs_g = round(max(90.0, remaining_cal / 4.0))

    base_fiber = 30.0 if sex == "male" else (25.0 if sex == "female" else 28.0)
    if age >= 50:
        base_fiber = max(22.0, base_fiber - 2.0)
    fiber_g = round(max(base_fiber, (target_calories / 1000.0) * 14.0))

    sugar_g = round(min(50.0, max(22.0, (target_calories * 0.08) / 4.0)))
    sodium_mg = 2000.0 if age >= 51 else 2300.0
    water_ml = int(round(max(1800.0, min(4200.0, weight_kg * 35.0)) / 50.0) * 50)

    explanation = [
        f"Age ({age} yrs), Height ({height_cm:.0f} cm), and Weight ({weight_kg:.1f} kg) give a BMI of {bmi} ({bmi_category}; healthy range {healthy_min_kg}–{healthy_max_kg} kg).",
        f"Resting BMR is {bmr} kcal/day and estimated daily maintenance (TDEE) is {tdee} kcal/day.",
        f"Minimum safe target matching all 3 factors is {minimum_calories:.0f} kcal/day, with at least {protein_g}g protein, {fiber_g}g fiber, and {water_ml} ml water.",
    ]

    return ProfileTargetCalculation(
        bmi=bmi,
        bmi_category=bmi_category,
        healthy_weight_min_kg=healthy_min_kg,
        healthy_weight_max_kg=healthy_max_kg,
        bmr_calories=float(bmr),
        tdee_calories=float(tdee),
        minimum_calories=minimum_calories,
        recommended_target=DailyTargetUpdate(
            preset_name=preset_label,
            calories=target_calories,
            protein_g=float(protein_g),
            carbs_g=float(carbs_g),
            fat_g=float(fat_g),
            saturated_fat_g=float(sat_fat_g),
            fiber_g=float(fiber_g),
            sugar_g=float(sugar_g),
            sodium_mg=float(sodium_mg),
            water_ml=water_ml,
        ),
        explanation=explanation,
    )
