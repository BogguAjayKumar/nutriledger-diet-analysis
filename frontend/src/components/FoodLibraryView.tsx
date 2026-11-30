import React, { useCallback, useEffect, useState } from 'react';
import { Globe, Layers, MapPin, Plus, Search, Sparkles, Star, Trash2 } from 'lucide-react';
import { api, todayISO } from '../api';
import type {
  FoodDatasetStats,
  FoodItem,
  MealSlot,
  OpenFoodFactsItem,
  ParsedMealCandidate,
  SavedMeal,
  SourceTag,
} from '../types';

interface Props {
  onLogged: () => void;
}

const CATEGORIES = [
  'All',
  'Protein & Dairy',
  'Grains & Breads',
  'Vegetables',
  'Fruits',
  'Oils & Fats',
  'Beverages',
  'Snacks & Sweets',
  'Mixed Meals',
];

const REGIONS = [
  'All',
  'North India',
  'South India',
  'West India',
  'East India',
  'Northeast India',
  'Central India',
  'India',
  'Global',
  'Everyday',
];

const SOURCE_FILTERS = [
  { id: 'All', label: 'All Datasets' },
  { id: 'seed', label: 'Curated & Regional' },
  { id: 'indian_1014', label: 'Indian Dishes (1,014)' },
  { id: 'packaged_india', label: 'Packaged India (852)' },
  { id: 'ifct2017', label: 'IFCT 2017 Raw (528)' },
  { id: 'custom', label: 'My Custom' },
];

