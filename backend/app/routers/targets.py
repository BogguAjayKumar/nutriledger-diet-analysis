"""Endpoints for Daily Nutrition Targets ("Budgets"), presets, Body Profile targets, and log reset."""

from datetime import date
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import DailyTarget, MealLog, UserProfile, WaterLog, WeightLog
from ..schemas import (
    DailyTargetOut,
    DailyTargetUpdate,
    ProfileTargetCalculation,
    UserProfileInput,
    UserProfileOut,
    UserProfileResponse,
)
from ..services.nutrition import calculate_targets_from_profile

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


def get_or_create_profile(db: Session) -> UserProfile:
    profile = db.query(UserProfile).first()
    if not profile:
        profile = UserProfile(sex="unspecified", activity_level="light", goal_type="minimum")
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


@router.get("/profile", response_model=UserProfileResponse)
def get_user_profile(db: Session = Depends(get_db)):
    profile = get_or_create_profile(db)
    configured = bool(profile.age and profile.height_cm and profile.weight_kg)
    calc = (
        calculate_targets_from_profile(
            age=profile.age,
            height_cm=profile.height_cm,
            weight_kg=profile.weight_kg,
            sex=profile.sex,
            activity_level=profile.activity_level,
            goal_type=profile.goal_type,
        )
        if configured
        else None
    )
    target = get_or_create_target(db)
    return UserProfileResponse(
        profile=UserProfileOut.model_validate(profile),
        is_configured=configured,
        calculation=calc,
        applied_target=DailyTargetOut.model_validate(target),
    )


@router.post("/profile/preview", response_model=ProfileTargetCalculation)
def preview_profile_targets(payload: UserProfileInput):
    return calculate_targets_from_profile(
        age=payload.age,
        height_cm=payload.height_cm,
        weight_kg=payload.weight_kg,
        sex=payload.sex,
        activity_level=payload.activity_level,
        goal_type=payload.goal_type,
    )


@router.put("/profile", response_model=UserProfileResponse)
def save_user_profile(payload: UserProfileInput, db: Session = Depends(get_db)):
    profile = get_or_create_profile(db)
    profile.age = payload.age
    profile.height_cm = payload.height_cm
    profile.weight_kg = payload.weight_kg
    profile.sex = payload.sex
    profile.activity_level = payload.activity_level
    profile.goal_type = payload.goal_type

    # Keep today's weight check-in synced with the profile weight
    today_iso = date.today().isoformat()
    weight_entry = db.query(WeightLog).filter(WeightLog.log_date == today_iso).first()
    if weight_entry:
        weight_entry.weight_kg = payload.weight_kg
    else:
        db.add(WeightLog(log_date=today_iso, weight_kg=payload.weight_kg, notes="From body profile"))

    calc = calculate_targets_from_profile(
        age=payload.age,
        height_cm=payload.height_cm,
        weight_kg=payload.weight_kg,
        sex=payload.sex,
        activity_level=payload.activity_level,
        goal_type=payload.goal_type,
    )

    target = get_or_create_target(db)
    if payload.apply_target:
        for k, v in calc.recommended_target.model_dump().items():
            setattr(target, k, v)

    db.commit()
    db.refresh(profile)
    db.refresh(target)
    return UserProfileResponse(
        profile=UserProfileOut.model_validate(profile),
        is_configured=True,
        calculation=calc,
        applied_target=DailyTargetOut.model_validate(target),
    )
