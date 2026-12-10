import React, { useEffect, useState } from 'react';
import { Check, Copy, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { api, isNativeOfflineMode } from '../api';
import type { DailyTarget } from '../types';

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

  const nativeMode = isNativeOfflineMode();

  useEffect(() => {
    api.getTargets().then(setTarget);
    if (!nativeMode) {
      fetch('/api/network-info')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.mobile_url) setMobileUrl(d.mobile_url);
        })
        .catch(() => {});
    }
  }, [nativeMode]);

  if (!target) {
    return <div className="py-12 text-center text-sm text-slate-400">Loading targets...</div>;
  }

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Daily Targets &amp; Nutrition Budgets</h1>
        <p className="text-sm text-slate-500">
          Set calorie and nutrient caps/goals just like Zoho Expense policy budgets.
        </p>
      </div>

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          <Check className="h-4 w-4" />
          {savedMsg}
        </div>
      )}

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
            <h2 className="font-semibold text-slate-900">Custom Daily Limits &amp; Goals</h2>
          </div>
          <span className="text-xs text-slate-500">Current preset: {target.preset_name}</span>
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

      {/* Mobile & PWA Access (hidden inside standalone native app) */}
      {!nativeMode && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
          <div className="space-y-1">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Smartphone className="h-4 w-4 text-emerald-600" />
              Use on Mobile (Android &amp; iOS PWA)
            </h3>
            <p className="text-xs text-slate-600">
              Open this URL in your phone&apos;s browser on the same Wi-Fi, then tap{' '}
              <strong>Add to Home Screen</strong> / <strong>Install App</strong> to use NutriLedger as a mobile app.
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
