import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Droplets,
  Flame,
  Info,
  Layers,
  Plus,
  Scale,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api';
import { CustomFoodMixBuilder } from './CustomFoodMixBuilder';
import type {
  AnalyticsReport,
  BudgetProgress,
  DashboardSummary,
  FoodItem,
  MealLog,
  MealSlot,
  ParsedMealCandidate,
  SourceTag,
} from '../types';

interface Props {
  data: DashboardSummary;
  selectedDate: string;
  onDateChange: (d: string) => void;
  onRefresh: () => void;
  onQuickLog: () => void;
  onEditLog: (log: MealLog) => void;
}

const MACRO_COLORS = ['#10b981', '#3b82f6', '#f59e0b'];
const SOURCE_COLORS = ['#10b981', '#f97316', '#6366f1'];
const MEAL_SLOTS: MealSlot[] = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const SOURCE_TAGS: SourceTag[] = ['Homemade', 'Eating Out', 'Packaged'];
const QUICK_PICK_NAMES = [
  'Idli-Sambar',
  'Dal Makhani',
  'Butter Chicken',
  'Pav Bhaji',
  'Dhokla',
  'Momos',
  'Poha-Jalebi',
  'Machher Jhol',
  'Boiled Egg',
  'Whole Wheat Roti (Chapati)',
];

function shiftDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function statusLabel(status: BudgetProgress['status']) {
  switch (status) {
    case 'over':
      return 'Over Limit';
    case 'warning':
      return 'Near Limit';
    case 'low':
      return 'Needs More';
    case 'achieved':
      return 'Goal Met';
    default:
      return 'Good';
  }
}

function statusBadge(status: BudgetProgress['status']) {
  switch (status) {
    case 'over':
      return 'bg-rose-100 text-rose-700';
    case 'warning':
    case 'low':
      return 'bg-amber-100 text-amber-700';
    case 'achieved':
      return 'bg-emerald-100 text-emerald-700';
    default:
      return 'bg-slate-100 text-slate-600';
  }
}

function progressBarColor(status: BudgetProgress['status']) {
  switch (status) {
    case 'over':
      return 'bg-rose-500';
    case 'warning':
    case 'low':
      return 'bg-amber-500';
    case 'achieved':
      return 'bg-emerald-600';
    default:
      return 'bg-emerald-500';
  }
}

