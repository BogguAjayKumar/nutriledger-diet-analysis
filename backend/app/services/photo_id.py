"""Food photo identification via optional Vision AI (Gemini/OpenAI) and offline visual catalog matching."""

import base64
import json
import os
import re
from typing import Any

import httpx
import numpy as np

from ..models import FoodItem
from ..schemas import PhotoFoodCandidate, PhotoIdentifyResponse
from .nutrition import generate_food_outcome, parse_meal_text, round1

# Visual color-profile keywords mapped to food catalog words
VISUAL_COLOR_FOOD_HINTS: dict[str, tuple[str, ...]] = {
    "curry_orange_red": (
        "butter chicken", "paneer", "tikka", "dal makhani", "rajma", "chole",
        "pav bhaji", "sambar", "curry", "masala", "rogan josh", "tandoori", "biryani",
    ),
    "golden_fried_bread": (
        "roti", "chapati", "paratha", "naan", "dosa", "samosa", "poha", "puri",
        "jalebi", "pakora", "bhature", "oats", "bread", "toast", "omelette", "khichdi",
    ),
    "green_leafy": (
        "palak", "spinach", "salad", "saag", "chutney", "okra", "bhindi",
        "cucumber", "avocado", "vegetable", "sabzi", "pesto", "sprout",
    ),
    "white_cream_grain": (
        "rice", "idli", "curd", "yogurt", "milk", "lassi", "rasgulla",
        "boiled egg", "egg", "upma", "paneer", "tofu", "coconut",
    ),
    "dark_beverage_sweet": (
        "chai", "coffee", "tea", "gulab jamun", "chocolate", "brownie",
        "rajma", "black", "dal", "mutton",
    ),
}


