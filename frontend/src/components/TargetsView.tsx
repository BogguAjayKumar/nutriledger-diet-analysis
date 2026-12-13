import React, { useEffect, useState } from 'react';
import {
  Activity,
  Calculator,
  Check,
  Copy,
  Ruler,
  Scale,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, isNativeOfflineMode } from '../api';
import type {
  ActivityLevel,
  DailyTarget,
  GoalType,
  ProfileTargetCalculation,
  SexType,
} from '../types';

interface Props {
  onUpdated: () => void;
}

const PRESET_CARDS = [
  {
    name: 'Maintenance',
    desc: 'Balanced everyday energy & micronutrient targets',
    badge: '2100 kcal',
  },
  {
    name: 'Fat Loss',
    desc: 'Calorie deficit with higher protein & fiber to stay full',
    badge: '1650 kcal',
  },
  {
    name: 'Muscle Gain',
    desc: 'Calorie surplus with high protein for strength & recovery',
    badge: '2650 kcal',
  },
  {
    name: 'Low Carb',
    desc: 'Reduced carbs & sugar, higher protein and healthy fats',
    badge: '1900 kcal',
  },
];

export const TargetsView: React.FC<Props> = ({ onUpdated }) => {
  const [target, setTarget] = useState<DailyTarget | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mobileUrl, setMobileUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Body Profile state (Age, Height, Weight)
  const [age, setAge] = useState<number>(28);
  const [heightCm, setHeightCm] = useState<number>(170);
  const [weightKg, setWeightKg] = useState<number>(70);
  const [sex, setSex] = useState<SexType>('unspecified');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('light');
  const [goalType, setGoalType] = useState<GoalType>('minimum');
  const [profileConfigured, setProfileConfigured] = useState(false);
  const [calcPreview, setCalcPreview] = useState<ProfileTargetCalculation | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const nativeMode = isNativeOfflineMode();

  useEffect(() => {
    Promise.all([api.getTargets(), api.getProfile()])
      .then(([tgt, prof]) => {
        setTarget(tgt);
        setProfileConfigured(prof.is_configured);
        if (prof.profile.age) setAge(prof.profile.age);
        if (prof.profile.height_cm) setHeightCm(prof.profile.height_cm);
        if (prof.profile.weight_kg) setWeightKg(prof.profile.weight_kg);
        if (prof.profile.sex) setSex(prof.profile.sex);
        if (prof.profile.activity_level) setActivityLevel(prof.profile.activity_level);
        if (prof.profile.goal_type) setGoalType(prof.profile.goal_type);
        if (prof.calculation) setCalcPreview(prof.calculation);
      })
      .catch(() => {});

    if (!nativeMode) {
      fetch('/api/network-info')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.mobile_url) setMobileUrl(d.mobile_url);
        })
        .catch(() => {});
    }
  }, [nativeMode]);

  // Live preview of minimum target whenever Age, Height, Weight, Sex, Activity, or Goal changes
  useEffect(() => {
    if (age < 10 || age > 110 || heightCm < 80 || heightCm > 250 || weightKg < 20 || weightKg > 350) {
      return;
    }
    const timer = setTimeout(() => {
      api
        .previewProfile({
          age,
          height_cm: heightCm,
          weight_kg: weightKg,
          sex,
          activity_level: activityLevel,
          goal_type: goalType,
        })
        .then(setCalcPreview)
        .catch(() => {});
    }, 150);
    return () => clearTimeout(timer);
  }, [age, heightCm, weightKg, sex, activityLevel, goalType]);

  if (!target) {
    return <div className="py-12 text-center text-sm text-slate-400">Loading profile &amp; targets...</div>;
  }

  const handleSaveProfileAndApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setSavedMsg(null);
    try {
      const res = await api.saveProfile({
        age,
        height_cm: heightCm,
        weight_kg: weightKg,
        sex,
        activity_level: activityLevel,
        goal_type: goalType,
        apply_target: true,
      });
      setProfileConfigured(true);
      if (res.calculation) setCalcPreview(res.calculation);
      if (res.applied_target) setTarget(res.applied_target);
      setSavedMsg(
        `Saved Body Profile (Age ${age}, ${heightCm} cm, ${weightKg} kg) & applied ${
          res.applied_target?.calories.toFixed(0) || ''
        } kcal minimum target!`
      );
      onUpdated();
    } finally {
      setSavingProfile(false);
    }
  };

  const handleApplyPreset = async (presetName: string) => {
    const updated = await api.applyTargetPreset(presetName);
    setTarget(updated);
    setSavedMsg(`Applied "${presetName}" preset.`);
    onUpdated();
  };

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const updated = await api.updateTargets({
        preset_name: target.preset_name || 'Custom',
        calories: target.calories,
        protein_g: target.protein_g,
        carbs_g: target.carbs_g,
        fat_g: target.fat_g,
        saturated_fat_g: target.saturated_fat_g,
        fiber_g: target.fiber_g,
        sugar_g: target.sugar_g,
        sodium_mg: target.sodium_mg,
        water_ml: target.water_ml,
      });
      setTarget(updated);
      setSavedMsg('Daily nutrition budgets saved!');
      onUpdated();
    } finally {
      setSaving(false);
    }
  };

  const handleClearLogs = async () => {
    await api.clearAllLogs();
    setSavedMsg('All meal, water, and weight logs cleared.');
    onUpdated();
  };

  const bmiPosPercent = calcPreview
    ? Math.max(2, Math.min(98, ((calcPreview.bmi - 14) / (38 - 14)) * 100))
    : 40;

  const calorieComparisonData = calcPreview
    ? [
        { name: 'Resting BMR', kcal: calcPreview.bmr_calories, fill: '#64748b' },
        { name: 'Min Target', kcal: calcPreview.minimum_calories, fill: '#10b981' },
        { name: 'Selected Goal', kcal: calcPreview.recommended_target.calories, fill: '#0ea5e9' },
        { name: 'Maintenance', kcal: calcPreview.tdee_calories, fill: '#f59e0b' },
      ]
    : [];

  return (
    <div className="space-y-6">
      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          <Check className="h-4 w-4 shrink-0" />
          {savedMsg}
        </div>
      )}

      {/* BODY PROFILE & MINIMUM TARGET CALCULATOR (AGE + HEIGHT + WEIGHT) */}
      <form
        onSubmit={handleSaveProfileAndApply}
        className="space-y-5 rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Calculator className="h-5 w-5 text-emerald-600" />
              Personal Target Calculator (Age, Height &amp; Weight)
            </h2>
            <p className="text-xs text-slate-500">
              Enter your age, height, and weight to compute a safe minimum daily nutrition target matching all three factors.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              profileConfigured
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            {profileConfigured ? 'Profile Saved' : 'Setup Recommended'}
          </span>
        </div>

        {/* Inputs Grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <label className="text-xs font-semibold text-slate-700">Age (years) *</label>
            <input
              type="number"
              min={10}
              max={110}
              required
              value={age}
              onChange={(e) => setAge(Math.max(10, Math.min(110, Number(e.target.value) || 10)))}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <label className="flex items-center gap-1 text-xs font-semibold text-slate-700">
              <Ruler className="h-3.5 w-3.5 text-slate-400" />
              Height (cm) *
            </label>
            <input
              type="number"
              min={80}
              max={250}
              step="0.5"
              required
              value={heightCm}
              onChange={(e) => setHeightCm(Math.max(80, Math.min(250, Number(e.target.value) || 80)))}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <label className="flex items-center gap-1 text-xs font-semibold text-slate-700">
              <Scale className="h-3.5 w-3.5 text-slate-400" />
              Weight (kg) *
            </label>
            <input
              type="number"
              min={20}
              max={350}
              step="0.1"
              required
              value={weightKg}
              onChange={(e) => setWeightKg(Math.max(20, Math.min(350, Number(e.target.value) || 20)))}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <label className="text-xs font-semibold text-slate-700">Sex</label>
            <select
              value={sex}
              onChange={(e) => setSex(e.target.value as SexType)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-medium text-slate-800"
            >
              <option value="unspecified">Prefer Neutral</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <label className="flex items-center gap-1 text-xs font-semibold text-slate-700">
              <Activity className="h-3.5 w-3.5 text-slate-400" />
              Activity
            </label>
            <select
              value={activityLevel}
              onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-medium text-slate-800"
            >
              <option value="sedentary">Sedentary</option>
              <option value="light">Light (1–3d/wk)</option>
              <option value="moderate">Moderate (3–5d/wk)</option>
              <option value="active">Very Active</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <label className="text-xs font-semibold text-slate-700">Target Mode</label>
            <select
              value={goalType}
              onChange={(e) => setGoalType(e.target.value as GoalType)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-medium text-slate-800"
            >
              <option value="minimum">Minimum Target</option>
              <option value="maintenance">Maintenance</option>
              <option value="muscle_gain">Muscle Gain</option>
            </select>
          </div>
        </div>

        {/* Live Diagrammatical Target Breakdown */}
        {calcPreview && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left: BMI Gauge + Explanation + Macro Minimums */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    BMI &amp; Healthy Weight Band
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-slate-900 tabular-nums">
                      {calcPreview.bmi}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                      {calcPreview.bmi_category}
                    </span>
                  </div>
                </div>
                <div className="text-right text-xs text-slate-600">
                  Healthy range for {heightCm} cm:{' '}
                  <strong className="text-slate-900">
                    {calcPreview.healthy_weight_min_kg}–{calcPreview.healthy_weight_max_kg} kg
                  </strong>
                </div>
              </div>

              {/* Visual BMI Bar */}
              <div>
                <div className="relative h-3 w-full overflow-hidden rounded-full bg-gradient-to-r from-sky-400 via-emerald-500 via-amber-400 to-rose-500">
                  <div
                    className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-slate-950 ring-2 ring-white"
                    style={{ left: `${bmiPosPercent}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-500">
                  <span>Under (&lt;18.5)</span>
                  <span>Healthy (18.5–24.9)</span>
                  <span>Over (25–29.9)</span>
                  <span>Obese (30+)</span>
                </div>
              </div>

              {/* Recommended Minimum Target Cards */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="rounded-xl bg-white p-2.5 text-center shadow-2xs">
                  <div className="text-base font-bold text-emerald-700 tabular-nums">
                    {calcPreview.recommended_target.calories}
                  </div>
                  <div className="text-[10px] text-slate-500">kcal/day</div>
                </div>
                <div className="rounded-xl bg-white p-2.5 text-center shadow-2xs">
                  <div className="text-base font-bold text-slate-900 tabular-nums">
                    {calcPreview.recommended_target.protein_g}g
                  </div>
                  <div className="text-[10px] text-slate-500">Min Protein</div>
                </div>
                <div className="rounded-xl bg-white p-2.5 text-center shadow-2xs">
                  <div className="text-base font-bold text-blue-700 tabular-nums">
                    {calcPreview.recommended_target.carbs_g}g
                  </div>
                  <div className="text-[10px] text-slate-500">Carbs Cap</div>
                </div>
                <div className="rounded-xl bg-white p-2.5 text-center shadow-2xs">
                  <div className="text-base font-bold text-amber-700 tabular-nums">
                    {calcPreview.recommended_target.fat_g}g
                  </div>
                  <div className="text-[10px] text-slate-500">Fat Cap</div>
                </div>
                <div className="rounded-xl bg-white p-2.5 text-center shadow-2xs">
                  <div className="text-base font-bold text-sky-700 tabular-nums">
                    {calcPreview.recommended_target.water_ml}ml
                  </div>
                  <div className="text-[10px] text-slate-500">Min Water</div>
                </div>
              </div>

              <ul className="space-y-1 text-xs text-slate-600">
                {calcPreview.explanation.map((line, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Right: Diagrammatical Calorie Comparison Chart */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-5">
              <div>
                <div className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Energy Target Diagram (kcal/day)
                </div>
                <div className="mt-2 h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={calorieComparisonData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="kcal" name="Calories (kcal)" radius={[6, 6, 0, 0]}>
                        {calorieComparisonData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="mt-3 w-full rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                {savingProfile
                  ? 'Applying Target...'
                  : `Save Profile & Apply ${calcPreview.recommended_target.calories} kcal Target`}
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Presets */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PRESET_CARDS.map((p) => {
          const active = target.preset_name === p.name;
          return (
            <button
              key={p.name}
              type="button"
              onClick={() => handleApplyPreset(p.name)}
              className={`rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">{p.name}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                  {p.badge}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">{p.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Custom Form */}
      <form
        onSubmit={handleSaveCustom}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h2 className="font-semibold text-slate-900">Fine-Tune Daily Limits &amp; Goals</h2>
          </div>
          <span className="text-xs text-slate-500">Active plan: {target.preset_name}</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            ['calories', 'Calorie Limit (kcal/day)', 'limit'],
            ['protein_g', 'Protein Goal (g/day)', 'goal'],
            ['carbs_g', 'Carbs Limit (g/day)', 'limit'],
            ['fat_g', 'Total Fat Limit (g/day)', 'limit'],
            ['saturated_fat_g', 'Saturated Fat Cap (g/day)', 'limit'],
            ['fiber_g', 'Dietary Fiber Goal (g/day)', 'goal'],
            ['sugar_g', 'Sugar Cap (g/day)', 'limit'],
            ['sodium_mg', 'Sodium Cap (mg/day)', 'limit'],
            ['water_ml', 'Hydration Goal (ml/day)', 'goal'],
          ].map(([field, label, mode]) => (
            <div key={field} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">{label}</label>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    mode === 'goal' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {mode === 'goal' ? 'Minimum Goal' : 'Upper Cap'}
                </span>
              </div>
              <input
                type="number"
                min="0"
                step="1"
                value={target[field as keyof DailyTarget] as number}
                onChange={(e) =>
                  setTarget({
                    ...target,
                    preset_name: 'Custom',
                    [field]: Number(e.target.value) || 0,
                  })
                }
                className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900"
              />
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-600 px-6 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            {saving ? 'Saving...' : 'Save Budget Targets'}
          </button>
        </div>
      </form>

      {/* Mobile & PWA Access */}
      {!nativeMode && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
          <div className="space-y-1">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Smartphone className="h-4 w-4 text-emerald-600" />
              Use on Mobile (Android &amp; iOS PWA)
            </h3>
            <p className="text-xs text-slate-600">
              Open this URL in your phone&apos;s browser on the same Wi-Fi, then tap{' '}
              <strong>Add to Home Screen</strong> / <strong>Install App</strong>.
            </p>
            {mobileUrl && (
              <div className="pt-1 font-mono text-xs font-semibold text-emerald-800">{mobileUrl}</div>
            )}
          </div>
          {mobileUrl && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(mobileUrl);
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 2000);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Copy className="h-3.5 w-3.5" />
              {copiedUrl ? 'Copied!' : 'Copy Mobile URL'}
            </button>
          )}
        </div>
      )}

      {/* Workspace Data Management */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Reset Logged Data</h3>
          <p className="text-xs text-slate-500">
            Clear your logged meals, water, and weight entries to start fresh. Your Food Library &amp; Daily Goals stay intact.
          </p>
        </div>
        <button
          type="button"
          onClick={handleClearLogs}
          className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear All Logs
        </button>
      </div>
    </div>
  );
};
