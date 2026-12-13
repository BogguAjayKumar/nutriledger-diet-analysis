"""Analytics, budget progress, policy alerts, report breakdowns, and CSV export."""

from collections import defaultdict
import csv
from datetime import date, timedelta
import io
from sqlalchemy.orm import Session
from ..models import DailyTarget, MealLog, WaterLog, WeightLog
from ..schemas import (
    AnalyticsReport,
    BudgetAlert,
    BudgetProgress,
    CategoryBreakdown,
    DailyTargetOut,
    DailyTrendPoint,
    DashboardSummary,
    MealLogOut,
    MealSlotSummary,
    NutrientProfile,
    TopFoodContributor,
    WeightLogOut,
)
from .nutrition import round1

MEAL_SLOTS = ("Breakfast", "Lunch", "Dinner", "Snacks")


def serialize_meal_log(log: MealLog) -> MealLogOut:
    tags = [t.strip() for t in (log.tags or "").split(",") if t.strip()]
    return MealLogOut(
        id=log.id,
        log_date=log.log_date,
        meal_slot=log.meal_slot,
        food_name=log.food_name,
        food_item_id=log.food_item_id,
        servings=log.servings,
        serving_unit=log.serving_unit,
        source_tag=log.source_tag,
        food_group=log.food_group,
        tags=tags,
        calories=round1(log.calories),
        protein_g=round1(log.protein_g),
        carbs_g=round1(log.carbs_g),
        fat_g=round1(log.fat_g),
        saturated_fat_g=round1(log.saturated_fat_g),
        fiber_g=round1(log.fiber_g),
        sugar_g=round1(log.sugar_g),
        sodium_mg=round1(log.sodium_mg),
        notes=log.notes,
        photo_url=log.photo_url,
        created_at=log.created_at,
    )


def sum_nutrients(logs: list[MealLog]) -> NutrientProfile:
    return NutrientProfile(
        calories=round1(sum(x.calories for x in logs)),
        protein_g=round1(sum(x.protein_g for x in logs)),
        carbs_g=round1(sum(x.carbs_g for x in logs)),
        fat_g=round1(sum(x.fat_g for x in logs)),
        saturated_fat_g=round1(sum(x.saturated_fat_g for x in logs)),
        fiber_g=round1(sum(x.fiber_g for x in logs)),
        sugar_g=round1(sum(x.sugar_g for x in logs)),
        sodium_mg=round1(sum(x.sodium_mg for x in logs)),
    )


def build_budgets(totals: NutrientProfile, water_ml: int, target: DailyTarget) -> list[BudgetProgress]:
    specs = [
        ("calories", "Calories", "kcal", totals.calories, target.calories, "limit"),
        ("protein_g", "Protein", "g", totals.protein_g, target.protein_g, "goal"),
        ("carbs_g", "Carbohydrates", "g", totals.carbs_g, target.carbs_g, "limit"),
        ("fat_g", "Total Fat", "g", totals.fat_g, target.fat_g, "limit"),
        ("saturated_fat_g", "Saturated Fat", "g", totals.saturated_fat_g, target.saturated_fat_g, "limit"),
        ("fiber_g", "Dietary Fiber", "g", totals.fiber_g, target.fiber_g, "goal"),
        ("sugar_g", "Added/Total Sugar", "g", totals.sugar_g, target.sugar_g, "limit"),
        ("sodium_mg", "Sodium", "mg", totals.sodium_mg, target.sodium_mg, "limit"),
        ("water_ml", "Water Intake", "ml", float(water_ml), float(target.water_ml), "goal"),
    ]
    items: list[BudgetProgress] = []
    for metric, label, unit, consumed, tgt, mode in specs:
        pct = round((consumed / tgt) * 100.0, 1) if tgt > 0 else 0.0
        remaining = round1(tgt - consumed)
        if mode == "limit":
            if pct > 100.0:
                status = "over"
            elif pct >= 85.0:
                status = "warning"
            else:
                status = "on_track"
        else:
            if pct >= 100.0:
                status = "achieved"
            elif pct < 50.0:
                status = "low"
            else:
                status = "on_track"

        items.append(
            BudgetProgress(
                metric=metric,
                label=label,
                unit=unit,
                consumed=round1(consumed),
                target=round1(tgt),
                remaining=remaining,
                percent=pct,
                mode=mode,
                status=status,
            )
        )
    return items


