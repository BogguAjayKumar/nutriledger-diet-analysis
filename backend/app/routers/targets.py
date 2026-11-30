"""Endpoints for Daily Nutrition Targets ("Budgets"), presets, and log reset."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import DailyTarget, MealLog, WaterLog, WeightLog
from ..schemas import DailyTargetOut, DailyTargetUpdate

router = APIRouter(prefix="/api", tags=["Targets & Settings"])

TARGET_PRESETS = {
    "Maintenance": {
        "calories": 2100.0,
        "protein_g": 110.0,
        "carbs_g": 235.0,
        "fat_g": 70.0,
        "saturated_fat_g": 20.0,
        "fiber_g": 30.0,
        "sugar_g": 40.0,
        "sodium_mg": 2300.0,
        "water_ml": 2750,
    },
    "Fat Loss": {
        "calories": 1650.0,
        "protein_g": 125.0,
        "carbs_g": 150.0,
        "fat_g": 55.0,
        "saturated_fat_g": 16.0,
        "fiber_g": 32.0,
        "sugar_g": 28.0,
        "sodium_mg": 2000.0,
        "water_ml": 3000,
    },
    "Muscle Gain": {
        "calories": 2650.0,
        "protein_g": 155.0,
        "carbs_g": 320.0,
        "fat_g": 80.0,
        "saturated_fat_g": 24.0,
        "fiber_g": 35.0,
        "sugar_g": 50.0,
        "sodium_mg": 2500.0,
        "water_ml": 3500,
    },
    "Low Carb": {
        "calories": 1900.0,
        "protein_g": 135.0,
        "carbs_g": 95.0,
        "fat_g": 105.0,
        "saturated_fat_g": 26.0,
        "fiber_g": 28.0,
        "sugar_g": 22.0,
        "sodium_mg": 2300.0,
        "water_ml": 3000,
    },
}


def get_or_create_target(db: Session) -> DailyTarget:
    target = db.query(DailyTarget).first()
    if not target:
        target = DailyTarget(preset_name="Maintenance", **TARGET_PRESETS["Maintenance"])
        db.add(target)
        db.commit()
        db.refresh(target)
    return target


@router.get("/targets", response_model=DailyTargetOut)
def get_targets(db: Session = Depends(get_db)):
    return get_or_create_target(db)


@router.get("/targets/presets")
def list_target_presets():
    return TARGET_PRESETS


@router.put("/targets", response_model=DailyTargetOut)
def update_targets(payload: DailyTargetUpdate, db: Session = Depends(get_db)):
    target = get_or_create_target(db)
    for k, v in payload.model_dump().items():
        setattr(target, k, v)
    db.commit()
    db.refresh(target)
    return target


@router.post("/targets/preset/{preset_name}", response_model=DailyTargetOut)
def apply_preset(preset_name: str, db: Session = Depends(get_db)):
    preset = TARGET_PRESETS.get(preset_name)
    if not preset:
        raise HTTPException(status_code=404, detail="Preset not found")
    target = get_or_create_target(db)
    target.preset_name = preset_name
    for k, v in preset.items():
        setattr(target, k, v)
    db.commit()
    db.refresh(target)
    return target


@router.post("/admin/clear-logs")
def clear_all_logs(db: Session = Depends(get_db)):
    db.query(MealLog).delete()
    db.query(WaterLog).delete()
    db.query(WeightLog).delete()
    db.commit()
    return {"status": "cleared"}