def _extract_visual_features(image_bytes: bytes) -> dict[str, Any]:
    """Decode image pixels with PyMuPDF and compute color/plate composition metrics."""
    default_features = {
        "curry_orange_red": 0.2,
        "golden_fried_bread": 0.25,
        "green_leafy": 0.1,
        "white_cream_grain": 0.2,
        "dark_beverage_sweet": 0.1,
        "quadrant_diversity": 0.3,
        "decoded": False,
    }
    try:
        import pymupdf  # type: ignore

        pix = pymupdf.Pixmap(image_bytes)
        if pix.n - pix.alpha > 3 or pix.colorspace is None or pix.colorspace.n != 3:
            pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        if pix.alpha:
            pix = pymupdf.Pixmap(pix, 0)

        w, h = pix.width, pix.height
        arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape((h, w, 3))
        # Downsample to speed up analysis cleanly
        step_y = max(1, h // 96)
        step_x = max(1, w // 96)
        sample = arr[::step_y, ::step_x, :].astype(np.float32)

        r = sample[:, :, 0]
        g = sample[:, :, 1]
        b = sample[:, :, 2]
        brightness = (r + g + b) / 3.0

        # Color buckets tailored to plated dishes
        curry_mask = (r > 135) & (r > g + 18) & (g >= b - 10) & (b < 140)
        golden_mask = (r > 140) & (g > 105) & (b < 130) & (np.abs(r - g) < 65) & (r >= b + 20)
        green_mask = (g > r + 10) & (g > b + 8) & (g > 60)
        white_mask = (brightness > 185) & (np.maximum(np.abs(r - g), np.abs(g - b)) < 32)
        dark_mask = brightness < 68

        # Quadrant color diversity (high => mixed plate / thali)
        sh, sw = sample.shape[:2]
        qh, qw = max(1, sh // 2), max(1, sw // 2)
        q_means = [
            sample[:qh, :qw].mean(axis=(0, 1)),
            sample[:qh, qw:].mean(axis=(0, 1)),
            sample[qh:, :qw].mean(axis=(0, 1)),
            sample[qh:, qw:].mean(axis=(0, 1)),
        ]
        q_std = float(np.std(q_means, axis=0).mean()) / 60.0

        return {
            "curry_orange_red": float(curry_mask.mean()),
            "golden_fried_bread": float(golden_mask.mean()),
            "green_leafy": float(green_mask.mean()),
            "white_cream_grain": float(white_mask.mean()),
            "dark_beverage_sweet": float(dark_mask.mean()),
            "quadrant_diversity": min(1.0, q_std),
            "decoded": True,
        }
    except Exception:
        return default_features


def _filename_tokens(filename: str) -> list[str]:
    stem = os.path.splitext(os.path.basename(filename or ""))[0].lower()
    raw_tokens = re.split(r"[^a-z]+", stem)
    ignore = {"img", "image", "photo", "pic", "picture", "meal", "food", "dsc", "pxl", "screenshot", "whatsapp", "jpeg", "jpg", "png"}
    return [t for t in raw_tokens if len(t) >= 3 and t not in ignore]


def _food_to_candidate(food: FoodItem, score: int, reason: str, servings: float = 1.0) -> PhotoFoodCandidate:
    return PhotoFoodCandidate(
        matched_food_id=food.id,
        food_name=food.name,
        category=food.category,
        region=food.region,
        servings=servings,
        serving_unit=food.serving_unit,
        calories=round1(food.calories * servings),
        protein_g=round1(food.protein_g * servings),
        carbs_g=round1(food.carbs_g * servings),
        fat_g=round1(food.fat_g * servings),
        saturated_fat_g=round1(food.saturated_fat_g * servings),
        fiber_g=round1(food.fiber_g * servings),
        sugar_g=round1(food.sugar_g * servings),
        sodium_mg=round1(food.sodium_mg * servings),
        confidence_score=max(15, min(98, score)),
        match_reason=reason,
        food_outcome=food.food_outcome,
    )


def _identify_locally(
    image_bytes: bytes,
    filename: str,
    hint: str,
    foods: list[FoodItem],
) -> tuple[str, list[str], list[PhotoFoodCandidate]]:
    features = _extract_visual_features(image_bytes)
    fn_tokens = _filename_tokens(filename)

    detected_tags: list[str] = []
    if features["curry_orange_red"] >= 0.14:
        detected_tags.append("Curry / Gravy Tones")
    if features["golden_fried_bread"] >= 0.16:
        detected_tags.append("Golden Bread / Grain")
    if features["green_leafy"] >= 0.09:
        detected_tags.append("Greens / Salad / Herbs")
    if features["white_cream_grain"] >= 0.18:
        detected_tags.append("Rice / Dairy / Idli Tones")
    if features["dark_beverage_sweet"] >= 0.22:
        detected_tags.append("Roasted / Chai / Dark Tones")
    if features["quadrant_diversity"] >= 0.35:
        detected_tags.append("Multi-Item Plate")
    if not detected_tags:
        detected_tags.append("Balanced Plate Tones")

    candidates: list[PhotoFoodCandidate] = []
    used_ids: set[int] = set()

    # 1. If user typed a hint (e.g., "2 idli sambar"), parse it directly first
    if hint and hint.strip():
        parsed = parse_meal_text(hint.strip(), foods)
        by_id = {f.id: f for f in foods}
        for p in parsed:
            food_obj = by_id.get(p.matched_food_id) if p.matched_food_id else None
            if food_obj and food_obj.id not in used_ids:
                used_ids.add(food_obj.id)
                candidates.append(
                    _food_to_candidate(
                        food_obj,
                        score=92 if p.confidence == "exact" else 78,
                        reason=f"Matched from photo hint: '{p.raw_segment}'",
                        servings=p.servings,
                    )
                )

    # 2. Score all foods using filename tokens, hint keywords, and visual color profile
    hint_tokens = [t for t in re.split(r"[^a-z0-9]+", (hint or "").lower()) if len(t) >= 3]
    scored: list[tuple[float, FoodItem, str]] = []

    for f in foods:
        if f.id in used_ids:
            continue
        hay = f"{f.name} {f.category} {f.region} {f.key_ingredients or ''}".lower()
        score = 0.0
        reasons: list[str] = []

        # Filename matches are strong hints
        fn_hits = [tok for tok in fn_tokens if tok in hay]
        if fn_hits:
            score += 48.0 + 12.0 * len(fn_hits)
            reasons.append(f"Photo name ({', '.join(fn_hits)})")

        # Hint keyword matches
        h_hits = [tok for tok in hint_tokens if tok in hay]
        if h_hits:
            score += 36.0 + 10.0 * len(h_hits)
            reasons.append(f"Hint ({', '.join(h_hits)})")

        # Visual color profile matching
        visual_boost = 0.0
        visual_label = None
        for bucket, words in VISUAL_COLOR_FOOD_HINTS.items():
            weight = float(features.get(bucket, 0.0))
            if weight >= 0.08 and any(w in hay for w in words):
                b_score = weight * 85.0
                if b_score > visual_boost:
                    visual_boost = b_score
                    visual_label = bucket.replace("_", " ")
        if visual_boost > 0:
            score += visual_boost
            reasons.append(f"Visual match ({visual_label})")

        # Prefer curated everyday/regional items slightly on ties
        if f.source == "seed":
            score += 6.0
        elif f.source == "indian_1014":
            score += 3.0
        if f.is_favorite:
            score += 5.0

        if score >= 14.0:
            scored.append((score, f, " + ".join(reasons) if reasons else "Visual plate profile"))

    scored.sort(key=lambda x: x[0], reverse=True)
    for raw_score, f, reason in scored[: 8 - len(candidates)]:
        conf = int(min(89, max(35, round(raw_score))))
        candidates.append(_food_to_candidate(f, score=conf, reason=reason, servings=1.0))

    # Fallback if catalog had low match
    if not candidates:
        for f in foods[:6]:
            candidates.append(_food_to_candidate(f, score=40, reason="Popular catalog dish", servings=1.0))

    summary_parts = [t.lower() for t in detected_tags[:3]]
    visual_summary = (
        f"Visual plate scan detected {', '.join(summary_parts)}. "
        "Select the matching dish(es) below or add a quick hint to refine."
    )
    return visual_summary, detected_tags, candidates


def _extract_json_block(text: str) -> dict[str, Any] | None:
    cleaned = text.strip()
    if "```" in cleaned:
        m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
        if m:
            cleaned = m.group(1)
    try:
        return json.loads(cleaned)
    except Exception:
        m = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if m:
            try:
                return json.loads(m.group(0))
            except Exception:
                return None
    return None


def _map_ai_dishes_to_candidates(
    ai_data: dict[str, Any], foods: list[FoodItem]
) -> tuple[str, list[str], list[PhotoFoodCandidate]]:
    dishes = ai_data.get("dishes") or []
    summary = str(ai_data.get("meal_summary") or "AI Vision identified items from your meal photo.")
    tags = [str(t) for t in (ai_data.get("detected_tags") or ["AI Vision Scan"])][:5]
    by_id = {f.id: f for f in foods}
    candidates: list[PhotoFoodCandidate] = []

    for d in dishes[:10]:
        name = str(d.get("name") or "").strip()
        if not name:
            continue
        servings = float(d.get("servings") or 1.0)
        unit = str(d.get("serving_unit") or "serving")
        conf = int(min(99, max(50, round(float(d.get("confidence") or 0.85) * 100))))

        # Try matching AI dish name to our local catalog for verified nutrients
        parsed = parse_meal_text(name, foods)
        matched_food = by_id.get(parsed[0].matched_food_id) if parsed and parsed[0].matched_food_id else None
        if matched_food:
            cand = _food_to_candidate(
                matched_food,
                score=conf,
                reason=f"AI Vision detected '{name}' → matched catalog",
                servings=max(0.25, servings),
            )
            candidates.append(cand)
        else:
            cal = round1(d.get("calories") or 220)
            prot = round1(d.get("protein_g") or 8)
            carbs = round1(d.get("carbs_g") or 26)
            fat = round1(d.get("fat_g") or 9)
            fib = round1(d.get("fiber_g") or 3)
            sug = round1(d.get("sugar_g") or 3)
            na = round1(d.get("sodium_mg") or 320)
            candidates.append(
                PhotoFoodCandidate(
                    matched_food_id=None,
                    food_name=name,
                    category=str(d.get("category") or "Mixed Meals"),
                    region="Everyday",
                    servings=max(0.25, servings),
                    serving_unit=unit,
                    calories=cal,
                    protein_g=prot,
                    carbs_g=carbs,
                    fat_g=fat,
                    saturated_fat_g=round1(fat * 0.35),
                    fiber_g=fib,
                    sugar_g=sug,
                    sodium_mg=na,
                    confidence_score=conf,
                    match_reason="AI Vision estimate",
                    food_outcome=generate_food_outcome(cal, prot, carbs, fat, round1(fat * 0.35), fib, sug, na, "Mixed Meals"),
                )
            )
    return summary, tags, candidates


VISION_PROMPT = (
    "Identify every food item or dish visible in this meal photo. "
    "Return ONLY valid JSON with keys: "
    '{"meal_summary": "short 1-sentence description", '
    '"detected_tags": ["tag1", "tag2"], '
    '"dishes": [{"name": "Dish Name", "servings": 1.0, "serving_unit": "bowl", '
    '"category": "Mixed Meals", "calories": 250, "protein_g": 10, "carbs_g": 30, '
    '"fat_g": 9, "fiber_g": 4, "sugar_g": 3, "sodium_mg": 400, "confidence": 0.9}]}.'
)


async def _try_gemini_vision(
    image_bytes: bytes, mime_type: str, api_key: str, hint: str
) -> dict[str, Any] | None:
    b64 = base64.b64encode(image_bytes).decode("ascii")
    prompt = VISION_PROMPT + (f" User hint: {hint}" if hint else "")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={api_key}"
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": mime_type, "data": b64}},
                ]
            }
        ],
        "generationConfig": {"temperature": 0.2},
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code != 200:
                return None
            data = resp.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            return _extract_json_block(text)
    except Exception:
        return None


