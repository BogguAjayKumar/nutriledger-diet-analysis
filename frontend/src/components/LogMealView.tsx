import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Layers,
  Search,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../api';
import { CustomFoodMixBuilder } from './CustomFoodMixBuilder';
import { DateInput } from './DateInput';
import { PhotoIdentifyPanel } from './PhotoIdentifyPanel';
import { formatDateDMY } from '../utils/dateFormat';
import type {
  FoodItem,
  MealSlot,
  ParsedMealCandidate,
  SavedMeal,
  SourceTag,
} from '../types';

interface Props {
  selectedDate: string;
  onDateChange: (d: string) => void;
  initialSubTab?: LogSubTab;
  onLogged: () => void;
}

export type LogSubTab = 'photo' | 'smart' | 'mix' | 'library' | 'combos';

const MEAL_SLOTS: MealSlot[] = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const SOURCE_TAGS: SourceTag[] = ['Homemade', 'Eating Out', 'Packaged'];
const APPROX_TIMINGS: { label: string; slot: MealSlot }[] = [
  { label: 'Early Morning (~7 AM)', slot: 'Breakfast' },
  { label: 'Breakfast (~8–10 AM)', slot: 'Breakfast' },
  { label: 'Mid-Morning (~11 AM)', slot: 'Snacks' },
  { label: 'Lunch (~12–2 PM)', slot: 'Lunch' },
  { label: 'Evening (~4–6 PM)', slot: 'Snacks' },
  { label: 'Dinner (~7–10 PM)', slot: 'Dinner' },
  { label: 'Late Night (~10 PM+)', slot: 'Snacks' },
];

