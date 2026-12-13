import type {
  AnalyticsReport,
  BudgetAlert,
  BudgetProgress,
  CategoryBreakdown,
  DailyTarget,
  DailyTrendPoint,
  DashboardSummary,
  MealLog,
  MealSlot,
  MealSlotSummary,
  NutrientProfile,
  TopFoodContributor,
  WeightLog,
} from '../types';
import { round1 } from './nutrition';
import { formatDateDMY } from '../utils/dateFormat';

export interface StoredWaterLog {
  id: number;
  log_date: string;
  amount_ml: number;
  created_at: string;
}

const MEAL_SLOTS: MealSlot[] = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];

function addDaysISO(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function dateRangeStrings(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const s = Date.UTC(sy, sm - 1, sd);
  const e = Date.UTC(ey, em - 1, ed);
  const days = Math.max(Math.round((e - s) / 86400000), 0);
  const out: string[] = [];
  for (let i = 0; i <= days; i++) out.push(addDaysISO(startDate, i));
  return out;
}

export function sumNutrients(logs: MealLog[]): NutrientProfile {
  return {
    calories: round1(logs.reduce((a, x) => a + x.calories, 0)),
    protein_g: round1(logs.reduce((a, x) => a + x.protein_g, 0)),
    carbs_g: round1(logs.reduce((a, x) => a + x.carbs_g, 0)),
    fat_g: round1(logs.reduce((a, x) => a + x.fat_g, 0)),
    saturated_fat_g: round1(logs.reduce((a, x) => a + x.saturated_fat_g, 0)),
    fiber_g: round1(logs.reduce((a, x) => a + x.fiber_g, 0)),
    sugar_g: round1(logs.reduce((a, x) => a + x.sugar_g, 0)),
    sodium_mg: round1(logs.reduce((a, x) => a + x.sodium_mg, 0)),
  };
}

function buildBudgets(totals: NutrientProfile, waterMl: number, target: DailyTarget): BudgetProgress[] {
  const specs: [string, string, string, number, number, 'limit' | 'goal'][] = [
    ['calories', 'Calories', 'kcal', totals.calories, target.calories, 'limit'],
    ['protein_g', 'Protein', 'g', totals.protein_g, target.protein_g, 'goal'],
    ['carbs_g', 'Carbohydrates', 'g', totals.carbs_g, target.carbs_g, 'limit'],
    ['fat_g', 'Total Fat', 'g', totals.fat_g, target.fat_g, 'limit'],
    ['saturated_fat_g', 'Saturated Fat', 'g', totals.saturated_fat_g, target.saturated_fat_g, 'limit'],
    ['fiber_g', 'Dietary Fiber', 'g', totals.fiber_g, target.fiber_g, 'goal'],
    ['sugar_g', 'Added/Total Sugar', 'g', totals.sugar_g, target.sugar_g, 'limit'],
    ['sodium_mg', 'Sodium', 'mg', totals.sodium_mg, target.sodium_mg, 'limit'],
    ['water_ml', 'Water Intake', 'ml', waterMl, target.water_ml, 'goal'],
  ];

  return specs.map(([metric, label, unit, consumed, tgt, mode]) => {
    const pct = tgt > 0 ? round1((consumed / tgt) * 100) : 0;
    const remaining = round1(tgt - consumed);
    let status: BudgetProgress['status'];
    if (mode === 'limit') {
      status = pct > 100 ? 'over' : pct >= 85 ? 'warning' : 'on_track';
    } else {
      status = pct >= 100 ? 'achieved' : pct < 50 ? 'low' : 'on_track';
    }
    return {
      metric,
      label,
      unit,
      consumed: round1(consumed),
      target: round1(tgt),
      remaining,
      percent: pct,
      mode,
      status,
    };
  });
}

function buildDailyAlerts(budgets: BudgetProgress[], logs: MealLog[]): BudgetAlert[] {
  const alerts: BudgetAlert[] = [];
  const byMetric = new Map(budgets.map((b) => [b.metric, b]));

  const cal = byMetric.get('calories')!;
  if (cal.status === 'over') {
    alerts.push({
      severity: 'danger',
      title: 'Calorie Budget Exceeded',
      message: `You are ${Math.abs(cal.remaining).toFixed(0)} kcal over your daily limit of ${cal.target.toFixed(0)} kcal.`,
    });
  } else if (cal.status === 'warning') {
    alerts.push({
      severity: 'warning',
      title: 'Approaching Calorie Limit',
      message: `Only ${cal.remaining.toFixed(0)} kcal remaining in today's budget (${cal.percent.toFixed(0)}% used).`,
    });
  }

  for (const [metric, label] of [
    ['sugar_g', 'Sugar'],
    ['sodium_mg', 'Sodium'],
    ['saturated_fat_g', 'Saturated Fat'],
    ['fat_g', 'Fat'],
  ] as const) {
    const b = byMetric.get(metric)!;
    if (b.status === 'over') {
      alerts.push({
        severity: 'danger',
        title: `${label} Limit Exceeded`,
        message: `${b.consumed.toFixed(1)}${b.unit} logged vs ${b.target.toFixed(0)}${b.unit} daily cap.`,
      });
    }
  }

  const prot = byMetric.get('protein_g')!;
  if (prot.status === 'achieved') {
    alerts.push({
      severity: 'success',
      title: 'Protein Goal Achieved',
      message: `Hit ${prot.consumed.toFixed(1)}g of your ${prot.target.toFixed(0)}g protein target.`,
    });
  } else if (logs.length > 0 && prot.percent < 50) {
    alerts.push({
      severity: 'info',
      title: 'Protein Running Low',
      message: `Only ${prot.consumed.toFixed(1)}g protein logged so far (${prot.remaining.toFixed(0)}g to go).`,
    });
  }

  const water = byMetric.get('water_ml')!;
  if (water.status === 'achieved') {
    alerts.push({
      severity: 'success',
      title: 'Hydration Target Hit',
      message: `Logged ${water.consumed.toFixed(0)} ml of water today.`,
    });
  }

  if (logs.length === 0) {
    alerts.push({
      severity: 'info',
      title: 'No Meals Logged Yet',
      message: 'Use Quick Log or Saved Meals to start tracking today\'s nutrition.',
    });
  }
  return alerts;
}

function buildTrendSeries(
  logs: MealLog[],
  waters: StoredWaterLog[],
  weights: WeightLog[],
  startDate: string,
  endDate: string
): DailyTrendPoint[] {
  const mealsByDay = new Map<string, MealLog[]>();
  for (const m of logs) {
    if (m.log_date >= startDate && m.log_date <= endDate) {
      const arr = mealsByDay.get(m.log_date) || [];
      arr.push(m);
      mealsByDay.set(m.log_date, arr);
    }
  }
  const waterByDay = new Map<string, number>();
  for (const w of waters) {
    if (w.log_date >= startDate && w.log_date <= endDate) {
      waterByDay.set(w.log_date, (waterByDay.get(w.log_date) || 0) + w.amount_ml);
    }
  }
  const weightByDay = new Map(weights.map((wt) => [wt.log_date, wt.weight_kg]));

  return dateRangeStrings(startDate, endDate).map((d) => {
    const daySum = sumNutrients(mealsByDay.get(d) || []);
    return {
      log_date: d,
      ...daySum,
      water_ml: waterByDay.get(d) || 0,
      weight_kg: weightByDay.get(d) ?? null,
    };
  });
}

export function buildDashboardSummary(params: {
  logs: MealLog[];
  waters: StoredWaterLog[];
  weights: WeightLog[];
  target: DailyTarget;
  targetDate: string;
}): DashboardSummary {
  const dayLogs = params.logs
    .filter((l) => l.log_date === params.targetDate)
    .sort((a, b) => b.id - a.id);
  const waterMl = params.waters
    .filter((w) => w.log_date === params.targetDate)
    .reduce((acc, w) => acc + w.amount_ml, 0);

  const totals = sumNutrients(dayLogs);
  const budgets = buildBudgets(totals, waterMl, params.target);
  const alerts = buildDailyAlerts(budgets, dayLogs);

  const mealSlots: MealSlotSummary[] = MEAL_SLOTS.map((slot) => {
    const items = dayLogs.filter((l) => l.meal_slot === slot);
    return {
      meal_slot: slot,
      calories: round1(items.reduce((a, x) => a + x.calories, 0)),
      protein_g: round1(items.reduce((a, x) => a + x.protein_g, 0)),
      carbs_g: round1(items.reduce((a, x) => a + x.carbs_g, 0)),
      fat_g: round1(items.reduce((a, x) => a + x.fat_g, 0)),
      entries_count: items.length,
    };
  });

  const weeklyTrend = buildTrendSeries(
    params.logs,
    params.waters,
    params.weights,
    addDaysISO(params.targetDate, -6),
    params.targetDate
  );

  const sortedWeights = [...params.weights].sort((a, b) => b.log_date.localeCompare(a.log_date));
  return {
    log_date: params.targetDate,
    totals,
    water_ml: waterMl,
    target: params.target,
    budgets,
    alerts,
    meal_slots: mealSlots,
    weekly_trend: weeklyTrend,
    recent_logs: dayLogs,
    latest_weight: sortedWeights[0] ?? null,
  };
}

function groupBreakdown(logs: MealLog[], keyFn: (l: MealLog) => string): CategoryBreakdown[] {
  const totalCal = logs.reduce((a, l) => a + l.calories, 0) || 1.0;
  const buckets = new Map<string, MealLog[]>();
  for (const l of logs) {
    const k = keyFn(l);
    const arr = buckets.get(k) || [];
    arr.push(l);
    buckets.set(k, arr);
  }

  return Array.from(buckets.entries())
    .map(([name, groupLogs]) => {
      const cals = groupLogs.reduce((a, x) => a + x.calories, 0);
      return {
        name,
        calories: round1(cals),
        protein_g: round1(groupLogs.reduce((a, x) => a + x.protein_g, 0)),
        carbs_g: round1(groupLogs.reduce((a, x) => a + x.carbs_g, 0)),
        fat_g: round1(groupLogs.reduce((a, x) => a + x.fat_g, 0)),
        entries_count: groupLogs.length,
        percent_calories: logs.length > 0 ? round1((cals / totalCal) * 100) : 0,
      };
    })
    .sort((a, b) => b.calories - a.calories);
}

export function buildAnalyticsReport(params: {
  logs: MealLog[];
  waters: StoredWaterLog[];
  weights: WeightLog[];
  target: DailyTarget;
  startDate: string;
  endDate: string;
}): AnalyticsReport {
  const logs = params.logs
    .filter((l) => l.log_date >= params.startDate && l.log_date <= params.endDate)
    .sort((a, b) => a.log_date.localeCompare(b.log_date) || a.id - b.id);

  const dailySeries = buildTrendSeries(
    params.logs,
    params.waters,
    params.weights,
    params.startDate,
    params.endDate
  );
  const activeDays = dailySeries.filter((d) => d.calories > 0 || d.water_ml > 0);
  const denom = Math.max(activeDays.length, 1);

  const totalSum = sumNutrients(logs);
  const averages: NutrientProfile = {
    calories: round1(totalSum.calories / denom),
    protein_g: round1(totalSum.protein_g / denom),
    carbs_g: round1(totalSum.carbs_g / denom),
    fat_g: round1(totalSum.fat_g / denom),
    saturated_fat_g: round1(totalSum.saturated_fat_g / denom),
    fiber_g: round1(totalSum.fiber_g / denom),
    sugar_g: round1(totalSum.sugar_g / denom),
    sodium_mg: round1(totalSum.sodium_mg / denom),
  };
  const avgWater =
    activeDays.length > 0
      ? round1(activeDays.reduce((a, d) => a + d.water_ml, 0) / denom)
      : 0;

  const bySource = groupBreakdown(logs, (x) => x.source_tag);
  const byFoodGroup = groupBreakdown(logs, (x) => x.food_group);
  const byMealSlot = groupBreakdown(logs, (x) => x.meal_slot);

  const foodBuckets = new Map<string, MealLog[]>();
  for (const l of logs) {
    const arr = foodBuckets.get(l.food_name) || [];
    arr.push(l);
    foodBuckets.set(l.food_name, arr);
  }
  const contributors: TopFoodContributor[] = Array.from(foodBuckets.entries()).map(([foodName, items]) => ({
    food_name: foodName,
    food_group: items[0].food_group,
    times_logged: items.length,
    total_calories: round1(items.reduce((a, x) => a + x.calories, 0)),
    total_fat_g: round1(items.reduce((a, x) => a + x.fat_g, 0)),
    total_protein_g: round1(items.reduce((a, x) => a + x.protein_g, 0)),
    total_sugar_g: round1(items.reduce((a, x) => a + x.sugar_g, 0)),
  }));

  const topCalorie = [...contributors].sort((a, b) => b.total_calories - a.total_calories).slice(0, 8);
  const topFat = [...contributors].sort((a, b) => b.total_fat_g - a.total_fat_g).slice(0, 8);

  const insights: BudgetAlert[] = [];
  if (activeDays.length > 0) {
    if (averages.protein_g < params.target.protein_g * 0.85) {
      insights.push({
        severity: 'warning',
        title: 'Consistent Protein Gap',
        message: `Average daily protein (${averages.protein_g.toFixed(0)}g) is below your ${params.target.protein_g.toFixed(0)}g target.`,
      });
    } else {
      insights.push({
        severity: 'success',
        title: 'Strong Protein Consistency',
        message: `Averaging ${averages.protein_g.toFixed(0)}g protein per active day.`,
      });
    }
    if (averages.fiber_g < params.target.fiber_g * 0.75) {
      insights.push({
        severity: 'warning',
        title: 'Low Fiber Intake',
        message: `Average fiber is ${averages.fiber_g.toFixed(1)}g vs ${params.target.fiber_g.toFixed(0)}g target. Add oats, dals, or vegetables.`,
      });
    }
    if (averages.sugar_g > params.target.sugar_g) {
      insights.push({
        severity: 'danger',
        title: 'High Average Sugar',
        message: `Averaging ${averages.sugar_g.toFixed(1)}g sugar/day (above your ${params.target.sugar_g.toFixed(0)}g cap).`,
      });
    }
    const eatingOut = bySource.find((s) => s.name === 'Eating Out');
    if (eatingOut && eatingOut.percent_calories >= 35) {
      insights.push({
        severity: 'info',
        title: 'Dining Out Share Elevated',
        message: `${eatingOut.percent_calories.toFixed(1)}% of your calories came from Eating Out.`,
      });
    }
  }

  return {
    start_date: params.startDate,
    end_date: params.endDate,
    days_logged: activeDays.length,
    total_entries: logs.length,
    averages,
    average_water_ml: avgWater,
    daily_series: dailySeries,
    by_source: bySource,
    by_food_group: byFoodGroup,
    by_meal_slot: byMealSlot,
    top_calorie_foods: topCalorie,
    top_fat_foods: topFat,
    insights,
  };
}

function csvCell(v: string | number): string {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildLogsCsv(logs: MealLog[], startDate: string, endDate: string): string {
  const rows = logs
    .filter((l) => l.log_date >= startDate && l.log_date <= endDate)
    .sort((a, b) => a.log_date.localeCompare(b.log_date) || a.meal_slot.localeCompare(b.meal_slot) || a.id - b.id);

  const header = [
    'Date', 'Meal Slot', 'Food Name', 'Servings', 'Unit', 'Source', 'Food Group', 'Tags',
    'Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Saturated Fat (g)',
    'Fiber (g)', 'Sugar (g)', 'Sodium (mg)', 'Notes',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const l of rows) {
    lines.push(
      [
        formatDateDMY(l.log_date), l.meal_slot, l.food_name, l.servings, l.serving_unit, l.source_tag,
        l.food_group, l.tags.join(','), round1(l.calories), round1(l.protein_g),
        round1(l.carbs_g), round1(l.fat_g), round1(l.saturated_fat_g), round1(l.fiber_g),
        round1(l.sugar_g), round1(l.sodium_mg), l.notes || '',
      ]
        .map(csvCell)
        .join(',')
    );
  }
  return lines.join('\r\n');
}
