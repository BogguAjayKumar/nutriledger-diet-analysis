"""Endpoints for Food Library, Open Food Facts lookup, and Saved Meal combos."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case, func
from sqlalchemy.orm import Session, joinedload
from ..database import get_db
from ..models import FoodItem, MealLog, SavedMeal, SavedMealItem
from ..schemas import (
    FoodDatasetStats,
    FoodEstimateRequest,
    FoodEstimateResponse,
    FoodItemCreate,
    FoodItemOut,
    FoodItemUpdate,
    MealLogOut,
    NutrientProfile,
    OpenFoodFactsItem,
    SavedMealCreate,
    SavedMealLogRequest,
    SavedMealOut,
)
from ..services.analytics import serialize_meal_log
from ..services.nutrition import (
    auto_generate_tags,
    estimate_custom_food,
    generate_food_outcome,
    get_local_off_count,
    round1,
    scale_nutrients,
    search_open_food_facts,
)

router = APIRouter(prefix="/api", tags=["Foods & Saved Meals"])


def _serialize_saved_meal(meal: SavedMeal) -> SavedMealOut:
    totals = NutrientProfile(calories=0, protein_g=0, carbs_g=0, fat_g=0, saturated_fat_g=0, fiber_g=0, sugar_g=0, sodium_mg=0)
    for item in meal.items:
        scaled = scale_nutrients(item.food_item, item.servings)
        totals.calories = round1(totals.calories + scaled.calories)
        totals.protein_g = round1(totals.protein_g + scaled.protein_g)
        totals.carbs_g = round1(totals.carbs_g + scaled.carbs_g)
        totals.fat_g = round1(totals.fat_g + scaled.fat_g)
        totals.saturated_fat_g = round1(totals.saturated_fat_g + scaled.saturated_fat_g)
        totals.fiber_g = round1(totals.fiber_g + scaled.fiber_g)
        totals.sugar_g = round1(totals.sugar_g + scaled.sugar_g)
        totals.sodium_mg = round1(totals.sodium_mg + scaled.sodium_mg)
    return SavedMealOut(
        id=meal.id,
        name=meal.name,
        default_meal_slot=meal.default_meal_slot,
        default_source_tag=meal.default_source_tag,
        notes=meal.notes,
        created_at=meal.created_at,
        items=meal.items,
        totals=totals,
    )


@router.get("/foods/stats", response_model=FoodDatasetStats)
def food_dataset_stats(db: Session = Depends(get_db)):
    rows = db.query(FoodItem.source, func.count(FoodItem.id)).group_by(FoodItem.source).all()
    by_source = {src: int(cnt) for src, cnt in rows}
    return FoodDatasetStats(
        total_foods=sum(by_source.values()),
        by_source=by_source,
        openfoodfacts_local_total=get_local_off_count(),
    )


@router.get("/foods", response_model=list[FoodItemOut])
def list_foods(
    q: str | None = Query(default=None),
    category: str | None = Query(default=None),
    region: str | None = Query(default=None),
    source: str | None = Query(default=None),
    favorites_only: bool = Query(default=False),
    limit: int = Query(default=200, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    query = db.query(FoodItem)
    if q:
        pattern = f"%{q.strip()}%"
        query = query.filter(
            FoodItem.name.ilike(pattern)
            | FoodItem.brand.ilike(pattern)
            | FoodItem.region.ilike(pattern)
            | FoodItem.key_ingredients.ilike(pattern)
        )
    if category and category != "All":
        query = query.filter(FoodItem.category == category)
    if region and region != "All":
        query = query.filter(FoodItem.region == region)
    if source and source != "All":
        query = query.filter(FoodItem.source == source)
    if favorites_only:
        query = query.filter(FoodItem.is_favorite.is_(True))

    source_rank = case(
        (FoodItem.source.in_(["custom", "seed"]), 0),
        (FoodItem.source == "indian_1014", 1),
        (FoodItem.source == "packaged_india", 2),
        (FoodItem.source == "ifct2017", 3),
        else_=4,
    )
    return query.order_by(FoodItem.is_favorite.desc(), source_rank.asc(), FoodItem.name.asc()).limit(limit).all()


@router.get("/foods/openfoodfacts", response_model=list[OpenFoodFactsItem])
async def lookup_open_food_facts(q: str = Query(min_length=2), limit: int = Query(default=15, le=50)):
    return await search_open_food_facts(q, limit=limit)


@router.post("/foods/estimate", response_model=FoodEstimateResponse)
def estimate_food_from_ingredients(payload: FoodEstimateRequest, db: Session = Depends(get_db)):
    foods = db.query(FoodItem).all()
    return estimate_custom_food(
        name=payload.name,
        ingredients_text=payload.ingredients_text,
        foods=foods,
        explicit_category=payload.category,
    )


@router.post("/foods", response_model=FoodItemOut, status_code=status.HTTP_201_CREATED)
def create_food(payload: FoodItemCreate, db: Session = Depends(get_db)):
    data = payload.model_dump()
    if not (data.get("food_outcome") or "").strip():
        data["food_outcome"] = generate_food_outcome(
            calories=data["calories"],
            protein_g=data["protein_g"],
            carbs_g=data["carbs_g"],
            fat_g=data["fat_g"],
            saturated_fat_g=data["saturated_fat_g"],
            fiber_g=data["fiber_g"],
            sugar_g=data["sugar_g"],
            sodium_mg=data["sodium_mg"],
            category=data["category"],
        )
    food = FoodItem(**data)
    db.add(food)
    db.commit()
    db.refresh(food)
    return food


@router.patch("/foods/{food_id}", response_model=FoodItemOut)
def update_food(food_id: int, payload: FoodItemUpdate, db: Session = Depends(get_db)):
    food = db.get(FoodItem, food_id)
    if not food:
        raise HTTPException(status_code=404, detail="Food item not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(food, k, v)
    db.commit()
    db.refresh(food)
    return food


@router.delete("/foods/{food_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_food(food_id: int, db: Session = Depends(get_db)):
    food = db.get(FoodItem, food_id)
    if not food:
        raise HTTPException(status_code=404, detail="Food item not found")
    db.delete(food)
    db.commit()


@router.get("/saved-meals", response_model=list[SavedMealOut])
def list_saved_meals(db: Session = Depends(get_db)):
    meals = (
        db.query(SavedMeal)
        .options(joinedload(SavedMeal.items).joinedload(SavedMealItem.food_item))
        .order_by(SavedMeal.created_at.desc())
        .all()
    )
    return [_serialize_saved_meal(m) for m in meals]


@router.post("/saved-meals", response_model=SavedMealOut, status_code=status.HTTP_201_CREATED)
def create_saved_meal(payload: SavedMealCreate, db: Session = Depends(get_db)):
    for item in payload.items:
        if not db.get(FoodItem, item.food_item_id):
            raise HTTPException(status_code=404, detail=f"Food item {item.food_item_id} not found")

    meal = SavedMeal(
        name=payload.name,
        default_meal_slot=payload.default_meal_slot,
        default_source_tag=payload.default_source_tag,
        notes=payload.notes,
    )
    db.add(meal)
    db.flush()
    for item in payload.items:
        db.add(SavedMealItem(saved_meal_id=meal.id, food_item_id=item.food_item_id, servings=item.servings))
    db.commit()

    created = (
        db.query(SavedMeal)
        .options(joinedload(SavedMeal.items).joinedload(SavedMealItem.food_item))
        .filter(SavedMeal.id == meal.id)
        .first()
    )
    return _serialize_saved_meal(created)


@router.post("/saved-meals/{meal_id}/log", response_model=list[MealLogOut], status_code=status.HTTP_201_CREATED)
def log_saved_meal(meal_id: int, payload: SavedMealLogRequest, db: Session = Depends(get_db)):
    meal = (
        db.query(SavedMeal)
        .options(joinedload(SavedMeal.items).joinedload(SavedMealItem.food_item))
        .filter(SavedMeal.id == meal_id)
        .first()
    )
    if not meal:
        raise HTTPException(status_code=404, detail="Saved meal not found")

    slot = payload.meal_slot or meal.default_meal_slot
    source_tag = payload.source_tag or meal.default_source_tag
    created_logs: list[MealLog] = []

    for item in meal.items:
        eff_servings = round(item.servings * payload.multiplier, 2)
        scaled = scale_nutrients(item.food_item, eff_servings)
        tags = auto_generate_tags(
            source_tag=source_tag,
            calories=scaled.calories,
            protein_g=scaled.protein_g,
            fat_g=scaled.fat_g,
            fiber_g=scaled.fiber_g,
            sugar_g=scaled.sugar_g,
            sodium_mg=scaled.sodium_mg,
            existing_tags=[meal.name],
        )
        log = MealLog(
            log_date=payload.log_date,
            meal_slot=slot,
            food_name=item.food_item.name,
            food_item_id=item.food_item.id,
            servings=eff_servings,
            serving_unit=item.food_item.serving_unit,
            source_tag=source_tag,
            food_group=item.food_item.category,
            tags=",".join(tags),
            calories=scaled.calories,
            protein_g=scaled.protein_g,
            carbs_g=scaled.carbs_g,
            fat_g=scaled.fat_g,
            saturated_fat_g=scaled.saturated_fat_g,
            fiber_g=scaled.fiber_g,
            sugar_g=scaled.sugar_g,
            sodium_mg=scaled.sodium_mg,
            notes=f"Logged from saved meal: {meal.name}",
        )
        db.add(log)
        created_logs.append(log)

    db.commit()
    for l in created_logs:
        db.refresh(l)
    return [serialize_meal_log(l) for l in created_logs]


@router.delete("/saved-meals/{meal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_saved_meal(meal_id: int, db: Session = Depends(get_db)):
    meal = db.get(SavedMeal, meal_id)
    if not meal:
        raise HTTPException(status_code=404, detail="Saved meal not found")
    db.delete(meal)
    db.commit()