export const DashboardView: React.FC<Props> = ({
  data,
  selectedDate,
  onDateChange,
  onRefresh,
  onQuickLog,
  onEditLog,
}) => {
  const [weightInput, setWeightInput] = useState(
    data.latest_weight ? String(data.latest_weight.weight_kg) : ''
  );
  const [busyWater, setBusyWater] = useState(false);
  const [savingWeight, setSavingWeight] = useState(false);

  // Quick Add Food + Live Gain Preview state
  const [logMode, setLogMode] = useState<'quick' | 'mix'>('quick');
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [quickSlot, setQuickSlot] = useState<MealSlot>('Lunch');
  const [quickSource, setQuickSource] = useState<SourceTag>('Homemade');
  const [quickInput, setQuickInput] = useState('');
  const [remoteSuggestions, setRemoteSuggestions] = useState<FoodItem[] | null>(null);
  const [previewCandidates, setPreviewCandidates] = useState<ParsedMealCandidate[] | null>(null);
  const [previewFood, setPreviewFood] = useState<FoodItem | null>(null);
  const [previewServings, setPreviewServings] = useState(1);
  const [quickBusy, setQuickBusy] = useState(false);
  const [lastGainBanner, setLastGainBanner] = useState<{
    label: string;
    calories: number;
    protein_g: number;
    fat_g: number;
    carbs_g: number;
    fiber_g: number;
    sugar_g: number;
    sodium_mg: number;
    outcome?: string | null;
  } | null>(null);

  // Weekly & Monthly Reports state (embedded on scroll)
  const [periodTab, setPeriodTab] = useState<'weekly' | 'monthly'>('weekly');
  const [weeklyReport, setWeeklyReport] = useState<AnalyticsReport | null>(null);
  const [monthlyReport, setMonthlyReport] = useState<AnalyticsReport | null>(null);

  useEffect(() => {
    api.listFoods().then(setFoods).catch(() => {});
  }, []);

  useEffect(() => {
    const weekStart = shiftDays(selectedDate, -6);
    const monthStart = shiftDays(selectedDate, -29);
    Promise.all([
      api.getReports(weekStart, selectedDate),
      api.getReports(monthStart, selectedDate),
    ])
      .then(([w, m]) => {
        setWeeklyReport(w);
        setMonthlyReport(m);
      })
      .catch(() => {});
  }, [selectedDate, data.recent_logs.length, data.totals.calories]);

  useEffect(() => {
    const q = quickInput.trim();
    if (!q || q.includes(',') || previewFood) {
      setRemoteSuggestions(null);
      return;
    }
    const timer = setTimeout(() => {
      api.listFoods({ q, limit: 8 }).then(setRemoteSuggestions).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [quickInput, previewFood]);

  const suggestions = useMemo(() => {
    const q = quickInput.trim().toLowerCase();
    if (!q || q.includes(',') || previewFood) return [];
    if (remoteSuggestions !== null) return remoteSuggestions.slice(0, 6);
    return foods
      .filter((f) => f.name.toLowerCase().includes(q) || f.region.toLowerCase().includes(q))
      .slice(0, 6);
  }, [foods, remoteSuggestions, quickInput, previewFood]);

  const quickPicks = useMemo(() => {
    const map = new Map(foods.map((f) => [f.name, f]));
    return QUICK_PICK_NAMES.map((n) => map.get(n)).filter((x): x is FoodItem => Boolean(x));
  }, [foods]);

  // Live debounced parse preview when typing free text
  useEffect(() => {
    if (!quickInput.trim() || previewFood) {
      setPreviewCandidates(null);
      return;
    }
    const timer = setTimeout(() => {
      api
        .parseMealText(quickInput.trim(), quickSlot, quickSource)
        .then(setPreviewCandidates)
        .catch(() => setPreviewCandidates(null));
    }, 280);
    return () => clearTimeout(timer);
  }, [quickInput, quickSlot, quickSource, previewFood]);

  const calBudget = data.budgets.find((b) => b.metric === 'calories')!;
  const proteinBudget = data.budgets.find((b) => b.metric === 'protein_g')!;
  const carbsBudget = data.budgets.find((b) => b.metric === 'carbs_g')!;
  const fatBudget = data.budgets.find((b) => b.metric === 'fat_g')!;
  const fiberBudget = data.budgets.find((b) => b.metric === 'fiber_g')!;
  const sugarBudget = data.budgets.find((b) => b.metric === 'sugar_g')!;
  const sodiumBudget = data.budgets.find((b) => b.metric === 'sodium_mg')!;
  const satFatBudget = data.budgets.find((b) => b.metric === 'saturated_fat_g')!;

  const macroPieData = [
    { name: 'Protein (kcal)', value: Math.round(data.totals.protein_g * 4) },
    { name: 'Carbs (kcal)', value: Math.round(data.totals.carbs_g * 4) },
    { name: 'Fat (kcal)', value: Math.round(data.totals.fat_g * 9) },
  ].filter((d) => d.value > 0);

  const pendingGainTotals = useMemo(() => {
    if (previewFood) {
      return {
        label: `${previewServings} ${previewFood.serving_unit} ${previewFood.name}`,
        calories: +(previewFood.calories * previewServings).toFixed(1),
        protein_g: +(previewFood.protein_g * previewServings).toFixed(1),
        fat_g: +(previewFood.fat_g * previewServings).toFixed(1),
        carbs_g: +(previewFood.carbs_g * previewServings).toFixed(1),
        fiber_g: +(previewFood.fiber_g * previewServings).toFixed(1),
        sugar_g: +(previewFood.sugar_g * previewServings).toFixed(1),
        sodium_mg: +(previewFood.sodium_mg * previewServings).toFixed(0),
        outcome: previewFood.food_outcome,
      };
    }
    if (previewCandidates && previewCandidates.length > 0) {
      return {
        label: previewCandidates.map((c) => `${c.servings} × ${c.food_name}`).join(', '),
        calories: +previewCandidates.reduce((s, c) => s + c.calories, 0).toFixed(1),
        protein_g: +previewCandidates.reduce((s, c) => s + c.protein_g, 0).toFixed(1),
        fat_g: +previewCandidates.reduce((s, c) => s + c.fat_g, 0).toFixed(1),
        carbs_g: +previewCandidates.reduce((s, c) => s + c.carbs_g, 0).toFixed(1),
        fiber_g: +previewCandidates.reduce((s, c) => s + c.fiber_g, 0).toFixed(1),
        sugar_g: +previewCandidates.reduce((s, c) => s + c.sugar_g, 0).toFixed(1),
        sodium_mg: +previewCandidates.reduce((s, c) => s + c.sodium_mg, 0).toFixed(0),
        outcome: null,
      };
    }
    return null;
  }, [previewFood, previewServings, previewCandidates]);

  const handleConfirmAddFood = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (previewFood) {
      setQuickBusy(true);
      try {
        await api.createLog({
          log_date: selectedDate,
          meal_slot: quickSlot,
          food_name: previewFood.name,
          food_item_id: previewFood.id,
          servings: previewServings,
          serving_unit: previewFood.serving_unit,
          source_tag: quickSource,
          food_group: previewFood.category,
        });
        if (pendingGainTotals) setLastGainBanner(pendingGainTotals);
        setPreviewFood(null);
        setPreviewServings(1);
        setQuickInput('');
        onRefresh();
      } finally {
        setQuickBusy(false);
      }
      return;
    }

    if (!quickInput.trim()) return;
    setQuickBusy(true);
    try {
      const parsed =
        previewCandidates || (await api.parseMealText(quickInput.trim(), quickSlot, quickSource));
      for (const item of parsed) {
        await api.createLog({
          log_date: selectedDate,
          meal_slot: quickSlot,
          food_name: item.food_name,
          food_item_id: item.matched_food_id,
          servings: item.servings,
          serving_unit: item.serving_unit,
          source_tag: quickSource,
          food_group: item.food_group,
          calories: item.calories,
          protein_g: item.protein_g,
          carbs_g: item.carbs_g,
          fat_g: item.fat_g,
          saturated_fat_g: item.saturated_fat_g,
          fiber_g: item.fiber_g,
          sugar_g: item.sugar_g,
          sodium_mg: item.sodium_mg,
        });
      }
      setLastGainBanner({
        label: parsed.map((c) => `${c.servings} × ${c.food_name}`).join(', '),
        calories: +parsed.reduce((s, c) => s + c.calories, 0).toFixed(1),
        protein_g: +parsed.reduce((s, c) => s + c.protein_g, 0).toFixed(1),
        fat_g: +parsed.reduce((s, c) => s + c.fat_g, 0).toFixed(1),
        carbs_g: +parsed.reduce((s, c) => s + c.carbs_g, 0).toFixed(1),
        fiber_g: +parsed.reduce((s, c) => s + c.fiber_g, 0).toFixed(1),
        sugar_g: +parsed.reduce((s, c) => s + c.sugar_g, 0).toFixed(1),
        sodium_mg: +parsed.reduce((s, c) => s + c.sodium_mg, 0).toFixed(0),
      });
      setQuickInput('');
      setPreviewCandidates(null);
      onRefresh();
    } finally {
      setQuickBusy(false);
    }
  };

  const handleSelectSuggestion = (food: FoodItem) => {
    setPreviewFood(food);
    setPreviewServings(1);
    setQuickInput(food.name);
    setPreviewCandidates(null);
  };

  const handleAddWater = async (ml: number) => {
    setBusyWater(true);
    try {
      await api.addWater(selectedDate, ml);
      onRefresh();
    } finally {
      setBusyWater(false);
    }
  };

  const handleSaveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(weightInput);
    if (!val || val < 20 || val > 350) return;
    setSavingWeight(true);
    try {
      await api.upsertWeight(selectedDate, val);
      onRefresh();
    } finally {
      setSavingWeight(false);
    }
  };

  const handleDeleteLog = async (id: number) => {
    await api.deleteLog(id);
    onRefresh();
  };

  const activePeriodReport = periodTab === 'weekly' ? weeklyReport : monthlyReport;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Your Nutrition Today</h1>
          <p className="text-sm text-slate-500">
            See everything you have gained today, log what you just ate, and scroll down for weekly &amp; monthly analysis.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => onDateChange(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-xs"
          />
          <button
            onClick={onQuickLog}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            Photo / Custom Entry
          </button>
        </div>
      </div>

      {/* SECTION 1: WHAT I HAVE TAKEN SO FAR TODAY */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-wide text-slate-500 uppercase">
            1. What You Have Taken So Far ({selectedDate})
          </h2>
          <span className="text-xs text-slate-500">
            Goal Plan: <strong className="text-emerald-700">{data.target.preset_name}</strong>
          </span>
        </div>

        {/* Primary Macros */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Calories Gained
              </span>
              <Flame className="h-4 w-4 text-orange-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                {calBudget.consumed.toFixed(0)}
              </span>
              <span className="text-xs text-slate-500">/ {calBudget.target.toFixed(0)} kcal</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full ${progressBarColor(calBudget.status)}`}
                style={{ width: `${Math.min(calBudget.percent, 100)}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-xs">
              <span className="text-slate-500">{calBudget.percent}% of daily limit</span>
              <span
                className={`font-semibold ${
                  calBudget.remaining < 0 ? 'text-rose-600' : 'text-emerald-700'
                }`}
              >
                {calBudget.remaining >= 0
                  ? `${calBudget.remaining.toFixed(0)} left`
                  : `${Math.abs(calBudget.remaining).toFixed(0)} over`}
              </span>
            </div>
          </div>

          {[
            { label: 'Protein Gained', b: proteinBudget, accent: 'text-emerald-600' },
            { label: 'Fat Gained', b: fatBudget, accent: 'text-amber-600' },
            { label: 'Carbs Gained', b: carbsBudget, accent: 'text-blue-600' },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  {card.label}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusBadge(card.b.status)}`}>
                  {statusLabel(card.b.status)}
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className={`text-2xl font-bold tabular-nums ${card.accent}`}>
                  {card.b.consumed.toFixed(1)}g
                </span>
                <span className="text-xs text-slate-500">/ {card.b.target.toFixed(0)}g</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${progressBarColor(card.b.status)}`}
                  style={{ width: `${Math.min(card.b.percent, 100)}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span>{card.b.percent}%</span>
                <span>
                  {card.b.remaining >= 0
                    ? `${card.b.remaining.toFixed(1)}g left`
                    : `${Math.abs(card.b.remaining).toFixed(1)}g over`}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Fiber, Sugar, Saturated Fat, Sodium + Water + Macro Split */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Dietary Fiber', b: fiberBudget, color: 'text-teal-700' },
            { label: 'Sugar', b: sugarBudget, color: 'text-pink-700' },
            { label: 'Saturated Fat', b: satFatBudget, color: 'text-orange-700' },
            { label: 'Sodium (Salt)', b: sodiumBudget, color: 'text-indigo-700' },
          ].map((m) => (
            <div key={m.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{m.label}</span>
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${statusBadge(m.b.status)}`}>
                  {statusLabel(m.b.status)}
                </span>
              </div>
              <div className={`mt-1 text-lg font-bold tabular-nums ${m.color}`}>
                {m.b.consumed} {m.b.unit}
              </div>
              <div className="text-[11px] text-slate-400">
                Target: {m.b.target} {m.b.unit} ({m.b.percent}%)
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${progressBarColor(m.b.status)}`}
                  style={{ width: `${Math.min(m.b.percent, 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Alerts + Hydration & Weight */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900">Today&apos;s Nutrition Takeaways</h3>
            <div className="mt-3 space-y-2">
              {data.alerts.map((al, idx) => {
                const Icon =
                  al.severity === 'danger'
                    ? ShieldAlert
                    : al.severity === 'warning'
                      ? AlertTriangle
                      : al.severity === 'success'
                        ? CheckCircle2
                        : Info;
                const style =
                  al.severity === 'danger'
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : al.severity === 'warning'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : al.severity === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-sky-200 bg-sky-50 text-sky-800';
                return (
                  <div key={idx} className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm ${style}`}>
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <div className="font-semibold">{al.title}</div>
                      <div className="text-xs opacity-90">{al.message}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Droplets className="h-4 w-4 text-sky-500" />
                  Water Today
                </div>
                <span className="text-xs font-semibold text-sky-700">
                  {data.water_ml} / {data.target.water_ml} ml
                </span>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-sky-500"
                  style={{ width: `${Math.min((data.water_ml / data.target.water_ml) * 100, 100)}%` }}
                />
              </div>
              <div className="mt-3 flex gap-2">
                {[250, 500, 750].map((ml) => (
                  <button
                    key={ml}
                    type="button"
                    disabled={busyWater}
                    onClick={() => handleAddWater(ml)}
                    className="flex-1 rounded-lg border border-sky-200 bg-sky-50 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                  >
                    +{ml} ml
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveWeight} className="border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Scale className="h-3.5 w-3.5 text-slate-500" />
                  Weight Check-In (kg)
                </span>
                {data.latest_weight && (
                  <span className="text-xs text-slate-500">
                    Latest: {data.latest_weight.weight_kg} kg
                  </span>
                )}
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  type="number"
                  step="0.1"
                  placeholder="kg"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-sm"
                />
                <button
                  type="submit"
                  disabled={savingWeight}
                  className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* SECTION 2: ADD A MEAL & SEE WHAT YOU GAIN */}
      <section className="space-y-4">
        <h2 className="text-sm font-bold tracking-wide text-slate-500 uppercase">
          2. Add What You Just Ate &amp; See Your Nutrition Gain
        </h2>

        <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                Log a Meal or Food Item
              </h3>
              <p className="text-xs text-slate-500">
                Type or pick a dish below — you&apos;ll immediately see the calories, protein, fat, fiber &amp; more it adds to today.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-medium">
                {MEAL_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setQuickSlot(slot)}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      quickSlot === slot ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
              <select
                value={quickSource}
                onChange={(e) => setQuickSource(e.target.value as SourceTag)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                {SOURCE_TAGS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2 border-b border-slate-100 pb-3">
            <button
              type="button"
              onClick={() => setLogMode('quick')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                logMode === 'quick'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Quick Type / Pick Food
            </button>
            <button
              type="button"
              onClick={() => setLogMode('mix')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                logMode === 'mix'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Custom Food Mix (Rice + Curry + Curd + Sweets)
            </button>
          </div>

          {logMode === 'mix' ? (
            <CustomFoodMixBuilder
              foods={foods}
              selectedDate={selectedDate}
              mealSlot={quickSlot}
              sourceTag={quickSource}
              onAdded={(summary) => {
                setLastGainBanner(summary);
                onRefresh();
              }}
              onFoodCreated={() => api.listFoods().then(setFoods).catch(() => {})}
            />
          ) : (
            <>
              <form onSubmit={handleConfirmAddFood} className="relative mt-3 flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={quickInput}
                    onChange={(e) => {
                      setQuickInput(e.target.value);
                      setPreviewFood(null);
                    }}
                    placeholder="Type what you ate (e.g., Butter Chicken, 2 roti, or 1 plate Idli-Sambar)..."
                    className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                  {suggestions.length > 0 && (
                    <div className="absolute right-0 left-0 z-20 mt-1 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-lg">
                      {suggestions.map((f) => (
                        <button
                          type="button"
                          key={f.id}
                          onClick={() => handleSelectSuggestion(f)}
                          className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-emerald-50/60"
                        >
                          <div>
                            <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                              <span>{f.name}</span>
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                                {f.region}
                              </span>
                            </div>
                            {f.food_outcome && (
                              <div className="text-[11px] text-emerald-700">{f.food_outcome}</div>
                            )}
                          </div>
                          <div className="text-right text-xs font-semibold text-slate-700">
                            {f.calories} kcal / {f.serving_unit}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {previewFood && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                    <span className="text-slate-600">Qty:</span>
                    <input
                      type="number"
                      step="0.25"
                      min="0.25"
                      value={previewServings}
                      onChange={(e) => setPreviewServings(Math.max(0.25, Number(e.target.value) || 1))}
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm font-semibold"
                    />
                    <span className="text-slate-500">{previewFood.serving_unit}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={quickBusy || (!quickInput.trim() && !previewFood)}
                  className="rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {quickBusy ? 'Adding...' : 'Add to Today’s Gains'}
                </button>
              </form>

              {/* LIVE "WHAT YOU WILL GAIN FROM THIS FOOD" PREVIEW */}
              {pendingGainTotals && (
                <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-sky-900">
                      Preview — What you will gain from{' '}
                      <span className="underline">{pendingGainTotals.label}</span>:
                    </div>
                    {previewFood && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewFood(null);
                          setQuickInput('');
                        }}
                        className="text-xs text-slate-500 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-7">
                    <div className="rounded-lg bg-white p-2">
                      <div className="font-bold text-slate-900">+{pendingGainTotals.calories}</div>
                      <div className="text-[10px] text-slate-500">kcal</div>
                    </div>
                    <div className="rounded-lg bg-white p-2">
                      <div className="font-bold text-emerald-700">+{pendingGainTotals.protein_g}g</div>
                      <div className="text-[10px] text-slate-500">Protein</div>
                    </div>
                    <div className="rounded-lg bg-white p-2">
                      <div className="font-bold text-amber-700">+{pendingGainTotals.fat_g}g</div>
                      <div className="text-[10px] text-slate-500">Fat</div>
                    </div>
                    <div className="rounded-lg bg-white p-2">
                      <div className="font-bold text-blue-700">+{pendingGainTotals.carbs_g}g</div>
                      <div className="text-[10px] text-slate-500">Carbs</div>
                    </div>
                    <div className="rounded-lg bg-white p-2">
                      <div className="font-bold text-teal-700">+{pendingGainTotals.fiber_g}g</div>
                      <div className="text-[10px] text-slate-500">Fiber</div>
                    </div>
                    <div className="rounded-lg bg-white p-2">
                      <div className="font-bold text-pink-700">+{pendingGainTotals.sugar_g}g</div>
                      <div className="text-[10px] text-slate-500">Sugar</div>
                    </div>
                    <div className="rounded-lg bg-white p-2">
                      <div className="font-bold text-indigo-700">+{pendingGainTotals.sodium_mg}mg</div>
                      <div className="text-[10px] text-slate-500">Sodium</div>
                    </div>
                  </div>
                  {pendingGainTotals.outcome && (
                    <div className="mt-2 text-xs font-medium text-emerald-800">
                      Outcome: {pendingGainTotals.outcome}
                    </div>
                  )}
                </div>
              )}

              {/* 1-Click Popular & Regional Dish Pills */}
              {quickPicks.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-medium text-slate-400">Preview &amp; Pick:</span>
                  {quickPicks.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handleSelectSuggestion(f)}
                      title={f.food_outcome || f.category}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                    >
                      {f.name} ({f.calories} kcal)
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {/* POST-ADD CONFIRMATION BANNER */}
          {lastGainBanner && (
            <div className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-emerald-950">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Added to Today&apos;s Gains: {lastGainBanner.label}
              </div>
              <div className="mt-1 text-xs text-emerald-800">
                You gained <strong>+{lastGainBanner.calories} kcal</strong> •{' '}
                <strong>+{lastGainBanner.protein_g}g protein</strong> •{' '}
                <strong>+{lastGainBanner.fat_g}g fat</strong> •{' '}
                <strong>+{lastGainBanner.carbs_g}g carbs</strong> •{' '}
                <strong>+{lastGainBanner.fiber_g}g fiber</strong> •{' '}
                <strong>+{lastGainBanner.sugar_g}g sugar</strong> •{' '}
                <strong>+{lastGainBanner.sodium_mg}mg sodium</strong>. Your totals above are now updated!
              </div>
            </div>
          )}
        </div>

        {/* Today's Meals & Macro Split */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-2">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Meals Logged Today ({data.recent_logs.length})
              </h3>
              <button
                onClick={onQuickLog}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                + Photo / Saved Combos
              </button>
            </div>
            {data.recent_logs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No meals logged for {selectedDate} yet. Use the box above to log your first meal!
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.recent_logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-3">
                      {log.photo_url && (
                        <img
                          src={log.photo_url}
                          alt={log.food_name}
                          className="h-10 w-10 rounded-lg border border-slate-200 object-cover"
                        />
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-slate-900">{log.food_name}</span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {log.meal_slot}
                          </span>
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            {log.source_tag}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {log.servings} {log.serving_unit} • Fiber {log.fiber_g}g • Sugar {log.sugar_g}g • Na {log.sodium_mg}mg
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right text-xs text-slate-500 tabular-nums">
                        <div className="text-sm font-semibold text-slate-900">{log.calories} kcal</div>
                        P {log.protein_g}g • C {log.carbs_g}g • F {log.fat_g}g
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => onEditLog(log)}
                          className="rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeleteLog(log.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Macro Split & Meal Slot Summary */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">Today&apos;s Macro Balance</h3>
              {macroPieData.length === 0 ? (
                <div className="flex h-44 items-center justify-center text-sm text-slate-400">
                  Log a meal to see macro balance
                </div>
              ) : (
                <div className="mt-2 h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={macroPieData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={42}
                        outerRadius={66}
                        paddingAngle={3}
                      >
                        {macroPieData.map((_, i) => (
                          <Cell key={i} fill={MACRO_COLORS[i % MACRO_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="flex justify-center gap-4 text-xs text-slate-600">
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Protein
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-blue-500" /> Carbs
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Fat
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">Calories by Meal</h3>
              <div className="mt-3 h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.meal_slots}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="meal_slot" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="calories" name="Calories" fill="#0f766e" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: SCROLL FOR WEEKLY & MONTHLY ANALYSIS */}
      <section className="space-y-4 border-t border-slate-200 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <BarChart3 className="h-5 w-5 text-emerald-600" />
              Weekly &amp; Monthly Food Intake Analysis
            </h2>
            <p className="text-sm text-slate-500">
              Your average daily nutrition, calorie trends, and food habits over the last 7 days or 30 days.
            </p>
          </div>
          <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold shadow-xs">
            <button
              type="button"
              onClick={() => setPeriodTab('weekly')}
              className={`flex items-center gap-1.5 rounded-lg px-4 py-1.5 transition ${
                periodTab === 'weekly'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Calendar className="h-4 w-4" />
              Weekly (Last 7 Days)
            </button>
            <button
              type="button"
              onClick={() => setPeriodTab('monthly')}
              className={`flex items-center gap-1.5 rounded-lg px-4 py-1.5 transition ${
                periodTab === 'monthly'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <TrendingUp className="h-4 w-4" />
              Monthly (Last 30 Days)
            </button>
          </div>
        </div>

        {/* Side-by-side Weekly vs Monthly Snapshot Cards */}
        {weeklyReport && monthlyReport && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[
              { title: 'Weekly Average (7 Days)', rep: weeklyReport, highlight: periodTab === 'weekly' },
              { title: 'Monthly Average (30 Days)', rep: monthlyReport, highlight: periodTab === 'monthly' },
            ].map((block) => (
              <div
                key={block.title}
                className={`rounded-2xl border bg-white p-5 shadow-xs ${
                  block.highlight ? 'border-emerald-400 ring-1 ring-emerald-200' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900">{block.title}</h3>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {block.rep.days_logged} active days • {block.rep.total_entries} meals
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-5">
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <div className="text-base font-bold text-slate-900">
                      {block.rep.averages.calories.toFixed(0)}
                    </div>
                    <div className="text-[10px] text-slate-500">kcal/day</div>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 p-2.5">
                    <div className="text-base font-bold text-emerald-700">
                      {block.rep.averages.protein_g.toFixed(1)}g
                    </div>
                    <div className="text-[10px] text-slate-500">Protein/day</div>
                  </div>
                  <div className="rounded-xl bg-amber-50/70 p-2.5">
                    <div className="text-base font-bold text-amber-700">
                      {block.rep.averages.fat_g.toFixed(1)}g
                    </div>
                    <div className="text-[10px] text-slate-500">Fat/day</div>
                  </div>
                  <div className="rounded-xl bg-blue-50/70 p-2.5">
                    <div className="text-base font-bold text-blue-700">
                      {block.rep.averages.carbs_g.toFixed(1)}g
                    </div>
                    <div className="text-[10px] text-slate-500">Carbs/day</div>
                  </div>
                  <div className="rounded-xl bg-teal-50/70 p-2.5">
                    <div className="text-base font-bold text-teal-700">
                      {block.rep.averages.fiber_g.toFixed(1)}g
                    </div>
                    <div className="text-[10px] text-slate-500">Fiber/day</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {activePeriodReport && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {periodTab === 'weekly' ? '7-Day' : '30-Day'} Daily Intake Trend (Calories, Protein, Fat &amp; Fiber)
              </h3>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  {periodTab === 'weekly' ? (
                    <AreaChart data={activePeriodReport.daily_series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="log_date" tickFormatter={(v) => v.slice(5)} fontSize={12} />
                      <YAxis fontSize={12} />
                      <Tooltip />
                      <Legend />
                      <Area
                        type="monotone"
                        dataKey="calories"
                        name="Calories (kcal)"
                        stroke="#10b981"
                        fill="#a7f3d0"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  ) : (
                    <LineChart data={activePeriodReport.daily_series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="log_date" tickFormatter={(v) => v.slice(5)} fontSize={11} />
                      <YAxis yAxisId="left" fontSize={11} />
                      <YAxis yAxisId="right" orientation="right" fontSize={11} />
                      <Tooltip />
                      <Legend />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="calories"
                        name="Calories"
                        stroke="#0f766e"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="protein_g"
                        name="Protein (g)"
                        stroke="#10b981"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="fat_g"
                        name="Fat (g)"
                        stroke="#f59e0b"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="fiber_g"
                        name="Fiber (g)"
                        stroke="#0ea5e9"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900">
                  Homemade vs. Eating Out ({periodTab === 'weekly' ? '7D' : '30D'})
                </h3>
                <div className="mt-3 space-y-2 text-xs">
                  {activePeriodReport.by_source.length === 0 ? (
                    <div className="text-slate-400">No entries in this period yet.</div>
                  ) : (
                    activePeriodReport.by_source.map((s, i) => (
                      <div
                        key={s.name}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
                      >
                        <span className="flex items-center gap-2 font-medium text-slate-800">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: SOURCE_COLORS[i % SOURCE_COLORS.length] }}
                          />
                          {s.name}
                        </span>
                        <span className="font-semibold text-slate-700 tabular-nums">
                          {s.calories} kcal ({s.percent_calories}%)
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900">
                  Top Calorie Foods ({periodTab === 'weekly' ? '7D' : '30D'})
                </h3>
                <div className="mt-2 divide-y divide-slate-100 text-xs">
                  {activePeriodReport.top_calorie_foods.length === 0 ? (
                    <div className="py-3 text-slate-400">Log meals to see your top calorie foods.</div>
                  ) : (
                    activePeriodReport.top_calorie_foods.slice(0, 4).map((f) => (
                      <div key={f.food_name} className="flex items-center justify-between py-2">
                        <span className="font-medium text-slate-800">
                          {f.food_name} ({f.times_logged}×)
                        </span>
                        <span className="font-semibold text-slate-700 tabular-nums">
                          {f.total_calories} kcal
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