async def _try_openai_vision(
    image_bytes: bytes, mime_type: str, api_key: str, hint: str
) -> dict[str, Any] | None:
    b64 = base64.b64encode(image_bytes).decode("ascii")
    prompt = VISION_PROMPT + (f" User hint: {hint}" if hint else "")
    payload = {
        "model": "gpt-4o-mini",
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64}"}},
                ],
            }
        ],
        "max_tokens": 700,
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json=payload,
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
            text = data["choices"][0]["message"]["content"]
            return _extract_json_block(text)
    except Exception:
        return None


async def identify_food_photo(
    image_bytes: bytes,
    filename: str,
    photo_url: str,
    foods: list[FoodItem],
    hint: str = "",
    vision_provider: str = "auto",
    api_key: str | None = None,
) -> PhotoIdentifyResponse:
    """Identify dishes from a food photo using Vision AI when configured, or offline visual matching."""
    ext = os.path.splitext(filename or "")[1].lower()
    mime_map = {".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"}
    mime_type = mime_map.get(ext, "image/jpeg")

    clean_key = (api_key or "").strip()
    gemini_key = clean_key if (vision_provider == "gemini" or (vision_provider == "auto" and clean_key.startswith("AIza"))) else os.environ.get("GEMINI_API_KEY", "").strip()
    openai_key = clean_key if (vision_provider == "openai" or (vision_provider == "auto" and clean_key.startswith("sk-"))) else os.environ.get("OPENAI_API_KEY", "").strip()

    if vision_provider != "local":
        if gemini_key:
            ai_json = await _try_gemini_vision(image_bytes, mime_type, gemini_key, hint)
            if ai_json and ai_json.get("dishes"):
                summary, tags, cands = _map_ai_dishes_to_candidates(ai_json, foods)
                if cands:
                    return PhotoIdentifyResponse(
                        photo_url=photo_url,
                        method="gemini_vision",
                        visual_summary=summary,
                        detected_tags=tags,
                        candidates=cands,
                    )
        if openai_key:
            ai_json = await _try_openai_vision(image_bytes, mime_type, openai_key, hint)
            if ai_json and ai_json.get("dishes"):
                summary, tags, cands = _map_ai_dishes_to_candidates(ai_json, foods)
                if cands:
                    return PhotoIdentifyResponse(
                        photo_url=photo_url,
                        method="openai_vision",
                        visual_summary=summary,
                        detected_tags=tags,
                        candidates=cands,
                    )

    summary, tags, cands = _identify_locally(image_bytes, filename, hint, foods)
    return PhotoIdentifyResponse(
        photo_url=photo_url,
        method="local_visual",
        visual_summary=summary,
        detected_tags=tags,
        candidates=cands,
    )