export const FoodLibraryView: React.FC<Props> = ({ onLogged }) => {
  const [subTab, setSubTab] = useState<'catalog' | 'combos' | 'online'>('catalog');
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [stats, setStats] = useState<FoodDatasetStats | null>(null);
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [region, setRegion] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('All');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [quickMealSlot, setQuickMealSlot] = useState<MealSlot>('Lunch');
  const [logNotice, setLogNotice] = useState<string | null>(null);

  // Add custom food form
  const [showAddFood, setShowAddFood] = useState(false);
  const [estimatingFood, setEstimatingFood] = useState(false);
  const [estimateBreakdown, setEstimateBreakdown] = useState<ParsedMealCandidate[]>([]);
  const [newFood, setNewFood] = useState({
    name: '',
    brand: '',
    category: 'Mixed Meals',
    region: 'Everyday',
    key_ingredients: '',
    food_outcome: '',
    serving_unit: 'serving',
    serving_grams: 100,
    calories: 0,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
    saturated_fat_g: 0,
    fiber_g: 0,
    sugar_g: 0,
    sodium_mg: 0,
  });

  const runEstimate = useCallback(async (nameVal: string, ingredientsVal: string) => {
    if (!ingredientsVal.trim() && !nameVal.trim()) {
      setEstimateBreakdown([]);
      return;
    }
    setEstimatingFood(true);
    try {
      const est = await api.estimateFood({
        name: nameVal,
        ingredients_text: ingredientsVal,
      });
      setEstimateBreakdown(est.breakdown);
      setNewFood((prev) => ({
        ...prev,
        serving_grams: est.serving_grams,
        calories: est.calories,
        protein_g: est.protein_g,
        carbs_g: est.carbs_g,
        fat_g: est.fat_g,
        saturated_fat_g: est.saturated_fat_g,
        fiber_g: est.fiber_g,
        sugar_g: est.sugar_g,
        sodium_mg: est.sodium_mg,
        food_outcome: est.food_outcome,
      }));
    } finally {
      setEstimatingFood(false);
    }
  }, []);

  useEffect(() => {
    if (!showAddFood) return;
    if (!newFood.key_ingredients.trim()) {
      setEstimateBreakdown([]);
      return;
    }
    const timer = setTimeout(() => {
      runEstimate(newFood.name, newFood.key_ingredients);
    }, 320);
    return () => clearTimeout(timer);
  }, [showAddFood, newFood.key_ingredients, newFood.name, runEstimate]);

  // Open Food Facts search
  const [offQuery, setOffQuery] = useState('');
  const [offResults, setOffResults] = useState<OpenFoodFactsItem[]>([]);
  const [offLoading, setOffLoading] = useState(false);
  const [offNotice, setOffNotice] = useState<string | null>(null);

  // Create saved meal combo
  const [showAddCombo, setShowAddCombo] = useState(false);
  const [comboName, setComboName] = useState('');
  const [comboSlot, setComboSlot] = useState<MealSlot>('Breakfast');
  const [comboSource, setComboSource] = useState<SourceTag>('Homemade');
  const [comboItems, setComboItems] = useState<{ food_item_id: number; servings: number }[]>([]);

  const loadData = useCallback(async () => {
    const [fList, sList, st] = await Promise.all([
      api.listFoods({
        q: search || undefined,
        category,
        region,
        source: sourceFilter,
        favorites_only: favoritesOnly,
        limit: 150,
      }),
      api.listSavedMeals(),
      api.getFoodStats(),
    ]);
    setFoods(fList);
    setSavedMeals(sList);
    setStats(st);
  }, [search, category, region, sourceFilter, favoritesOnly]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleFavorite = async (food: FoodItem) => {
    await api.updateFood(food.id, { is_favorite: !food.is_favorite });
    loadData();
  };

  const handleQuickLogFood = async (food: FoodItem) => {
    await api.createLog({
      log_date: todayISO(),
      meal_slot: quickMealSlot,
      food_name: food.name,
      food_item_id: food.id,
      servings: 1,
      serving_unit: food.serving_unit,
      source_tag: 'Homemade',
      food_group: food.category,
    });
    setLogNotice(`Logged 1 ${food.serving_unit} of ${food.name} (${food.calories} kcal) for ${quickMealSlot}!`);
    onLogged();
  };

  const handleCreateCustomFood = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFood.name.trim()) return;
    await api.createFood({
      ...newFood,
      brand: newFood.brand || null,
      key_ingredients: newFood.key_ingredients || null,
      food_outcome: newFood.food_outcome || null,
      source: 'custom',
      is_favorite: true,
    });
    setShowAddFood(false);
    setNewFood({
      name: '',
      brand: '',
      category: 'Mixed Meals',
      region: 'Everyday',
      key_ingredients: '',
      food_outcome: '',
      serving_unit: 'serving',
      serving_grams: 100,
      calories: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
      saturated_fat_g: 0,
      fiber_g: 0,
      sugar_g: 0,
      sodium_mg: 0,
    });
    loadData();
  };

  const handleSearchOff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (offQuery.trim().length < 2) return;
    setOffLoading(true);
    setOffNotice(null);
    try {
      const res = await api.searchOpenFoodFacts(offQuery.trim());
      setOffResults(res);
      if (res.length === 0) {
        setOffNotice('No packaged items found (or Open Food Facts is unreachable offline).');
      }
    } finally {
      setOffLoading(false);
    }
  };

  const handleImportOff = async (item: OpenFoodFactsItem) => {
    await api.createFood({
      ...item,
      region: 'Everyday',
      key_ingredients: item.brand ? `Packaged (${item.brand})` : 'Packaged food item',
      food_outcome: 'Imported packaged nutrition label (per 100g)',
      is_favorite: true,
    });
    setOffNotice(`Imported "${item.name}" into your Food Library!`);
    loadData();
  };

  const handleCreateCombo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comboName.trim() || comboItems.length === 0) return;
    await api.createSavedMeal({
      name: comboName.trim(),
      default_meal_slot: comboSlot,
      default_source_tag: comboSource,
      items: comboItems,
    });
    setShowAddCombo(false);
    setComboName('');
    setComboItems([]);
    loadData();
  };

  const handleLogComboToday = async (mealId: number) => {
    await api.logSavedMeal(mealId, { log_date: todayISO() });
    setLogNotice('Saved meal combo added to today’s log!');
    onLogged();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Foods, Regional Dishes &amp; Outcomes</h1>
          <p className="text-sm text-slate-500">
            Browse Indian regional cuisines &amp; everyday foods, see what each dish gives you, and add with 1 click
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSubTab('catalog')}
            className={`rounded-xl px-3.5 py-2 text-sm font-medium ${
              subTab === 'catalog'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            All Foods ({stats ? stats.total_foods.toLocaleString() : foods.length})
          </button>
          <button
            onClick={() => setSubTab('combos')}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium ${
              subTab === 'combos'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            <Layers className="h-4 w-4" />
            Saved Combos ({savedMeals.length})
          </button>
          <button
            onClick={() => setSubTab('online')}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium ${
              subTab === 'online'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            <Globe className="h-4 w-4" />
            Global DB ({stats && stats.openfoodfacts_local_total > 0 ? `${(stats.openfoodfacts_local_total / 1000000).toFixed(1)}M` : 'OpenFoodFacts'})
          </button>
        </div>
      </div>

      {logNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {logNotice}
        </div>
      )}

      {subTab === 'catalog' && (
        <>
          {/* Dataset Source Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Dataset:</span>
            {SOURCE_FILTERS.map((sf) => (
              <button
                key={sf.id}
                onClick={() => setSourceFilter(sf.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  sourceFilter === sf.id
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {sf.label}
              </button>
            ))}
          </div>

          {/* Region Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-xs font-semibold text-slate-500">
              <MapPin className="h-3.5 w-3.5" /> Region:
            </span>
            {REGIONS.map((r) => (
              <button
                key={r}
                onClick={() => setRegion(r)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  region === r
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search dish or ingredient..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-sm"
                />
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <label className="flex cursor-pointer items-center gap-1.5 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={favoritesOnly}
                  onChange={(e) => setFavoritesOnly(e.target.checked)}
                />
                Favorites
              </label>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Log 1-click as:</span>
              <select
                value={quickMealSlot}
                onChange={(e) => setQuickMealSlot(e.target.value as MealSlot)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium"
              >
                {['Breakfast', 'Lunch', 'Dinner', 'Snacks'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setShowAddFood((v) => !v)}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
                New Food
              </button>
            </div>
          </div>

          {showAddFood && (
            <form
              onSubmit={handleCreateCustomFood}
              className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900">Create Custom Food Item</h3>
                  <p className="text-xs text-slate-500">
                    List your ingredients (e.g. <strong>Milk (410ml), banana(2), peanut butter (1tsp), channa (handful), groundnuts(handful), jaggery</strong>) and nutrition + food outcome auto-calculate!
                  </p>
                </div>
                <button
                  type="button"
                  disabled={estimatingFood || (!newFood.key_ingredients.trim() && !newFood.name.trim())}
                  onClick={() => runEstimate(newFood.name, newFood.key_ingredients)}
                  className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {estimatingFood ? 'Calculating...' : 'Auto-Calculate Nutrition & Outcome'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  placeholder="Food name *"
                  value={newFood.name}
                  onChange={(e) => setNewFood({ ...newFood, name: e.target.value })}
                  className="col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
                <select
                  value={newFood.region}
                  onChange={(e) => setNewFood({ ...newFood, region: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                >
                  {REGIONS.filter((r) => r !== 'All').map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <select
                  value={newFood.category}
                  onChange={(e) => setNewFood({ ...newFood, category: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Ingredients (e.g. Milk (410ml), banana(2), peanut butter (1tsp), channa (handful))"
                  value={newFood.key_ingredients}
                  onChange={(e) => setNewFood({ ...newFood, key_ingredients: e.target.value })}
                  className="col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  placeholder="Auto-calculated food outcome (editable)"
                  value={newFood.food_outcome}
                  onChange={(e) => setNewFood({ ...newFood, food_outcome: e.target.value })}
                  className="col-span-2 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-sm text-emerald-900"
                />
                {estimateBreakdown.length > 0 && (
                  <div className="col-span-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-200 bg-white p-2.5 sm:col-span-4">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Detected Ingredients:
                    </span>
                    {estimateBreakdown.map((b, i) => (
                      <span
                        key={i}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          b.confidence === 'estimated'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        {b.servings} {b.serving_unit} {b.food_name} ({b.calories} kcal)
                      </span>
                    ))}
                  </div>
                )}
                <input
                  type="text"
                  placeholder="Unit (e.g. bowl)"
                  value={newFood.serving_unit}
                  onChange={(e) => setNewFood({ ...newFood, serving_unit: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
                {[
                  ['serving_grams', 'Serving (g)'],
                  ['calories', 'Calories'],
                  ['protein_g', 'Protein (g)'],
                  ['carbs_g', 'Carbs (g)'],
                  ['fat_g', 'Fat (g)'],
                  ['saturated_fat_g', 'Sat. Fat (g)'],
                  ['fiber_g', 'Fiber (g)'],
                  ['sugar_g', 'Sugar (g)'],
                  ['sodium_mg', 'Sodium (mg)'],
                ].map(([field, label]) => (
                  <div key={field}>
                    <label className="mb-0.5 block text-[11px] font-medium text-slate-600">{label}</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={newFood[field as keyof typeof newFood] as number}
                      onChange={(e) =>
                        setNewFood({ ...newFood, [field]: Number(e.target.value) || 0 })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-sm"
                    />
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddFood(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white"
                >
                  Save to Library
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {foods.map((food) => (
              <div
                key={food.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{food.name}</span>
                        {food.region !== 'Everyday' && (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                            {food.region}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {food.category} • 1 {food.serving_unit} ({food.serving_grams}g)
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleToggleFavorite(food)}
                        className={`rounded-lg p-1 ${
                          food.is_favorite ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'
                        }`}
                      >
                        <Star className="h-4 w-4 fill-current" />
                      </button>
                      {food.source !== 'seed' && (
                        <button
                          onClick={() => api.deleteFood(food.id).then(loadData)}
                          className="rounded-lg p-1 text-slate-300 hover:text-rose-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {food.key_ingredients && (
                    <p className="mt-2 text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">Ingredients:</span> {food.key_ingredients}
                    </p>
                  )}
                  {food.food_outcome && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900">
                      <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                      <span>{food.food_outcome}</span>
                    </div>
                  )}
                </div>

                <div className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs tabular-nums">
                    <div>
                      <div className="font-bold text-slate-900">{food.calories}</div>
                      <div className="text-[10px] text-slate-500">kcal</div>
                    </div>
                    <div>
                      <div className="font-semibold text-emerald-700">{food.protein_g}g</div>
                      <div className="text-[10px] text-slate-500">Protein</div>
                    </div>
                    <div>
                      <div className="font-semibold text-blue-700">{food.carbs_g}g</div>
                      <div className="text-[10px] text-slate-500">Carbs</div>
                    </div>
                    <div>
                      <div className="font-semibold text-amber-700">{food.fat_g}g</div>
                      <div className="text-[10px] text-slate-500">Fat</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleQuickLogFood(food)}
                    className="w-full rounded-xl border border-emerald-200 bg-emerald-50/60 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-600 hover:text-white"
                  >
                    + Add 1 {food.serving_unit} to {quickMealSlot}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {subTab === 'combos' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setShowAddCombo((v) => !v)}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              New Saved Meal Combo
            </button>
          </div>

          {showAddCombo && (
            <form
              onSubmit={handleCreateCombo}
              className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5"
            >
              <h3 className="font-semibold text-slate-900">Build Saved Meal Template</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  placeholder="Combo Name (e.g. Post-Workout Shake)"
                  value={comboName}
                  onChange={(e) => setComboName(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                />
                <select
                  value={comboSlot}
                  onChange={(e) => setComboSlot(e.target.value as MealSlot)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                >
                  {['Breakfast', 'Lunch', 'Dinner', 'Snacks'].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={comboSource}
                  onChange={(e) => setComboSource(e.target.value as SourceTag)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                >
                  {['Homemade', 'Eating Out', 'Packaged'].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                {comboItems.map((it, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={it.food_item_id}
                      onChange={(e) => {
                        const copy = [...comboItems];
                        copy[idx].food_item_id = Number(e.target.value);
                        setComboItems(copy);
                      }}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                    >
                      {foods.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({f.calories} kcal / {f.serving_unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.25"
                      min="0.25"
                      value={it.servings}
                      onChange={(e) => {
                        const copy = [...comboItems];
                        copy[idx].servings = Number(e.target.value) || 1;
                        setComboItems(copy);
                      }}
                      className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setComboItems(comboItems.filter((_, i) => i !== idx))}
                      className="text-xs text-rose-600"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    foods[0] &&
                    setComboItems([...comboItems, { food_item_id: foods[0].id, servings: 1 }])
                  }
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  + Add Ingredient
                </button>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddCombo(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white"
                >
                  Save Combo
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {savedMeals.map((sm) => (
              <div key={sm.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-slate-900">{sm.name}</h3>
                    <div className="text-xs text-slate-500">
                      {sm.default_meal_slot} • {sm.default_source_tag}
                    </div>
                  </div>
                  <button
                    onClick={() => api.deleteSavedMeal(sm.id).then(loadData)}
                    className="rounded-lg p-1 text-slate-300 hover:text-rose-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <ul className="mt-3 space-y-1 text-xs text-slate-600">
                  {sm.items.map((it) => (
                    <li key={it.id}>
                      • {it.servings} × {it.food_item.name} ({Math.round(it.food_item.calories * it.servings)} kcal)
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <div className="text-xs font-semibold text-slate-700">
                    Total: {sm.totals.calories} kcal • P {sm.totals.protein_g}g • C {sm.totals.carbs_g}g • F{' '}
                    {sm.totals.fat_g}g
                  </div>
                  <button
                    onClick={() => handleLogComboToday(sm.id)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Log Today
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'online' && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <h3 className="font-semibold text-slate-900">
              Global Open Food Facts Local Search{' '}
              {stats && stats.openfoodfacts_local_total > 0
                ? `(${stats.openfoodfacts_local_total.toLocaleString()} indexed products)`
                : ''}
            </h3>
            <p className="text-xs text-slate-500">
              Instant offline full-text search across your 14 GB Open Food Facts dataset (values per 100g) with auto-generated food outcomes.
            </p>
          </div>
          <form onSubmit={handleSearchOff} className="flex gap-2">
            <input
              type="text"
              placeholder="e.g., Amul Butter, Nutella, Oats, Greek Yogurt, Maggi, Cadbury..."
              value={offQuery}
              onChange={(e) => setOffQuery(e.target.value)}
              className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={offLoading}
              className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              {offLoading ? 'Searching...' : 'Search'}
            </button>
          </form>
          {offNotice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              {offNotice}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {offResults.map((item, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-slate-900">{item.name}</div>
                  <div className="text-xs text-slate-500">
                    {item.brand || 'Generic'} • {item.category} • per 100g
                    {item.countries ? ` • ${item.countries.slice(0, 40)}` : ''}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-slate-700">
                    {item.calories} kcal • P {item.protein_g}g • C {item.carbs_g}g • F {item.fat_g}g • Sug {item.sugar_g}g
                  </div>
                  {item.food_outcome && (
                    <div className="mt-1 text-[11px] font-medium text-emerald-800">{item.food_outcome}</div>
                  )}
                </div>
                <div className="flex shrink-0 flex-col gap-1.5">
                  <button
                    onClick={() => handleImportOff(item)}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    Save to Library
                  </button>
                  <button
                    onClick={async () => {
                      await api.createLog({
                        log_date: todayISO(),
                        meal_slot: quickMealSlot,
                        food_name: item.brand ? `${item.brand} ${item.name}` : item.name,
                        servings: 1,
                        serving_unit: '100g',
                        source_tag: 'Packaged',
                        food_group: item.category,
                        calories: item.calories,
                        protein_g: item.protein_g,
                        carbs_g: item.carbs_g,
                        fat_g: item.fat_g,
                        saturated_fat_g: item.saturated_fat_g,
                        fiber_g: item.fiber_g,
                        sugar_g: item.sugar_g,
                        sodium_mg: item.sodium_mg,
                      });
                      setOffNotice(`Logged ${item.name} (${item.calories} kcal) to ${quickMealSlot}!`);
                      onLogged();
                    }}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    + Log Today
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
