"""Pydantic schemas for request validation and response serialization."""

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

MealSlot = Literal["Breakfast", "Lunch", "Dinner", "Snacks"]
SourceTag = Literal["Homemade", "Eating Out", "Packaged"]


class NutrientProfile(BaseModel):
    calories: float = Field(ge=0)
    protein_g: float = Field(ge=0, default=0.0)
    carbs_g: float = Field(ge=0, default=0.0)
    fat_g: float = Field(ge=0, default=0.0)
    saturated_fat_g: float = Field(ge=0, default=0.0)
    fiber_g: float = Field(ge=0, default=0.0)
    sugar_g: float = Field(ge=0, default=0.0)
    sodium_mg: float = Field(ge=0, default=0.0)


class FoodItemCreate(NutrientProfile):
    name: str = Field(min_length=1, max_length=160)
    brand: str | None = Field(default=None, max_length=120)
    category: str = Field(default="Mixed Meals", max_length=60)
    region: str = Field(default="Everyday", max_length=40)
    key_ingredients: str | None = Field(default=None, max_length=240)
    food_outcome: str | None = Field(default=None, max_length=260)
    serving_unit: str = Field(default="serving", max_length=40)
    serving_grams: float = Field(gt=0, default=100.0)
    source: str = Field(default="custom", max_length=30)
    is_favorite: bool = False


class FoodItemUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    brand: str | None = Field(default=None, max_length=120)
    category: str | None = Field(default=None, max_length=60)
    region: str | None = Field(default=None, max_length=40)
    key_ingredients: str | None = Field(default=None, max_length=240)
    food_outcome: str | None = Field(default=None, max_length=260)
    serving_unit: str | None = Field(default=None, max_length=40)
    serving_grams: float | None = Field(default=None, gt=0)
    calories: float | None = Field(default=None, ge=0)
    protein_g: float | None = Field(default=None, ge=0)
    carbs_g: float | None = Field(default=None, ge=0)
    fat_g: float | None = Field(default=None, ge=0)
    saturated_fat_g: float | None = Field(default=None, ge=0)
    fiber_g: float | None = Field(default=None, ge=0)
    sugar_g: float | None = Field(default=None, ge=0)
    sodium_mg: float | None = Field(default=None, ge=0)
    is_favorite: bool | None = None