def build_daily_alerts(budgets: list[BudgetProgress], logs: list[MealLog]) -> list[BudgetAlert]:
    alerts: list[BudgetAlert] = []
    by_metric = {b.metric: b for b in budgets}

    cal = by_metric["calories"]
    if cal.status == "over":
        alerts.append(
            BudgetAlert(
                severity="danger",
                title="Calorie Budget Exceeded",
                message=f"You are {abs(cal.remaining):.0f} kcal over your daily limit of {cal.target:.0f} kcal.",
            )
        )
    elif cal.status == "warning":
        alerts.append(
            BudgetAlert(
                severity="warning",
                title="Approaching Calorie Limit",
                message=f"Only {cal.remaining:.0f} kcal remaining in today's budget ({cal.percent:.0f}% used).",
            )
        )

    for metric, label in (("sugar_g", "Sugar"), ("sodium_mg", "Sodium"), ("saturated_fat_g", "Saturated Fat"), ("fat_g", "Fat")):
        b = by_metric[metric]
        if b.status == "over":
            alerts.append(
                BudgetAlert(
                    severity="danger",
                    title=f"{label} Limit Exceeded",
                    message=f"{b.consumed:.1f}{b.unit} logged vs {b.target:.0f}{b.unit} daily cap.",
                )
            )

    prot = by_metric["protein_g"]
    if prot.status == "achieved":
        alerts.append(
            BudgetAlert(
                severity="success",
                title="Protein Goal Achieved",
                message=f"Hit {prot.consumed:.1f}g of your {prot.target:.0f}g protein target.",
            )
        )
    elif logs and prot.percent < 50:
        alerts.append(
            BudgetAlert(
                severity="info",
                title="Protein Running Low",
                message=f"Only {prot.consumed:.1f}g protein logged so far ({prot.remaining:.0f}g to go).",
            )
        )

    water = by_metric["water_ml"]
    if water.status == "achieved":
        alerts.append(
            BudgetAlert(
                severity="success",
                title="Hydration Target Hit",
                message=f"Logged {water.consumed:.0f} ml of water today.",
            )
        )

    if not logs:
        alerts.append(
            BudgetAlert(
                severity="info",
                title="No Meals Logged Yet",
                message="Use Quick Log or Saved Meals to start tracking today's nutrition.",
            )
        )
    return alerts


def _date_range_strings(start_date: str, end_date: str) -> list[str]:
    s = date.fromisoformat(start_date)
    e = date.fromisoformat(end_date)
    days = max((e - s).days, 0)
    return [(s + timedelta(days=i)).isoformat() for i in range(days + 1)]


def build_trend_series(db: Session, start_date: str, end_date: str) -> list[DailyTrendPoint]:
    meals = (
        db.query(MealLog)
        .filter(MealLog.log_date >= start_date, MealLog.log_date <= end_date)
        .all()
    )
    waters = (
        db.query(WaterLog)
        .filter(WaterLog.log_date >= start_date, WaterLog.log_date <= end_date)
        .all()
    )
    weights = (
        db.query(WeightLog)
        .filter(WeightLog.log_date >= start_date, WeightLog.log_date <= end_date)
        .all()
    )

    meals_by_day: dict[str, list[MealLog]] = defaultdict(list)
    for m in meals:
        meals_by_day[m.log_date].append(m)

    water_by_day: dict[str, int] = defaultdict(int)
    for w in waters:
        water_by_day[w.log_date] += w.amount_ml

    weight_by_day = {wt.log_date: wt.weight_kg for wt in weights}

    points: list[DailyTrendPoint] = []
    for d in _date_range_strings(start_date, end_date):
        day_sum = sum_nutrients(meals_by_day[d])
        points.append(
            DailyTrendPoint(
                log_date=d,
                calories=day_sum.calories,
                protein_g=day_sum.protein_g,
                carbs_g=day_sum.carbs_g,
                fat_g=day_sum.fat_g,
                fiber_g=day_sum.fiber_g,
                sugar_g=day_sum.sugar_g,
                sodium_mg=day_sum.sodium_mg,
                water_ml=water_by_day[d],
                weight_kg=weight_by_day.get(d),
            )
        )
    return points


