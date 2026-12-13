import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  Camera,
  CheckCircle2,
  Droplets,
  Info,
  Plus,
  Scale,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api';
import { DateInput } from './DateInput';
import { formatDateDMY } from '../utils/dateFormat';
import type { BudgetProgress, DashboardSummary, MealLog } from '../types';

interface Props {
  data: DashboardSummary;
  selectedDate: string;
  profileConfigured: boolean;
  onDateChange: (d: string) => void;
  onRefresh: () => void;
  onQuickLog: () => void;
  onEditLog: (log: MealLog) => void;
  onNavigate: (tab: 'log-meal' | 'analytics' | 'targets', subTab?: 'photo' | 'smart') => void;
}

const MACRO_COLORS = ['#10b981', '#3b82f6', '#f59e0b'];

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

function statusLabel(status: BudgetProgress['status']) {
  switch (status) {
    case 'over':
      return 'Over';
    case 'warning':
      return 'Near Cap';
    case 'low':
      return 'Low';
    case 'achieved':
      return 'Met';
    default:
      return 'On Track';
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

const RingGauge: React.FC<{
  percent: number;
  stroke: string;
  centerLabel: string;
}> = ({ percent, stroke, centerLabel }) => {
  const r = 24;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circ - (clamped / 100) * circ;
  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-16 w-16 -rotate-90" viewBox="0 0 60 60">
        <circle cx="30" cy="30" r={r} fill="none" stroke="#e2e8f0" strokeWidth="6" />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="absolute text-xs font-bold text-slate-800 tabular-nums">{centerLabel}</span>
    </div>
  );
};

export const DashboardView: React.FC<Props> = ({
  data,
  selectedDate,
  profileConfigured,
  onDateChange,
  onRefresh,
  onQuickLog,
  onEditLog,
  onNavigate,
}) => {
  const [weightInput, setWeightInput] = useState(
    data.latest_weight ? String(data.latest_weight.weight_kg) : ''
  );
  const [busyWater, setBusyWater] = useState(false);
  const [savingWeight, setSavingWeight] = useState(false);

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

  const ringCards = [
    {
      label: 'Calories',
      b: calBudget,
      stroke: calBudget.status === 'over' ? '#f43f5e' : '#f97316',
      unit: 'kcal',
      digits: 0,
    },
    {
      label: 'Protein',
      b: proteinBudget,
      stroke: '#10b981',
      unit: 'g',
      digits: 1,
    },
    {
      label: 'Carbs',
      b: carbsBudget,
      stroke: '#3b82f6',
      unit: 'g',
      digits: 1,
    },
    {
      label: 'Fat',
      b: fatBudget,
      stroke: '#f59e0b',
      unit: 'g',
      digits: 1,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Compact Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <DateInput
            ariaLabel="Dashboard date"
            value={selectedDate}
            onChange={onDateChange}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-xs"
          />
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            Active Plan: {data.target.preset_name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('log-meal', 'photo')}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-slate-800"
          >
            <Camera className="h-3.5 w-3.5 text-emerald-400" />
            Scan Food Photo
          </button>
          <button
            type="button"
            onClick={() => onNavigate('log-meal', 'smart')}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Meal
          </button>
          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
          >
            <BarChart3 className="h-3.5 w-3.5 text-emerald-600" />
            Diagrams &amp; Trends
          </button>
        </div>
      </div>

      {/* Onboarding Banner if Age/Height/Weight not yet saved */}
      {!profileConfigured && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <Calculator className="h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <strong>Personalize your minimum daily target:</strong> Enter your{' '}
              <strong>Age, Height &amp; Weight</strong> to auto-calculate calorie, protein, fiber &amp; water targets tailored to your body.
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('targets')}
            className="rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Set Age, Height &amp; Weight
          </button>
        </div>
      )}

      {/* Primary Macro Rings */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ringCards.map((card) => (
          <div
            key={card.label}
            className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <RingGauge
              percent={card.b.percent}
              stroke={card.stroke}
              centerLabel={`${Math.round(card.b.percent)}%`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  {card.label}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadge(
                    card.b.status
                  )}`}
                >
                  {statusLabel(card.b.status)}
                </span>
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="text-xl font-bold text-slate-900 tabular-nums">
                  {card.b.consumed.toFixed(card.digits)}
                  {card.unit === 'g' ? 'g' : ''}
                </span>
                <span className="text-xs text-slate-400">
                  / {card.b.target.toFixed(0)} {card.unit}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                {card.b.remaining >= 0
                  ? `${card.b.remaining.toFixed(card.digits)} ${card.unit} left`
                  : `${Math.abs(card.b.remaining).toFixed(card.digits)} ${card.unit} over`}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Micro Nutrient Bars */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Dietary Fiber', b: fiberBudget, color: 'text-teal-700' },
          { label: 'Sugar', b: sugarBudget, color: 'text-pink-700' },
          { label: 'Saturated Fat', b: satFatBudget, color: 'text-orange-700' },
          { label: 'Sodium (Salt)', b: sodiumBudget, color: 'text-indigo-700' },
        ].map((m) => (
          <div key={m.label} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">{m.label}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${statusBadge(m.b.status)}`}>
                {statusLabel(m.b.status)}
              </span>
            </div>
            <div className={`mt-1 text-base font-bold tabular-nums ${m.color}`}>
              {m.b.consumed} {m.b.unit}{' '}
              <span className="text-xs font-normal text-slate-400">/ {m.b.target}</span>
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

      {/* Main 3-Column Visual Summary: Meals + Diagrams + Takeaways/Water/Weight */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Meals Logged Today */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Today&apos;s Meals ({data.recent_logs.length})
            </h3>
            <button
              onClick={onQuickLog}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              + Quick Add
            </button>
          </div>
          {data.recent_logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No meals logged for {formatDateDMY(selectedDate)} yet. Use <strong>Scan Food Photo</strong> or{' '}
              <strong>Log Meal</strong> above.
            </div>
          ) : (
            <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {data.recent_logs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {log.photo_url && (
                      <img
                        src={log.photo_url}
                        alt={log.food_name}
                        className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 object-cover"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900">{log.food_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {log.meal_slot} • {log.servings} {log.serving_unit} • {log.source_tag}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right text-[11px] text-slate-500 tabular-nums">
                      <div className="text-xs font-bold text-slate-900">{log.calories} kcal</div>
                      P {log.protein_g}g • F {log.fat_g}g
                    </div>
                    <button
                      onClick={() => onEditLog(log)}
                      className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDeleteLog(log.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Diagrams: Macro Balance Donut + Calories by Meal Slot */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">Macro Energy Split</h3>
            {macroPieData.length === 0 ? (
              <div className="flex h-36 items-center justify-center text-xs text-slate-400">
                Log a meal to view macro split
              </div>
            ) : (
              <div className="mt-1 h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={macroPieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={36}
                      outerRadius={58}
                      paddingAngle={3}
                    >
                      {macroPieData.map((_, i) => (
                        <Cell key={i} fill={MACRO_COLORS[i % MACRO_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="-mt-2 flex justify-center gap-3 text-[11px] text-slate-600">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" /> Protein
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-blue-500" /> Carbs
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-amber-500" /> Fat
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">Calories by Meal Slot</h3>
            <div className="mt-2 h-36">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.meal_slots} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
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

        {/* Hydration, Weight & Nutrition Takeaways */}
        <div className="space-y-4 lg:col-span-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Droplets className="h-4 w-4 text-sky-500" />
                Water
              </div>
              <span className="text-xs font-semibold text-sky-700">
                {data.water_ml} / {data.target.water_ml} ml
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-sky-500"
                style={{ width: `${Math.min((data.water_ml / data.target.water_ml) * 100, 100)}%` }}
              />
            </div>
            <div className="mt-2.5 flex gap-1.5">
              {[250, 500, 750].map((ml) => (
                <button
                  key={ml}
                  type="button"
                  disabled={busyWater}
                  onClick={() => handleAddWater(ml)}
                  className="flex-1 rounded-lg border border-sky-200 bg-sky-50 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                >
                  +{ml}
                </button>
              ))}
            </div>

            <form onSubmit={handleSaveWeight} className="mt-4 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 font-semibold text-slate-700">
                  <Scale className="h-3.5 w-3.5 text-slate-500" />
                  Weight (kg)
                </span>
                {data.latest_weight && (
                  <span className="text-slate-400">{data.latest_weight.weight_kg} kg</span>
                )}
              </div>
              <div className="mt-1.5 flex gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  placeholder="kg"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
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

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">Takeaways</h3>
            <div className="mt-2 space-y-2">
              {data.alerts.slice(0, 3).map((al, idx) => {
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
                  <div key={idx} className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs ${style}`}>
                    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div>
                      <div className="font-semibold">{al.title}</div>
                      <div className="text-[11px] opacity-90">{al.message}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