class FoodItemOut(FoodItemCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime


class FoodEstimateRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    ingredients_text: str = Field(default="", max_length=1000)
    category: str | None = Field(default=None, max_length=60)


class OpenFoodFactsItem(NutrientProfile):
    name: str
    brand: str | None = None
    category: str = "Packaged"
    serving_unit: str = "100g"
    serving_grams: float = 100.0
    source: str = "openfoodfacts"
    key_ingredients: str | None = None
    food_outcome: str | None = None
    countries: str | None = None


class FoodDatasetStats(BaseModel):
    total_foods: int
    by_source: dict[str, int]
    openfoodfacts_local_total: int


class SavedMealItemIn(BaseModel):
    food_item_id: int
    servings: float = Field(gt=0, default=1.0)


class SavedMealItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    food_item_id: int
    servings: float
    food_item: FoodItemOut


class SavedMealCreate(BaseModel):
    name: str = Field(min_length=1, max_length=140)
    default_meal_slot: MealSlot = "Breakfast"
    default_source_tag: SourceTag = "Homemade"
    notes: str | None = None
    items: list[SavedMealItemIn] = Field(min_length=1)


class SavedMealOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    default_meal_slot: str
    default_source_tag: str
    notes: str | None = None
    created_at: datetime
    items: list[SavedMealItemOut]
    totals: NutrientProfile


class SavedMealLogRequest(BaseModel):
    log_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    meal_slot: MealSlot | None = None
    source_tag: SourceTag | None = None
    multiplier: float = Field(gt=0, default=1.0)


class MealLogCreate(BaseModel):
    log_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    meal_slot: MealSlot = "Breakfast"
    food_name: str = Field(min_length=1, max_length=180)
    food_item_id: int | None = None
    servings: float = Field(gt=0, default=1.0)
    serving_unit: str = Field(default="serving", max_length=40)
    source_tag: SourceTag = "Homemade"
    food_group: str | None = Field(default=None, max_length=60)
    tags: list[str] | None = None
    calories: float | None = Field(default=None, ge=0)
    protein_g: float | None = Field(default=None, ge=0)
    carbs_g: float | None = Field(default=None, ge=0)
    fat_g: float | None = Field(default=None, ge=0)
    saturated_fat_g: float | None = Field(default=None, ge=0)
    fiber_g: float | None = Field(default=None, ge=0)
    sugar_g: float | None = Field(default=None, ge=0)
    sodium_mg: float | None = Field(default=None, ge=0)
    notes: str | None = None
    photo_url: str | None = None


class MealLogUpdate(BaseModel):
    log_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    meal_slot: MealSlot | None = None
    food_name: str | None = Field(default=None, min_length=1, max_length=180)
    servings: float | None = Field(default=None, gt=0)
    serving_unit: str | None = Field(default=None, max_length=40)
    source_tag: SourceTag | None = None
    food_group: str | None = Field(default=None, max_length=60)
    tags: list[str] | None = None
    calories: float | None = Field(default=None, ge=0)
    protein_g: float | None = Field(default=None, ge=0)
    carbs_g: float | None = Field(default=None, ge=0)
    fat_g: float | None = Field(default=None, ge=0)
    saturated_fat_g: float | None = Field(default=None, ge=0)
    fiber_g: float | None = Field(default=None, ge=0)
    sugar_g: float | None = Field(default=None, ge=0)
    sodium_mg: float | None = Field(default=None, ge=0)
    notes: str | None = None
    photo_url: str | None = None


class MealLogOut(BaseModel):
    id: int
    log_date: str
    meal_slot: str
    food_name: str
    food_item_id: int | None
    servings: float
    serving_unit: str
    source_tag: str
    food_group: str
    tags: list[str]
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    saturated_fat_g: float
    fiber_g: float
    sugar_g: float
    sodium_mg: float
    notes: str | None
    photo_url: str | None
    created_at: datetime


class MealParseRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    log_date: str | None = None
    meal_slot: MealSlot = "Breakfast"
    source_tag: SourceTag = "Homemade"


class ParsedMealCandidate(BaseModel):
    raw_segment: str
    matched_food_id: int | None = None
    food_name: str
    servings: float
    serving_unit: str
    food_group: str
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    saturated_fat_g: float
    fiber_g: float
    sugar_g: float
    sodium_mg: float
    confidence: Literal["exact", "fuzzy", "estimated"]


class FoodEstimateResponse(NutrientProfile):
    serving_grams: float
    category: str
    food_outcome: str
    breakdown: list[ParsedMealCandidate]


class WaterLogCreate(BaseModel):
    log_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    amount_ml: int = Field(gt=0, le=5000, default=250)


class WaterLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    log_date: str
    amount_ml: int
    created_at: datetime


class WeightLogCreate(BaseModel):
    log_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    weight_kg: float = Field(gt=20, lt=350)
    notes: str | None = Field(default=None, max_length=200)


class WeightLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    log_date: str
    weight_kg: float
    notes: str | None
    created_at: datetime


class DailyTargetUpdate(BaseModel):
    preset_name: str = Field(default="Custom", max_length=40)
    calories: float = Field(gt=0)
    protein_g: float = Field(ge=0)
    carbs_g: float = Field(ge=0)
    fat_g: float = Field(ge=0)
    saturated_fat_g: float = Field(ge=0)
    fiber_g: float = Field(ge=0)
    sugar_g: float = Field(ge=0)
    sodium_mg: float = Field(ge=0)
    water_ml: int = Field(gt=0)


class DailyTargetOut(DailyTargetUpdate):
    model_config = ConfigDict(from_attributes=True)
    id: int
    updated_at: datetime


class BudgetProgress(BaseModel):
    metric: str
    label: str
    unit: str
    consumed: float
    target: float
    remaining: float
    percent: float
    mode: Literal["limit", "goal"]
    status: Literal["on_track", "warning", "over", "achieved", "low"]


class BudgetAlert(BaseModel):
    severity: Literal["info", "warning", "danger", "success"]
    title: str
    message: str


class MealSlotSummary(BaseModel):
    meal_slot: str
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    entries_count: int


class DailyTrendPoint(BaseModel):
    log_date: str
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fiber_g: float
    sugar_g: float
    sodium_mg: float
    water_ml: int
    weight_kg: float | None = None


class DashboardSummary(BaseModel):
    log_date: str
    totals: NutrientProfile
    water_ml: int
    target: DailyTargetOut
    budgets: list[BudgetProgress]
    alerts: list[BudgetAlert]
    meal_slots: list[MealSlotSummary]
    weekly_trend: list[DailyTrendPoint]
    recent_logs: list[MealLogOut]
    latest_weight: WeightLogOut | None = None


class CategoryBreakdown(BaseModel):
    name: str
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    entries_count: int
    percent_calories: float


class TopFoodContributor(BaseModel):
    food_name: str
    food_group: str
    times_logged: int
    total_calories: float
    total_fat_g: float
    total_protein_g: float
    total_sugar_g: float


class AnalyticsReport(BaseModel):
    start_date: str
    end_date: str
    days_logged: int
    total_entries: int
    averages: NutrientProfile
    average_water_ml: float
    daily_series: list[DailyTrendPoint]
    by_source: list[CategoryBreakdown]
    by_food_group: list[CategoryBreakdown]
    by_meal_slot: list[CategoryBreakdown]
    top_calorie_foods: list[TopFoodContributor]
    top_fat_foods: list[TopFoodContributor]
    insights: list[BudgetAlert]


SexType = Literal["unspecified", "male", "female"]
ActivityLevel = Literal["sedentary", "light", "moderate", "active"]
GoalType = Literal["minimum", "maintenance", "muscle_gain"]


class UserProfileInput(BaseModel):
    age: int = Field(ge=10, le=110)
    height_cm: float = Field(ge=80, le=250)
    weight_kg: float = Field(ge=20, le=350)
    sex: SexType = "unspecified"
    activity_level: ActivityLevel = "light"
    goal_type: GoalType = "minimum"
    apply_target: bool = True


class UserProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    age: int | None = None
    height_cm: float | None = None
    weight_kg: float | None = None
    sex: str = "unspecified"
    activity_level: str = "light"
    goal_type: str = "minimum"
    updated_at: datetime


class ProfileTargetCalculation(BaseModel):
    bmi: float
    bmi_category: str
    healthy_weight_min_kg: float
    healthy_weight_max_kg: float
    bmr_calories: float
    tdee_calories: float
    minimum_calories: float
    recommended_target: DailyTargetUpdate
    explanation: list[str]


class UserProfileResponse(BaseModel):
    profile: UserProfileOut
    is_configured: bool
    calculation: ProfileTargetCalculation | None = None
    applied_target: DailyTargetOut | None = None


class PhotoFoodCandidate(BaseModel):
    matched_food_id: int | None = None
    food_name: str
    category: str
    region: str = "Everyday"
    servings: float = 1.0
    serving_unit: str = "serving"
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    saturated_fat_g: float = 0.0
    fiber_g: float = 0.0
    sugar_g: float = 0.0
    sodium_mg: float = 0.0
    confidence_score: int = Field(ge=0, le=100)
    match_reason: str
    food_outcome: str | None = None


class PhotoIdentifyResponse(BaseModel):
    photo_url: str
    method: Literal["gemini_vision", "openai_vision", "local_visual"]
    visual_summary: str
    detected_tags: list[str]
    candidates: list[PhotoFoodCandidate]