def get_dashboard_summary(db: Session, target: DailyTarget, target_date: str) -> DashboardSummary:
    logs = (
        db.query(MealLog)
        .filter(MealLog.log_date == target_date)
        .order_by(MealLog.created_at.desc(), MealLog.id.desc())
        .all()
    )
    water_ml = sum(
        w.amount_ml for w in db.query(WaterLog).filter(WaterLog.log_date == target_date).all()
    )
    totals = sum_nutrients(logs)
    budgets = build_budgets(totals, water_ml, target)
    alerts = build_daily_alerts(budgets, logs)

    slot_map: dict[str, list[MealLog]] = {slot: [] for slot in MEAL_SLOTS}
    for log in logs:
        slot_map.setdefault(log.meal_slot, []).append(log)

    meal_slots = [
        MealSlotSummary(
            meal_slot=slot,
            calories=round1(sum(x.calories for x in slot_map.get(slot, []))),
            protein_g=round1(sum(x.protein_g for x in slot_map.get(slot, []))),
            carbs_g=round1(sum(x.carbs_g for x in slot_map.get(slot, []))),
            fat_g=round1(sum(x.fat_g for x in slot_map.get(slot, []))),
            entries_count=len(slot_map.get(slot, [])),
        )
        for slot in MEAL_SLOTS
    ]

    end_dt = date.fromisoformat(target_date)
    start_dt = (end_dt - timedelta(days=6)).isoformat()
    weekly_trend = build_trend_series(db, start_dt, target_date)

    latest_weight_row = db.query(WeightLog).order_by(WeightLog.log_date.desc()).first()
    latest_weight = WeightLogOut.model_validate(latest_weight_row) if latest_weight_row else None

    return DashboardSummary(
        log_date=target_date,
        totals=totals,
        water_ml=water_ml,
        target=DailyTargetOut.model_validate(target),
        budgets=budgets,
        alerts=alerts,
        meal_slots=meal_slots,
        weekly_trend=weekly_trend,
        recent_logs=[serialize_meal_log(l) for l in logs],
        latest_weight=latest_weight,
    )


def _group_breakdown(logs: list[MealLog], key_fn) -> list[CategoryBreakdown]:
    total_cal = sum(l.calories for l in logs) or 1.0
    buckets: dict[str, list[MealLog]] = defaultdict(list)
    for l in logs:
        buckets[key_fn(l)].append(l)

    items = []
    for name, group_logs in buckets.items():
        cals = sum(x.calories for x in group_logs)
        items.append(
            CategoryBreakdown(
                name=name,
                calories=round1(cals),
                protein_g=round1(sum(x.protein_g for x in group_logs)),
                carbs_g=round1(sum(x.carbs_g for x in group_logs)),
                fat_g=round1(sum(x.fat_g for x in group_logs)),
                entries_count=len(group_logs),
                percent_calories=round((cals / total_cal) * 100.0, 1) if logs else 0.0,
            )
        )
    items.sort(key=lambda x: x.calories, reverse=True)
    return items


