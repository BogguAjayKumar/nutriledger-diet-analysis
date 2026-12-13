"""SQLAlchemy ORM models for diet tracking, food library, targets, and check-ins."""

from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class FoodItem(Base):
    __tablename__ = "food_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    brand: Mapped[str | None] = mapped_column(String(120), nullable=True)
    category: Mapped[str] = mapped_column(String(60), nullable=False, default="Mixed Meals", index=True)
    region: Mapped[str] = mapped_column(String(40), nullable=False, default="Everyday", index=True)
    key_ingredients: Mapped[str | None] = mapped_column(String(240), nullable=True)
    food_outcome: Mapped[str | None] = mapped_column(String(260), nullable=True)
    serving_unit: Mapped[str] = mapped_column(String(40), nullable=False, default="serving")
    serving_grams: Mapped[float] = mapped_column(Float, nullable=False, default=100.0)
    calories: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    protein_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    carbs_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    fat_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    saturated_fat_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    fiber_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    sugar_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    sodium_mg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    source: Mapped[str] = mapped_column(String(30), nullable=False, default="custom")
    is_favorite: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    saved_meal_items: Mapped[list["SavedMealItem"]] = relationship(
        back_populates="food_item", cascade="all, delete-orphan"
    )


class SavedMeal(Base):
    __tablename__ = "saved_meals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False, index=True)
    default_meal_slot: Mapped[str] = mapped_column(String(30), nullable=False, default="Breakfast")
    default_source_tag: Mapped[str] = mapped_column(String(30), nullable=False, default="Homemade")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    items: Mapped[list["SavedMealItem"]] = relationship(
        back_populates="saved_meal", cascade="all, delete-orphan"
    )


class SavedMealItem(Base):
    __tablename__ = "saved_meal_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    saved_meal_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("saved_meals.id", ondelete="CASCADE"), nullable=False
    )
    food_item_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("food_items.id", ondelete="CASCADE"), nullable=False
    )
    servings: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)

    saved_meal: Mapped["SavedMeal"] = relationship(back_populates="items")
    food_item: Mapped["FoodItem"] = relationship(back_populates="saved_meal_items")


class MealLog(Base):
    __tablename__ = "meal_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    log_date: Mapped[str] = mapped_column(String(10), nullable=False, index=True)
    meal_slot: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    food_name: Mapped[str] = mapped_column(String(180), nullable=False, index=True)
    food_item_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("food_items.id", ondelete="SET NULL"), nullable=True
    )
    servings: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    serving_unit: Mapped[str] = mapped_column(String(40), nullable=False, default="serving")
    source_tag: Mapped[str] = mapped_column(String(30), nullable=False, default="Homemade", index=True)
    food_group: Mapped[str] = mapped_column(String(60), nullable=False, default="Mixed Meals", index=True)
    tags: Mapped[str] = mapped_column(String(240), nullable=False, default="")
    calories: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    protein_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    carbs_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    fat_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    saturated_fat_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    fiber_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    sugar_g: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    sodium_mg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    photo_url: Mapped[str | None] = mapped_column(String(260), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class WaterLog(Base):
    __tablename__ = "water_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    log_date: Mapped[str] = mapped_column(String(10), nullable=False, index=True)
    amount_ml: Mapped[int] = mapped_column(Integer, nullable=False, default=250)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class WeightLog(Base):
    __tablename__ = "weight_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    log_date: Mapped[str] = mapped_column(String(10), nullable=False, unique=True, index=True)
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    notes: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class DailyTarget(Base):
    __tablename__ = "daily_targets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    preset_name: Mapped[str] = mapped_column(String(40), nullable=False, default="Maintenance")
    calories: Mapped[float] = mapped_column(Float, nullable=False, default=2100.0)
    protein_g: Mapped[float] = mapped_column(Float, nullable=False, default=110.0)
    carbs_g: Mapped[float] = mapped_column(Float, nullable=False, default=235.0)
    fat_g: Mapped[float] = mapped_column(Float, nullable=False, default=70.0)
    saturated_fat_g: Mapped[float] = mapped_column(Float, nullable=False, default=20.0)
    fiber_g: Mapped[float] = mapped_column(Float, nullable=False, default=30.0)
    sugar_g: Mapped[float] = mapped_column(Float, nullable=False, default=40.0)
    sodium_mg: Mapped[float] = mapped_column(Float, nullable=False, default=2300.0)
    water_ml: Mapped[int] = mapped_column(Integer, nullable=False, default=2750)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    weight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    sex: Mapped[str] = mapped_column(String(20), nullable=False, default="unspecified")
    activity_level: Mapped[str] = mapped_column(String(20), nullable=False, default="light")
    goal_type: Mapped[str] = mapped_column(String(20), nullable=False, default="minimum")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)