export const LogMealView: React.FC<Props> = ({
  selectedDate,
  onDateChange,
  initialSubTab = 'photo',
  onLogged,
}) => {
  const [subTab, setSubTab] = useState<LogSubTab>(initialSubTab);
  const [mealSlot, setMealSlot] = useState<MealSlot>('Lunch');
  const [sourceTag, setSourceTag] = useState<SourceTag>('Homemade');
  const [approxTiming, setApproxTiming] = useState('Lunch (~12–2 PM)');
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);

  // Type Your Meal state
  const [smartText, setSmartText] = useState('');
  const [parsedItems, setParsedItems] = useState<ParsedMealCandidate[]>([]);
  const [parsing, setParsing] = useState(false);

  // Pick Food state
  const [foodSearch, setFoodSearch] = useState('');
  const [remoteFoods, setRemoteFoods] = useState<FoodItem[] | null>(null);
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [servings, setServings] = useState(1);

  const [comboMultiplier, setComboMultiplier] = useState(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    api.listFoods().then(setFoods).catch(() => {});
    api.listSavedMeals().then(setSavedMeals).catch(() => {});
  }, []);

  useEffect(() => {
    const q = foodSearch.trim();
    if (!q) {
      setRemoteFoods(null);
      return;
    }
    const timer = setTimeout(() => {
      api.listFoods({ q, limit: 40 }).then(setRemoteFoods).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [foodSearch]);

  const filteredFoods = useMemo(() => {
    if (remoteFoods !== null) return remoteFoods.slice(0, 24);
    const q = foodSearch.trim().toLowerCase();
    if (!q) return foods.slice(0, 18);
    return foods
      .filter((f) => f.name.toLowerCase().includes(q) || f.category.toLowerCase().includes(q))
      .slice(0, 24);
  }, [foods, remoteFoods, foodSearch]);

  useEffect(() => {
    if (subTab !== 'smart') return;
    if (!smartText.trim()) {
      setParsedItems([]);
      return;
    }
    const timer = setTimeout(() => {
      setParsing(true);
      api
        .parseMealText(smartText, mealSlot, sourceTag)
        .then(setParsedItems)
        .catch(() => {})
        .finally(() => setParsing(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [subTab, smartText, mealSlot, sourceTag]);

  const notifySuccess = (msg: string) => {
    setBannerMsg(msg);
    onLogged();
  };

  const handleLogParsed = async () => {
    if (parsedItems.length === 0) return;
    setSaving(true);
    try {
      for (const item of parsedItems) {
        await api.createLog({
          log_date: selectedDate,
          meal_slot: mealSlot,
          food_name: item.food_name,
          food_item_id: item.matched_food_id,
          servings: item.servings,
          serving_unit: item.serving_unit,
          source_tag: sourceTag,
          food_group: item.food_group,
          calories: item.calories,
          protein_g: item.protein_g,
          carbs_g: item.carbs_g,
          fat_g: item.fat_g,
          saturated_fat_g: item.saturated_fat_g,
          fiber_g: item.fiber_g,
          sugar_g: item.sugar_g,
          sodium_mg: item.sodium_mg,
          notes: `Approx timing: ${approxTiming}`,
        });
      }
      const totalCal = parsedItems.reduce((s, x) => s + x.calories, 0).toFixed(0);
      setSmartText('');
      setParsedItems([]);
      notifySuccess(`Added ${parsedItems.length} item(s) (+${totalCal} kcal) to ${formatDateDMY(selectedDate)}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleLogPickedFood = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFood) return;
    setSaving(true);
    try {
      await api.createLog({
        log_date: selectedDate,
        meal_slot: mealSlot,
        food_name: selectedFood.name,
        food_item_id: selectedFood.id,
        servings,
        serving_unit: selectedFood.serving_unit,
        source_tag: sourceTag,
        food_group: selectedFood.category,
      });
      notifySuccess(
        `Added ${servings} ${selectedFood.serving_unit} of ${selectedFood.name} (+${(selectedFood.calories * servings).toFixed(0)} kcal).`
      );
      setSelectedFood(null);
      setServings(1);
    } finally {
      setSaving(false);
    }
  };

  const handleLogCombo = async (sm: SavedMeal) => {
    setSaving(true);
    try {
      await api.logSavedMeal(sm.id, {
        log_date: selectedDate,
        meal_slot: mealSlot,
        source_tag: sourceTag,
        multiplier: comboMultiplier,
      });
      notifySuccess(
        `Logged combo "${sm.name}" (+${(sm.totals.calories * comboMultiplier).toFixed(0)} kcal).`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Shared Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <DateInput
            ariaLabel="Meal log date"
            value={selectedDate}
            onChange={onDateChange}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700"
          />
          <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-medium">
            {MEAL_SLOTS.map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => setMealSlot(slot)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  mealSlot === slot ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {slot}
              </button>
            ))}
          </div>
          <select
            value={sourceTag}
            onChange={(e) => setSourceTag(e.target.value as SourceTag)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            {SOURCE_TAGS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* Sub-page Switcher */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'photo' as LogSubTab, label: 'Photo Identify', icon: Camera },
            { id: 'smart' as LogSubTab, label: 'Type Meal', icon: Sparkles },
            { id: 'mix' as LogSubTab, label: 'Custom Mix', icon: UtensilsCrossed },
            { id: 'library' as LogSubTab, label: 'Pick Food', icon: Search },
            { id: 'combos' as LogSubTab, label: 'Saved Combos', icon: Layers },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {bannerMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{bannerMsg}</span>
        </div>
      )}

      {/* Workspace Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        {subTab === 'photo' && (
          <PhotoIdentifyPanel
            selectedDate={selectedDate}
            mealSlot={mealSlot}
            sourceTag={sourceTag}
            onLogged={(msg) => notifySuccess(msg || 'Meal logged from photo!')}
          />
        )}

        {subTab === 'smart' && (
          <div className="space-y-4">
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Clock className="h-3.5 w-3.5 text-emerald-600" />
                  Approximate meal timing
                </label>
                <input
                  type="text"
                  value={approxTiming}
                  onChange={(e) => setApproxTiming(e.target.value)}
                  className="w-52 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {APPROX_TIMINGS.map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => {
                      setApproxTiming(t.label);
                      setMealSlot(t.slot);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      approxTiming === t.label
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Describe your meal in a sentence
              </label>
              <textarea
                rows={3}
                value={smartText}
                onChange={(e) => setSmartText(e.target.value)}
                placeholder="e.g., I had 2 roti with butter chicken, 1 bowl curd and 1 rasgulla"
                className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-emerald-600 focus:outline-none"
              />
              <div className="mt-1 text-xs text-slate-500">
                {parsing ? 'Detecting items...' : 'Nutrition breakdown appears automatically below as you type.'}
              </div>
            </div>

            {parsedItems.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                  <span>Detected {parsedItems.length} item(s)</span>
                  <span>
                    +{parsedItems.reduce((s, x) => s + x.calories, 0).toFixed(0)} kcal • +
                    {parsedItems.reduce((s, x) => s + x.protein_g, 0).toFixed(1)}g P • +
                    {parsedItems.reduce((s, x) => s + x.carbs_g, 0).toFixed(1)}g C • +
                    {parsedItems.reduce((s, x) => s + x.fat_g, 0).toFixed(1)}g F
                  </span>
                </div>
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                  {parsedItems.map((item, idx) => (
                    <div key={idx} className="flex flex-wrap items-center justify-between gap-3 p-3">
                      <div>
                        <div className="text-sm font-medium text-slate-900">{item.food_name}</div>
                        <div className="text-xs text-slate-500">
                          {item.food_group} • {item.confidence}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1 text-xs">
                          <input
                            type="number"
                            step="0.25"
                            min="0.25"
                            value={item.servings}
                            onChange={(e) => {
                              const newServ = Math.max(0.25, Number(e.target.value) || 0.25);
                              const ratio = newServ / Math.max(item.servings, 0.01);
                              setParsedItems((prev) =>
                                prev.map((row, rIdx) =>
                                  rIdx === idx
                                    ? {
                                        ...row,
                                        servings: newServ,
                                        calories: +(row.calories * ratio).toFixed(1),
                                        protein_g: +(row.protein_g * ratio).toFixed(1),
                                        carbs_g: +(row.carbs_g * ratio).toFixed(1),
                                        fat_g: +(row.fat_g * ratio).toFixed(1),
                                        saturated_fat_g: +(row.saturated_fat_g * ratio).toFixed(1),
                                        fiber_g: +(row.fiber_g * ratio).toFixed(1),
                                        sugar_g: +(row.sugar_g * ratio).toFixed(1),
                                        sodium_mg: +(row.sodium_mg * ratio).toFixed(0),
                                      }
                                    : row
                                )
                              );
                            }}
                            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center font-semibold"
                          />
                          <span className="text-slate-500">{item.serving_unit}</span>
                        </div>
                        <div className="text-right text-xs tabular-nums">
                          <div className="font-semibold text-slate-900">{item.calories} kcal</div>
                          <div className="text-slate-500">
                            P {item.protein_g}g • C {item.carbs_g}g • F {item.fat_g}g
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setParsedItems((prev) => prev.filter((_, rIdx) => rIdx !== idx))}
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleLogParsed}
                    className="rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {saving ? 'Adding...' : `Add All ${parsedItems.length} Items to Today`}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {subTab === 'mix' && (
          <CustomFoodMixBuilder
            foods={foods}
            selectedDate={selectedDate}
            mealSlot={mealSlot}
            sourceTag={sourceTag}
            onAdded={(summary) =>
              notifySuccess(`Added ${summary.label} (+${summary.calories} kcal).`)
            }
            onFoodCreated={() => api.listFoods().then(setFoods).catch(() => {})}
          />
        )}

        {subTab === 'library' && (
          <form onSubmit={handleLogPickedFood} className="space-y-4">
            <div className="relative">
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search any dish (roti, idli, paneer, chicken, oats)..."
                value={foodSearch}
                onChange={(e) => setFoodSearch(e.target.value)}
                className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {filteredFoods.map((food) => {
                const isSel = selectedFood?.id === food.id;
                return (
                  <button
                    type="button"
                    key={food.id}
                    onClick={() => setSelectedFood(food)}
                    className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                      isSel
                        ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate text-sm font-medium text-slate-900">{food.name}</div>
                      <div className="text-[11px] text-slate-500">
                        1 {food.serving_unit} ({food.serving_grams}g) • {food.region}
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-xs">
                      <div className="font-bold text-slate-800">{food.calories} kcal</div>
                      <div className="text-[10px] text-slate-500">P {food.protein_g}g</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedFood && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{selectedFood.name}</div>
                  <div className="text-xs text-slate-600">
                    +{(selectedFood.calories * servings).toFixed(0)} kcal • P{' '}
                    {(selectedFood.protein_g * servings).toFixed(1)}g • C{' '}
                    {(selectedFood.carbs_g * servings).toFixed(1)}g • F{' '}
                    {(selectedFood.fat_g * servings).toFixed(1)}g
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    value={servings}
                    onChange={(e) => setServings(Math.max(0.25, Number(e.target.value) || 1))}
                    className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold"
                  />
                  <span className="text-xs text-slate-600">{selectedFood.serving_unit}</span>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    {saving ? 'Adding...' : 'Log Food'}
                  </button>
                </div>
              </div>
            )}
          </form>
        )}

        {subTab === 'combos' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">
                1-click log your saved meal combinations.
              </p>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Portion ×</span>
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  value={comboMultiplier}
                  onChange={(e) => setComboMultiplier(Math.max(0.25, Number(e.target.value) || 1))}
                  className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {savedMeals.map((sm) => (
                <div
                  key={sm.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 p-4"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold text-slate-900">{sm.name}</h4>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                        {sm.default_meal_slot}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-0.5 text-xs text-slate-500">
                      {sm.items.map((it) => (
                        <li key={it.id}>
                          • {it.servings * comboMultiplier} × {it.food_item.name}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                    <div className="text-xs text-slate-600">
                      <span className="font-semibold text-slate-900">
                        {(sm.totals.calories * comboMultiplier).toFixed(0)} kcal
                      </span>{' '}
                      • P {(sm.totals.protein_g * comboMultiplier).toFixed(0)}g
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleLogCombo(sm)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Log Combo
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
