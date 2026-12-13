"""Endpoints for Meal Ledger, Natural-Language Meal Parse, Photo Upload, Water & Weight logs."""

from datetime import date
from pathlib import Path
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session
from ..database import UPLOADS_DIR, get_db
from ..models import FoodItem, MealLog, WaterLog, WeightLog
from ..schemas import (
    MealLogCreate,
    MealLogOut,
    MealLogUpdate,
    MealParseRequest,
    ParsedMealCandidate,
    PhotoIdentifyResponse,
    WaterLogCreate,
    WaterLogOut,
    WeightLogCreate,
    WeightLogOut,
)
from ..services.analytics import serialize_meal_log
from ..services.nutrition import (
    auto_categorize_food_group,
    auto_generate_tags,
    parse_meal_text,
    round1,
    scale_nutrients,
)
from ..services.photo_id import identify_food_photo

router = APIRouter(prefix="/api", tags=["Meal, Water & Weight Logs"])

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


@router.get("/logs", response_model=list[MealLogOut])
def list_meal_logs(
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    meal_slot: str | None = Query(default=None),
    source_tag: str | None = Query(default=None),
    food_group: str | None = Query(default=None),
    q: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(MealLog)
    if start_date:
        query = query.filter(MealLog.log_date >= start_date)
    if end_date:
        query = query.filter(MealLog.log_date <= end_date)
    if meal_slot and meal_slot != "All":
        query = query.filter(MealLog.meal_slot == meal_slot)
    if source_tag and source_tag != "All":
        query = query.filter(MealLog.source_tag == source_tag)
    if food_group and food_group != "All":
        query = query.filter(MealLog.food_group == food_group)
    if q:
        pattern = f"%{q.strip()}%"
        query = query.filter(
            MealLog.food_name.ilike(pattern)
            | MealLog.tags.ilike(pattern)
            | MealLog.notes.ilike(pattern)
        )
    logs = query.order_by(MealLog.log_date.desc(), MealLog.created_at.desc(), MealLog.id.desc()).all()
    return [serialize_meal_log(l) for l in logs]


@router.post("/logs", response_model=MealLogOut, status_code=status.HTTP_201_CREATED)
def create_meal_log(payload: MealLogCreate, db: Session = Depends(get_db)):
    food_item = db.get(FoodItem, payload.food_item_id) if payload.food_item_id else None
    if payload.food_item_id and not food_item:
        raise HTTPException(status_code=404, detail="Referenced food item not found")

    if food_item and payload.calories is None:
        scaled = scale_nutrients(food_item, payload.servings)
        nutrients = scaled.model_dump()
        serving_unit = payload.serving_unit or food_item.serving_unit
        food_group = auto_categorize_food_group(payload.food_name, payload.food_group or food_item.category)
    else:
        nutrients = {
            "calories": round1(payload.calories or 0.0),
            "protein_g": round1(payload.protein_g or 0.0),
            "carbs_g": round1(payload.carbs_g or 0.0),
            "fat_g": round1(payload.fat_g or 0.0),
            "saturated_fat_g": round1(payload.saturated_fat_g or 0.0),
            "fiber_g": round1(payload.fiber_g or 0.0),
            "sugar_g": round1(payload.sugar_g or 0.0),
            "sodium_mg": round1(payload.sodium_mg or 0.0),
        }
        serving_unit = payload.serving_unit
        food_group = auto_categorize_food_group(
            payload.food_name, payload.food_group or (food_item.category if food_item else None)
        )

    tags = auto_generate_tags(
        source_tag=payload.source_tag,
        calories=nutrients["calories"],
        protein_g=nutrients["protein_g"],
        fat_g=nutrients["fat_g"],
        fiber_g=nutrients["fiber_g"],
        sugar_g=nutrients["sugar_g"],
        sodium_mg=nutrients["sodium_mg"],
        existing_tags=payload.tags,
    )

    log = MealLog(
        log_date=payload.log_date,
        meal_slot=payload.meal_slot,
        food_name=payload.food_name.strip(),
        food_item_id=payload.food_item_id,
        servings=payload.servings,
        serving_unit=serving_unit,
        source_tag=payload.source_tag,
        food_group=food_group,
        tags=",".join(tags),
        notes=payload.notes,
        photo_url=payload.photo_url,
        **nutrients,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return serialize_meal_log(log)


@router.post("/logs/parse", response_model=list[ParsedMealCandidate])
def parse_meal_description(payload: MealParseRequest, db: Session = Depends(get_db)):
    foods = db.query(FoodItem).all()
    return parse_meal_text(payload.text, foods)


@router.post("/logs/{log_id}/duplicate", response_model=MealLogOut, status_code=status.HTTP_201_CREATED)
def duplicate_meal_log(
    log_id: int,
    target_date: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    src = db.get(MealLog, log_id)
    if not src:
        raise HTTPException(status_code=404, detail="Meal log not found")
    dup = MealLog(
        log_date=target_date or date.today().isoformat(),
        meal_slot=src.meal_slot,
        food_name=src.food_name,
        food_item_id=src.food_item_id,
        servings=src.servings,
        serving_unit=src.serving_unit,
        source_tag=src.source_tag,
        food_group=src.food_group,
        tags=src.tags,
        calories=src.calories,
        protein_g=src.protein_g,
        carbs_g=src.carbs_g,
        fat_g=src.fat_g,
        saturated_fat_g=src.saturated_fat_g,
        fiber_g=src.fiber_g,
        sugar_g=src.sugar_g,
        sodium_mg=src.sodium_mg,
        notes=src.notes,
        photo_url=src.photo_url,
    )
    db.add(dup)
    db.commit()
    db.refresh(dup)
    return serialize_meal_log(dup)


@router.patch("/logs/{log_id}", response_model=MealLogOut)
def update_meal_log(log_id: int, payload: MealLogUpdate, db: Session = Depends(get_db)):
    log = db.get(MealLog, log_id)
    if not log:
        raise HTTPException(status_code=404, detail="Meal log not found")

    data = payload.model_dump(exclude_unset=True)
    custom_tags = data.pop("tags", None)
    for k, v in data.items():
        setattr(log, k, v)

    log.food_group = auto_categorize_food_group(log.food_name, log.food_group)
    tags = auto_generate_tags(
        source_tag=log.source_tag,
        calories=log.calories,
        protein_g=log.protein_g,
        fat_g=log.fat_g,
        fiber_g=log.fiber_g,
        sugar_g=log.sugar_g,
        sodium_mg=log.sodium_mg,
        existing_tags=custom_tags,
    )
    log.tags = ",".join(tags)
    db.commit()
    db.refresh(log)
    return serialize_meal_log(log)


@router.delete("/logs/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_meal_log(log_id: int, db: Session = Depends(get_db)):
    log = db.get(MealLog, log_id)
    if not log:
        raise HTTPException(status_code=404, detail="Meal log not found")
    db.delete(log)
    db.commit()


@router.post("/uploads/photo")
async def upload_meal_photo(file: UploadFile = File(...)):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported image format. Use JPG, PNG, WEBP, or GIF.")
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image exceeds 5 MB limit.")
    filename = f"{uuid.uuid4().hex}{ext}"
    dest = UPLOADS_DIR / filename
    dest.write_bytes(content)
    return {"photo_url": f"/uploads/{filename}"}


@router.post("/logs/identify-photo", response_model=PhotoIdentifyResponse)
async def identify_meal_photo(
    file: UploadFile = File(...),
    hint: str = Form(default=""),
    vision_provider: str = Form(default="auto"),
    api_key: str = Form(default=""),
    db: Session = Depends(get_db),
):
    ext = Path(file.filename or ".jpg").suffix.lower() or ".jpg"
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported image format. Use JPG, PNG, WEBP, or GIF.")
    content = await file.read()
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image exceeds 8 MB limit.")
    filename = f"{uuid.uuid4().hex}{ext}"
    dest = UPLOADS_DIR / filename
    dest.write_bytes(content)
    photo_url = f"/uploads/{filename}"
    foods = db.query(FoodItem).all()
    return await identify_food_photo(
        image_bytes=content,
        filename=file.filename or filename,
        photo_url=photo_url,
        foods=foods,
        hint=hint,
        vision_provider=vision_provider,
        api_key=api_key,
    )


@router.get("/water", response_model=list[WaterLogOut])
def list_water_logs(log_date: str | None = Query(default=None), db: Session = Depends(get_db)):
    q = db.query(WaterLog)
    if log_date:
        q = q.filter(WaterLog.log_date == log_date)
    return q.order_by(WaterLog.log_date.desc(), WaterLog.created_at.desc()).all()


@router.post("/water", response_model=WaterLogOut, status_code=status.HTTP_201_CREATED)
def add_water_log(payload: WaterLogCreate, db: Session = Depends(get_db)):
    entry = WaterLog(log_date=payload.log_date, amount_ml=payload.amount_ml)
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


@router.delete("/water/{water_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_water_log(water_id: int, db: Session = Depends(get_db)):
    entry = db.get(WaterLog, water_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Water log not found")
    db.delete(entry)
    db.commit()


@router.get("/weight", response_model=list[WeightLogOut])
def list_weight_logs(db: Session = Depends(get_db)):
    return db.query(WeightLog).order_by(WeightLog.log_date.desc()).all()


@router.post("/weight", response_model=WeightLogOut, status_code=status.HTTP_201_CREATED)
def upsert_weight_log(payload: WeightLogCreate, db: Session = Depends(get_db)):
    existing = db.query(WeightLog).filter(WeightLog.log_date == payload.log_date).first()
    if existing:
        existing.weight_kg = payload.weight_kg
        existing.notes = payload.notes
        db.commit()
        db.refresh(existing)
        return existing
    entry = WeightLog(**payload.model_dump())
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry
