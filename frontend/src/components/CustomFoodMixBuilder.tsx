import React, { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus, CheckCircle2, Plus, Search, Trash2, Utensils } from 'lucide-react';
import { api } from '../api';
import type { FoodItem, MealSlot, SourceTag } from '../types';

export interface MixLineItem {
  key: string;
  food_item_id: number | null;
  food_name: string;
  serving_unit: string;
  food_group: string;
  servings: number;
  base_calories: number;
  base_protein_g: number;
  base_carbs_g: number;
  base_fat_g: number;
  base_saturated_fat_g: number;
  base_fiber_g: number;
  base_sugar_g: number;
  base_sodium_mg: number;
}

interface Props {
  foods: FoodItem[];
  selectedDate: string;
  mealSlot: MealSlot;
  sourceTag: SourceTag;
  onAdded: (summary: {
    label: string;
    calories: number;
    protein_g: number;
    fat_g: number;
    carbs_g: number;
    fiber_g: number;
    sugar_g: number;
    sodium_mg: number;
  }) => void;
  onFoodCreated?: () => void;
}

const QUICK_MIX_FILTERS = [
  { label: 'All', match: () => true },
  { label: 'Rice & Breads', match: (f: FoodItem) => f.category === 'Grains & Breads' },
  { label: 'Curries & Dal', match: (f: FoodItem) => f.category === 'Protein & Dairy' || f.category === 'Mixed Meals' },
  { label: 'Curd & Dairy', match: (f: FoodItem) => /curd|yogurt|milk|paneer|buttermilk|chaas/i.test(f.name) },
  { label: 'Sweets & Snacks', match: (f: FoodItem) => f.category === 'Snacks & Sweets' || f.category === 'Fruits' },
  { label: 'Sabzi & Salad', match: (f: FoodItem) => f.category === 'Vegetables' },
];

export const CustomFoodMixBuilder: React.FC<Props> = ({
  foods,
  selectedDate,
  mealSlot,
  sourceTag,
  onAdded,
  onFoodCreated,
}) => {
  const [search, setSearch] = useState('');
  const [remoteFoods, setRemoteFoods] = useState<FoodItem[] | null>(null);
  const [filterIdx, setFilterIdx] = useState(0);
  const [mixItems, setMixItems] = useState<MixLineItem[]>([]);

  // Inline custom unlisted food form
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUnit, setCustomUnit] = useState('bowl');
  const [customGroup, setCustomGroup] = useState('Mixed Meals');
  const [customCalories, setCustomCalories] = useState(180);
  const [customProtein, setCustomProtein] = useState(5);
  const [customCarbs, setCustomCarbs] = useState(25);
  const [customFat, setCustomFat] = useState(6);
  const [customFiber, setCustomFiber] = useState(2);
  const [customSugar, setCustomSugar] = useState(4);

  // Save mix as template option
  const [saveAsCombo, setSaveAsCombo] = useState(false);
  const [comboName, setComboName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = search.trim();
    if (!q) {
      setRemoteFoods(null);
      return;
    }
    const timer = setTimeout(() => {
      api.listFoods({ q, limit: 40 }).then(setRemoteFoods).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const filteredFoods = useMemo(() => {
    const filterFn = QUICK_MIX_FILTERS[filterIdx]?.match || (() => true);
    if (remoteFoods !== null) {
      return remoteFoods.filter((f) => filterFn(f)).slice(0, 24);
    }
    const q = search.trim().toLowerCase();
    return foods
      .filter((f) => filterFn(f))
      .filter((f) => !q || f.name.toLowerCase().includes(q) || f.region.toLowerCase().includes(q))
      .slice(0, 18);
  }, [foods, remoteFoods, search, filterIdx]);

  const addFoodToMix = (food: FoodItem) => {
    setError(null);
    setMixItems((prev) => {
      const existing = prev.find((item) => item.food_item_id === food.id);
      if (existing) {
        return prev.map((item) =>
          item.food_item_id === food.id ? { ...item, servings: +(item.servings + 0.5).toFixed(2) } : item
        );
      }
      return [
        ...prev,
        {
          key: `food-${food.id}-${Date.now()}`,
          food_item_id: food.id,
          food_name: food.name,
          serving_unit: food.serving_unit,
          food_group: food.category,
          servings: 1,
          base_calories: food.calories,
          base_protein_g: food.protein_g,
          base_carbs_g: food.carbs_g,
          base_fat_g: food.fat_g,
          base_saturated_fat_g: food.saturated_fat_g,
          base_fiber_g: food.fiber_g,
          base_sugar_g: food.sugar_g,
          base_sodium_mg: food.sodium_mg,
        },
      ];
    });
  };

  const handleAddCustomItemToMix = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;
    setMixItems((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}`,
        food_item_id: null,
        food_name: customName.trim(),
        serving_unit: customUnit || 'serving',
        food_group: customGroup,
        servings: 1,
        base_calories: customCalories,
        base_protein_g: customProtein,
        base_carbs_g: customCarbs,
        base_fat_g: customFat,
        base_saturated_fat_g: +(customFat * 0.35).toFixed(1),
        base_fiber_g: customFiber,
        base_sugar_g: customSugar,
        base_sodium_mg: 150,
      },
    ]);
    setCustomName('');
    setShowCustomForm(false);
  };

  const updateServings = (key: string, val: number) => {
    setMixItems((prev) =>
      prev.map((it) => (it.key === key ? { ...it, servings: Math.max(0.25, val) } : it))
    );
  };

  const removeItem = (key: string) => {
    setMixItems((prev) => prev.filter((it) => it.key !== key));
  };

  const totals = useMemo(() => {
    return mixItems.reduce(
      (acc, it) => ({
        calories: +(acc.calories + it.base_calories * it.servings).toFixed(1),
        protein_g: +(acc.protein_g + it.base_protein_g * it.servings).toFixed(1),
        fat_g: +(acc.fat_g + it.base_fat_g * it.servings).toFixed(1),
        carbs_g: +(acc.carbs_g + it.base_carbs_g * it.servings).toFixed(1),
        fiber_g: +(acc.fiber_g + it.base_fiber_g * it.servings).toFixed(1),
        sugar_g: +(acc.sugar_g + it.base_sugar_g * it.servings).toFixed(1),
        sodium_mg: +(acc.sodium_mg + it.base_sodium_mg * it.servings).toFixed(0),
      }),
      { calories: 0, protein_g: 0, fat_g: 0, carbs_g: 0, fiber_g: 0, sugar_g: 0, sodium_mg: 0 }
    );
  }, [mixItems]);

  const handleLogEntireMix = async () => {
    if (mixItems.length === 0) return;
    if (saveAsCombo && !comboName.trim()) {
      setError('Enter a name to save this custom mix for reuse.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const resolvedIds: { food_item_id: number; servings: number }[] = [];
      let createdCustom = false;

      for (const item of mixItems) {
        let fid = item.food_item_id;
        if (!fid && saveAsCombo) {
          const newFood = await api.createFood({
            name: item.food_name,
            brand: null,
            category: item.food_group,
            region: 'Everyday',
            key_ingredients: 'Added via Custom Food Mix',
            food_outcome: null,
            serving_unit: item.serving_unit,
            serving_grams: 100,
            calories: item.base_calories,
            protein_g: item.base_protein_g,
            carbs_g: item.base_carbs_g,
            fat_g: item.base_fat_g,
            saturated_fat_g: item.base_saturated_fat_g,
            fiber_g: item.base_fiber_g,
            sugar_g: item.base_sugar_g,
            sodium_mg: item.base_sodium_mg,
            source: 'custom',
            is_favorite: true,
          });
          fid = newFood.id;
          createdCustom = true;
        }
        if (fid) {
          resolvedIds.push({ food_item_id: fid, servings: item.servings });
        }

        await api.createLog({
          log_date: selectedDate,
          meal_slot: mealSlot,
          food_name: item.food_name,
          food_item_id: fid,
          servings: item.servings,
          serving_unit: item.serving_unit,
          source_tag: sourceTag,
          food_group: item.food_group,
          calories: +(item.base_calories * item.servings).toFixed(1),
          protein_g: +(item.base_protein_g * item.servings).toFixed(1),
          carbs_g: +(item.base_carbs_g * item.servings).toFixed(1),
          fat_g: +(item.base_fat_g * item.servings).toFixed(1),
          saturated_fat_g: +(item.base_saturated_fat_g * item.servings).toFixed(1),
          fiber_g: +(item.base_fiber_g * item.servings).toFixed(1),
          sugar_g: +(item.base_sugar_g * item.servings).toFixed(1),
          sodium_mg: +(item.base_sodium_mg * item.servings).toFixed(0),
          notes: comboName.trim() ? `Custom Mix: ${comboName.trim()}` : 'Custom Food Mix',
        });
      }

      if (saveAsCombo && comboName.trim() && resolvedIds.length > 0) {
        await api.createSavedMeal({
          name: comboName.trim(),
          default_meal_slot: mealSlot,
          default_source_tag: sourceTag,
          notes: 'Saved from Custom Food Mix Builder',
          items: resolvedIds,
        });
      }

      if (createdCustom && onFoodCreated) onFoodCreated();

      const label = mixItems.map((m) => `${m.servings} ${m.serving_unit} ${m.food_name}`).join(' + ');
      onAdded({ label, ...totals });
      setMixItems([]);
      setSaveAsCombo(false);
      setComboName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log food mix');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
      {/* Left: Pick Foods to Add to Your Mix */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 lg:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-700">
            Step A: Pick items in your plate (Rice, Curry, Curd, Sweets, etc.)
          </div>
          <button
            type="button"
            onClick={() => setShowCustomForm((v) => !v)}
            className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Unlisted Custom Food
          </button>
        </div>

        {showCustomForm && (
          <form
            onSubmit={handleAddCustomItemToMix}
            className="space-y-2 rounded-xl border border-emerald-200 bg-white p-3"
          >
            <div className="text-xs font-semibold text-slate-800">
              Custom Food Item (e.g., Homemade Halwa, Special Curry, Sweet)
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input
                type="text"
                required
                placeholder="Food name *"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                className="col-span-2 rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
              />
              <input
                type="text"
                placeholder="Unit (bowl/piece)"
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
              />
              <select
                value={customGroup}
                onChange={(e) => setCustomGroup(e.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
              >
                {['Mixed Meals', 'Grains & Breads', 'Protein & Dairy', 'Snacks & Sweets', 'Vegetables', 'Fruits'].map(
                  (g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  )
                )}
              </select>
              <div>
                <label className="text-[10px] text-slate-500">Calories</label>
                <input
                  type="number"
                  min="0"
                  value={customCalories}
                  onChange={(e) => setCustomCalories(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500">Protein (g)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={customProtein}
                  onChange={(e) => setCustomProtein(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500">Carbs (g)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={customCarbs}
                  onChange={(e) => setCustomCarbs(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500">Fat (g)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={customFat}
                  onChange={(e) => setCustomFat(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500">Fiber (g)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={customFiber}
                  onChange={(e) => setCustomFiber(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500">Sugar (g)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={customSugar}
                  onChange={(e) => setCustomSugar(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                />
              </div>
              <div className="col-span-2 flex items-end justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustomForm(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1 text-xs text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                >
                  Add to Mix
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="relative">
          <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search rice, dal, curry, curd, rasgulla, paneer, roti..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_MIX_FILTERS.map((flt, idx) => (
            <button
              key={flt.label}
              type="button"
              onClick={() => setFilterIdx(idx)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                filterIdx === idx
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {flt.label}
            </button>
          ))}
        </div>

        <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
          {filteredFoods.map((food) => (
            <button
              key={food.id}
              type="button"
              onClick={() => addFoodToMix(food)}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40"
            >
              <div className="min-w-0 pr-2">
                <div className="truncate text-xs font-semibold text-slate-900">{food.name}</div>
                <div className="text-[11px] text-slate-500">
                  1 {food.serving_unit} • {food.calories} kcal • P {food.protein_g}g
                </div>
              </div>
              <span className="shrink-0 rounded-lg bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-800">
                + Add
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Your Custom Food Mix Plate */}
      <div className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-white p-4 lg:col-span-2">
        <div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Utensils className="h-4 w-4 text-emerald-600" />
              Your Plate / Mix ({mixItems.length})
            </div>
            {mixItems.length > 0 && (
              <button
                type="button"
                onClick={() => setMixItems([])}
                className="text-xs text-slate-400 hover:text-rose-600"
              >
                Clear all
              </button>
            )}
          </div>

          {error && (
            <div className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">{error}</div>
          )}

          {mixItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Click <strong>+ Add</strong> on foods on the left (e.g., Rice + Curry + Curd + Sweet) to build your custom food mix!
            </div>
          ) : (
            <div className="mt-2 max-h-56 space-y-2 overflow-y-auto pr-1">
              {mixItems.map((it) => (
                <div
                  key={it.key}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-900">{it.food_name}</div>
                    <div className="text-[11px] text-slate-500">
                      {Math.round(it.base_calories * it.servings)} kcal • P{' '}
                      {(it.base_protein_g * it.servings).toFixed(1)}g • F{' '}
                      {(it.base_fat_g * it.servings).toFixed(1)}g
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.25"
                      min="0.25"
                      value={it.servings}
                      onChange={(e) => updateServings(it.key, Number(e.target.value) || 0.25)}
                      className="w-14 rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-center text-xs font-semibold"
                    />
                    <span className="text-[10px] text-slate-500">{it.serving_unit}</span>
                    <button
                      type="button"
                      onClick={() => removeItem(it.key)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {mixItems.length > 0 && (
          <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
            <div className="rounded-xl bg-sky-50/80 p-2.5">
              <div className="text-[11px] font-semibold text-sky-900">Combined Mix Gains:</div>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5 text-center text-[11px]">
                <div className="rounded-lg bg-white p-1.5">
                  <div className="font-bold text-slate-900">+{totals.calories}</div>
                  <div className="text-[10px] text-slate-500">kcal</div>
                </div>
                <div className="rounded-lg bg-white p-1.5">
                  <div className="font-bold text-emerald-700">+{totals.protein_g}g</div>
                  <div className="text-[10px] text-slate-500">Protein</div>
                </div>
                <div className="rounded-lg bg-white p-1.5">
                  <div className="font-bold text-amber-700">+{totals.fat_g}g</div>
                  <div className="text-[10px] text-slate-500">Fat</div>
                </div>
                <div className="rounded-lg bg-white p-1.5">
                  <div className="font-bold text-teal-700">+{totals.fiber_g}g</div>
                  <div className="text-[10px] text-slate-500">Fiber</div>
                </div>
              </div>
              <div className="mt-1.5 flex justify-between px-1 text-[10px] text-slate-600">
                <span>Carbs: +{totals.carbs_g}g</span>
                <span>Sugar: +{totals.sugar_g}g</span>
                <span>Sodium: +{totals.sodium_mg}mg</span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={saveAsCombo}
                  onChange={(e) => setSaveAsCombo(e.target.checked)}
                />
                <BookmarkPlus className="h-3.5 w-3.5 text-emerald-600" />
                Save this mix as a reusable meal combo
              </label>
              {saveAsCombo && (
                <input
                  type="text"
                  placeholder="Name this mix (e.g., Rice + Curry + Curd Lunch)"
                  value={comboName}
                  onChange={(e) => setComboName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
              )}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleLogEntireMix}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? 'Logging Mix...' : `Log All ${mixItems.length} Items to Today’s Gains`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