def build_analytics_report(
    db: Session, target: DailyTarget, start_date: str, end_date: str
) -> AnalyticsReport:
    logs = (
        db.query(MealLog)
        .filter(MealLog.log_date >= start_date, MealLog.log_date <= end_date)
        .order_by(MealLog.log_date.asc(), MealLog.id.asc())
        .all()
    )
    daily_series = build_trend_series(db, start_date, end_date)
    active_days = [d for d in daily_series if d.calories > 0 or d.water_ml > 0]
    denom = max(len(active_days), 1)

    total_sum = sum_nutrients(logs)
    averages = NutrientProfile(
        calories=round1(total_sum.calories / denom),
        protein_g=round1(total_sum.protein_g / denom),
        carbs_g=round1(total_sum.carbs_g / denom),
        fat_g=round1(total_sum.fat_g / denom),
        saturated_fat_g=round1(total_sum.saturated_fat_g / denom),
        fiber_g=round1(total_sum.fiber_g / denom),
        sugar_g=round1(total_sum.sugar_g / denom),
        sodium_mg=round1(total_sum.sodium_mg / denom),
    )
    avg_water = round1(sum(d.water_ml for d in active_days) / denom) if active_days else 0.0

    by_source = _group_breakdown(logs, lambda x: x.source_tag)
    by_food_group = _group_breakdown(logs, lambda x: x.food_group)
    by_meal_slot = _group_breakdown(logs, lambda x: x.meal_slot)

    food_buckets: dict[str, list[MealLog]] = defaultdict(list)
    for l in logs:
        food_buckets[l.food_name].append(l)

    contributors = [
        TopFoodContributor(
            food_name=name,
            food_group=items[0].food_group,
            times_logged=len(items),
            total_calories=round1(sum(x.calories for x in items)),
            total_fat_g=round1(sum(x.fat_g for x in items)),
            total_protein_g=round1(sum(x.protein_g for x in items)),
            total_sugar_g=round1(sum(x.sugar_g for x in items)),
        )
        for name, items in food_buckets.items()
    ]
    top_calorie = sorted(contributors, key=lambda x: x.total_calories, reverse=True)[:8]
    top_fat = sorted(contributors, key=lambda x: x.total_fat_g, reverse=True)[:8]

    insights: list[BudgetAlert] = []
    if active_days:
        if averages.protein_g < target.protein_g * 0.85:
            insights.append(
                BudgetAlert(
                    severity="warning",
                    title="Consistent Protein Gap",
                    message=f"Average daily protein ({averages.protein_g:.0f}g) is below your {target.protein_g:.0f}g target.",
                )
            )
        else:
            insights.append(
                BudgetAlert(
                    severity="success",
                    title="Strong Protein Consistency",
                    message=f"Averaging {averages.protein_g:.0f}g protein per active day.",
                )
            )
        if averages.fiber_g < target.fiber_g * 0.75:
            insights.append(
                BudgetAlert(
                    severity="warning",
                    title="Low Fiber Intake",
                    message=f"Average fiber is {averages.fiber_g:.1f}g vs {target.fiber_g:.0f}g target. Add oats, dals, or vegetables.",
                )
            )
        if averages.sugar_g > target.sugar_g:
            insights.append(
                BudgetAlert(
                    severity="danger",
                    title="High Average Sugar",
                    message=f"Averaging {averages.sugar_g:.1f}g sugar/day (above your {target.sugar_g:.0f}g cap).",
                )
            )
        eating_out = next((s for s in by_source if s.name == "Eating Out"), None)
        if eating_out and eating_out.percent_calories >= 35:
            insights.append(
                BudgetAlert(
                    severity="info",
                    title="Dining Out Share Elevated",
                    message=f"{eating_out.percent_calories:.1f}% of your calories came from Eating Out.",
                )
            )

    return AnalyticsReport(
        start_date=start_date,
        end_date=end_date,
        days_logged=len(active_days),
        total_entries=len(logs),
        averages=averages,
        average_water_ml=avg_water,
        daily_series=daily_series,
        by_source=by_source,
        by_food_group=by_food_group,
        by_meal_slot=by_meal_slot,
        top_calorie_foods=top_calorie,
        top_fat_foods=top_fat,
        insights=insights,
    )


def export_logs_csv(db: Session, start_date: str, end_date: str) -> str:
    logs = (
        db.query(MealLog)
        .filter(MealLog.log_date >= start_date, MealLog.log_date <= end_date)
        .order_by(MealLog.log_date.asc(), MealLog.meal_slot.asc(), MealLog.id.asc())
        .all()
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Date",
            "Meal Slot",
            "Food Name",
            "Servings",
            "Unit",
            "Source",
            "Food Group",
            "Tags",
            "Calories (kcal)",
            "Protein (g)",
            "Carbs (g)",
            "Fat (g)",
            "Saturated Fat (g)",
            "Fiber (g)",
            "Sugar (g)",
            "Sodium (mg)",
            "Notes",
        ]
    )
    for l in logs:
        parts = l.log_date.split("-")
        formatted_date = f"{parts[2]}/{parts[1]}/{parts[0]}" if len(parts) == 3 else l.log_date
        writer.writerow(
            [
                formatted_date,
                l.meal_slot,
                l.food_name,
                l.servings,
                l.serving_unit,
                l.source_tag,
                l.food_group,
                l.tags,
                round1(l.calories),
                round1(l.protein_g),
                round1(l.carbs_g),
                round1(l.fat_g),
                round1(l.saturated_fat_g),
                round1(l.fiber_g),
                round1(l.sugar_g),
                round1(l.sodium_mg),
                l.notes or "",
            ]
        )
    return buf.getvalue()
