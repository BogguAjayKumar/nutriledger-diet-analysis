import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Clock, Layers, ScanEye, Search, Sparkles, Trash2, Utensils, UtensilsCrossed, X } from 'lucide-react';
import { api } from '../api';
import { CustomFoodMixBuilder } from './CustomFoodMixBuilder';
import { DateInput } from './DateInput';
import { PhotoIdentifyPanel } from './PhotoIdentifyPanel';
import type { FoodItem, MealLog, MealSlot, ParsedMealCandidate, SavedMeal, SourceTag } from '../types';

interface Props {
  isOpen: boolean;
  defaultDate: string;
  editingLog?: MealLog | null;
  onClose: () => void;
  onSaved: () => void;
}

type ModalTab = 'photo' | 'library' | 'mix' | 'smart' | 'combos' | 'manual';

const MEAL_SLOTS: MealSlot[] = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const SOURCE_TAGS: SourceTag[] = ['Homemade', 'Eating Out', 'Packaged'];
const FOOD_GROUPS = [
  'Protein & Dairy',
  'Grains & Breads',
  'Vegetables',
  'Fruits',
  'Oils & Fats',
  'Beverages',
  'Snacks & Sweets',
  'Mixed Meals',
];

const APPROX_TIMINGS: { label: string; slot: MealSlot }[] = [
  { label: 'Early Morning (~7 AM)', slot: 'Breakfast' },
  { label: 'Breakfast (~8–10 AM)', slot: 'Breakfast' },
  { label: 'Mid-Morning (~11 AM)', slot: 'Snacks' },
  { label: 'Lunch (~12–2 PM)', slot: 'Lunch' },
  { label: 'Evening (~4–6 PM)', slot: 'Snacks' },
  { label: 'Dinner (~7–10 PM)', slot: 'Dinner' },
  { label: 'Late Night (~10 PM+)', slot: 'Snacks' },
];

export const QuickLogModal: React.FC<Props> = ({
  isOpen,
  defaultDate,
  editingLog,
  onClose,
  onSaved,
}) => {
  const [tab, setTab] = useState<ModalTab>('smart');
  const [logDate, setLogDate] = useState(defaultDate);
  const [mealSlot, setMealSlot] = useState<MealSlot>('Lunch');
  const [approxTiming, setApproxTiming] = useState('Lunch (~12–2 PM)');
  const [sourceTag, setSourceTag] = useState<SourceTag>('Homemade');

  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);
  const [foodSearch, setFoodSearch] = useState('');
  const [remoteFoods, setRemoteFoods] = useState<FoodItem[] | null>(null);
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [servings, setServings] = useState(1);

  // Smart parse state
  const [smartText, setSmartText] = useState('');
  const [parsedItems, setParsedItems] = useState<ParsedMealCandidate[]>([]);
  const [parsing, setParsing] = useState(false);

  // Manual / edit state
  const [foodName, setFoodName] = useState('');
  const [servingUnit, setServingUnit] = useState('serving');
  const [foodGroup, setFoodGroup] = useState('Mixed Meals');
  const [calories, setCalories] = useState(0);
  const [proteinG, setProteinG] = useState(0);
  const [carbsG, setCarbsG] = useState(0);
  const [fatG, setFatG] = useState(0);
  const [satFatG, setSatFatG] = useState(0);
  const [fiberG, setFiberG] = useState(0);
  const [sugarG, setSugarG] = useState(0);
  const [sodiumMg, setSodiumMg] = useState(0);
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [comboMultiplier, setComboMultiplier] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    api.listFoods().then(setFoods).catch(() => {});
    api.listSavedMeals().then(setSavedMeals).catch(() => {});

    if (editingLog) {
      setTab('manual');
      setLogDate(editingLog.log_date);
      setMealSlot(editingLog.meal_slot);
      setSourceTag(editingLog.source_tag);
      setFoodName(editingLog.food_name);
      setServings(editingLog.servings);
      setServingUnit(editingLog.serving_unit);
      setFoodGroup(editingLog.food_group);
      setCalories(editingLog.calories);
      setProteinG(editingLog.protein_g);
      setCarbsG(editingLog.carbs_g);
      setFatG(editingLog.fat_g);
      setSatFatG(editingLog.saturated_fat_g);
      setFiberG(editingLog.fiber_g);
      setSugarG(editingLog.sugar_g);
      setSodiumMg(editingLog.sodium_mg);
      setNotes(editingLog.notes || '');
      setPhotoUrl(editingLog.photo_url);
    } else {
      setTab('smart');
      setLogDate(defaultDate);
      setMealSlot('Lunch');
      setApproxTiming('Lunch (~12–2 PM)');
      setSourceTag('Homemade');
      setSelectedFood(null);
      setServings(1);
      setFoodSearch('');
      setSmartText('');
      setParsedItems([]);
      setFoodName('');
      setServingUnit('serving');
      setFoodGroup('Mixed Meals');
      setCalories(0);
      setProteinG(0);
      setCarbsG(0);
      setFatG(0);
      setSatFatG(0);
      setFiberG(0);
      setSugarG(0);
      setSodiumMg(0);
      setNotes('');
      setPhotoUrl(null);
      setComboMultiplier(1);
    }
  }, [isOpen, defaultDate, editingLog]);

  useEffect(() => {
    if (!isOpen) return;
    const q = foodSearch.trim();
    if (!q) {
      setRemoteFoods(null);
      return;
    }
    const timer = setTimeout(() => {
      api.listFoods({ q, limit: 40 }).then(setRemoteFoods).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [isOpen, foodSearch]);

  const filteredFoods = useMemo(() => {
    if (remoteFoods !== null) return remoteFoods.slice(0, 30);
    const q = foodSearch.trim().toLowerCase();
    if (!q) return foods.slice(0, 24);
    return foods.filter(
      (f) => f.name.toLowerCase().includes(q) || f.category.toLowerCase().includes(q)
    );
  }, [foods, remoteFoods, foodSearch]);

  // Live debounced sentence parsing for "Type your meal here"
  useEffect(() => {
    if (!isOpen || tab !== 'smart' || editingLog) return;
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
  }, [isOpen, tab, editingLog, smartText, mealSlot, sourceTag]);

  if (!isOpen) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadPhoto(file);
      setPhotoUrl(res.photo_url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleLogFromLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFood) {
      setError('Select a food item first.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.createLog({
        log_date: logDate,
        meal_slot: mealSlot,
        food_name: selectedFood.name,
        food_item_id: selectedFood.id,
        servings,
        serving_unit: selectedFood.serving_unit,
        source_tag: sourceTag,
        food_group: selectedFood.category,
        notes: notes || undefined,
        photo_url: photoUrl,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log meal');
    } finally {
      setSaving(false);
    }
  };

  const handleParseText = async () => {
    if (!smartText.trim()) return;
    setParsing(true);
    setError(null);
    try {
      const res = await api.parseMealText(smartText, mealSlot, sourceTag);
      setParsedItems(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse meal text');
    } finally {
      setParsing(false);
    }
  };

  const handleLogParsedItems = async () => {
    if (parsedItems.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      for (const item of parsedItems) {
        await api.createLog({
          log_date: logDate,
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
          notes: approxTiming ? `Approx timing: ${approxTiming}` : `Parsed from: "${item.raw_segment}"`,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save parsed meals');
    } finally {
      setSaving(false);
    }
  };

  const handleLogSavedCombo = async (mealId: number) => {
    setSaving(true);
    setError(null);
    try {
      await api.logSavedMeal(mealId, {
        log_date: logDate,
        meal_slot: mealSlot,
        source_tag: sourceTag,
        multiplier: comboMultiplier,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log combo');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!foodName.trim()) {
      setError('Food name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editingLog) {
        await api.updateLog(editingLog.id, {
          log_date: logDate,
          meal_slot: mealSlot,
          source_tag: sourceTag,
          food_name: foodName,
          servings,
          serving_unit: servingUnit,
          food_group: foodGroup,
          calories,
          protein_g: proteinG,
          carbs_g: carbsG,
          fat_g: fatG,
          saturated_fat_g: satFatG,
          fiber_g: fiberG,
          sugar_g: sugarG,
          sodium_mg: sodiumMg,
          notes: notes || null,
          photo_url: photoUrl,
        });
      } else {
        await api.createLog({
          log_date: logDate,
          meal_slot: mealSlot,
          food_name: foodName,
          servings,
          serving_unit: servingUnit,
          source_tag: sourceTag,
          food_group: foodGroup,
          calories,
          protein_g: proteinG,
          carbs_g: carbsG,
          fat_g: fatG,
          saturated_fat_g: satFatG,
          fiber_g: fiberG,
          sugar_g: sugarG,
          sodium_mg: sodiumMg,
          notes: notes || undefined,
          photo_url: photoUrl,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save entry');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-h-[92vh] sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {editingLog ? 'Edit Meal Entry' : 'Add Meal I Just Had'}
            </h2>
            <p className="text-xs text-slate-500">
              Pick a food, build a custom mix (rice, curry, curd, sweets), or type what you ate
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Shared Date / Slot / Source Row */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50 px-6 py-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Date</label>
            <DateInput
              ariaLabel="Meal date"
              value={logDate}
              onChange={setLogDate}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Meal Slot</label>
            <select
              value={mealSlot}
              onChange={(e) => setMealSlot(e.target.value as MealSlot)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
            >
              {MEAL_SLOTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Source Tag</label>
            <select
              value={sourceTag}
              onChange={(e) => setSourceTag(e.target.value as SourceTag)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
            >
              {SOURCE_TAGS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tabs */}
        {!editingLog && (
          <div className="flex flex-wrap border-b border-slate-200 px-6">
            {[
              { id: 'smart', label: 'Type Your Meal', icon: Sparkles },
              { id: 'photo', label: 'Photo Scan', icon: ScanEye },
              { id: 'mix', label: 'Custom Food Mix', icon: UtensilsCrossed },
              { id: 'library', label: 'Pick Food', icon: Search },
              { id: 'combos', label: 'Saved Combos', icon: Layers },
              { id: 'manual', label: 'Manual / Photo', icon: Utensils },
            ].map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as ModalTab)}
                  className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition ${
                    active
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          {tab === 'photo' && !editingLog && (
            <PhotoIdentifyPanel
              selectedDate={logDate}
              mealSlot={mealSlot}
              sourceTag={sourceTag}
              onLogged={() => {
                onSaved();
                onClose();
              }}
            />
          )}

          {tab === 'mix' && !editingLog && (
            <CustomFoodMixBuilder
              foods={foods}
              selectedDate={logDate}
              mealSlot={mealSlot}
              sourceTag={sourceTag}
              onAdded={() => {
                onSaved();
                onClose();
              }}
              onFoodCreated={() => api.listFoods().then(setFoods).catch(() => {})}
            />
          )}

          {tab === 'library' && !editingLog && (
            <form onSubmit={handleLogFromLibrary} className="space-y-4">
              <div className="relative">
                <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search roti, boiled egg, paneer, oats, chicken..."
                  value={foodSearch}
                  onChange={(e) => setFoodSearch(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid max-h-52 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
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
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-900">
                          <span>{food.name}</span>
                          {food.region !== 'Everyday' && (
                            <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              {food.region}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          1 {food.serving_unit} ({food.serving_grams}g) • {food.category}
                        </div>
                        {food.food_outcome && (
                          <div className="mt-0.5 text-[11px] text-emerald-700">{food.food_outcome}</div>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold text-slate-800">{food.calories} kcal</div>
                        <div className="text-[11px] text-slate-500">
                          P {food.protein_g}g • F {food.fat_g}g
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedFood && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{selectedFood.name}</div>
                      <div className="text-xs text-slate-600">
                        Calculated:{' '}
                        <span className="font-semibold text-emerald-700">
                          {(selectedFood.calories * servings).toFixed(0)} kcal
                        </span>{' '}
                        • P {(selectedFood.protein_g * servings).toFixed(1)}g • C{' '}
                        {(selectedFood.carbs_g * servings).toFixed(1)}g • F{' '}
                        {(selectedFood.fat_g * servings).toFixed(1)}g
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-medium text-slate-600">Servings:</label>
                      <input
                        type="number"
                        step="0.25"
                        min="0.25"
                        value={servings}
                        onChange={(e) => setServings(Math.max(0.25, Number(e.target.value) || 1))}
                        className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                      <span className="text-xs text-slate-500">{selectedFood.serving_unit}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Notes (optional)</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., With 1 tsp ghee"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Meal Photo / Label (optional)
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50">
                    <Camera className="h-4 w-4 text-slate-400" />
                    <span>{uploading ? 'Uploading...' : photoUrl ? 'Photo attached ✓' : 'Upload meal photo'}</span>
                    <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !selectedFood}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? 'Logging...' : 'Log Meal'}
                </button>
              </div>
            </form>
          )}

          {tab === 'smart' && !editingLog && (
            <div className="space-y-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Type your meal here</h3>
                <p className="text-xs text-slate-500">
                  Choose approximate meal timing and describe what you ate in a sentence — all items will be listed automatically for today.
                </p>
              </div>

              {/* Approximate Timing */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-emerald-600" />
                    Approximate timing when you had this meal
                  </label>
                  <input
                    type="text"
                    value={approxTiming}
                    onChange={(e) => setApproxTiming(e.target.value)}
                    placeholder="Or type approx time (e.g. ~1:30 PM)"
                    className="w-56 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {APPROX_TIMINGS.map((t) => {
                    const active = approxTiming === t.label;
                    return (
                      <button
                        key={t.label}
                        type="button"
                        onClick={() => {
                          setApproxTiming(t.label);
                          setMealSlot(t.slot);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                          active
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Describe meal in a sentence */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Describe your meal in a sentence
                </label>
                <textarea
                  rows={3}
                  autoFocus
                  value={smartText}
                  onChange={(e) => setSmartText(e.target.value)}
                  placeholder="e.g., I had 2 roti with butter chicken, 1 bowl curd and 1 rasgulla"
                  className="w-full rounded-xl border border-slate-300 p-3.5 text-sm focus:border-emerald-600 focus:outline-none"
                />
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    {parsing
                      ? 'Detecting meal items...'
                      : 'Items appear below automatically as you type.'}
                  </span>
                  <button
                    type="button"
                    onClick={handleParseText}
                    disabled={parsing || !smartText.trim()}
                    className="text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-40"
                  >
                    Re-scan sentence
                  </button>
                </div>
              </div>

              {/* Live Listed Contents of the Meal */}
              {parsedItems.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      Contents Detected ({parsedItems.length} items)
                    </span>
                    <span className="text-xs font-semibold text-emerald-700">
                      Total: +
                      {parsedItems.reduce((s, x) => s + x.calories, 0).toFixed(0)} kcal • +
                      {parsedItems.reduce((s, x) => s + x.protein_g, 0).toFixed(1)}g P • +
                      {parsedItems.reduce((s, x) => s + x.fat_g, 0).toFixed(1)}g F • +
                      {parsedItems.reduce((s, x) => s + x.fiber_g, 0).toFixed(1)}g Fiber
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {parsedItems.map((item, idx) => (
                      <div key={idx} className="flex flex-wrap items-center justify-between gap-3 p-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-slate-900">{item.food_name}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                item.confidence === 'exact'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : item.confidence === 'fuzzy'
                                    ? 'bg-amber-100 text-amber-700'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {item.confidence}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500">{item.food_group}</div>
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
                          <div className="text-right text-xs text-slate-600 tabular-nums">
                            <div className="text-sm font-semibold text-slate-900">{item.calories} kcal</div>
                            P {item.protein_g}g • C {item.carbs_g}g • F {item.fat_g}g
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
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={handleLogParsedItems}
                      disabled={saving}
                      className="rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {saving
                        ? 'Adding to Today...'
                        : `Add All ${parsedItems.length} Items for Today`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'combos' && !editingLog && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600">
                  1-click log your recurring meal templates (like Zoho recurring expenses).
                </p>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">Portion ×</span>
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
                    className="flex flex-col justify-between rounded-xl border border-slate-200 p-4 hover:border-emerald-300"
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
                        onClick={() => handleLogSavedCombo(sm.id)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Log Combo
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'manual' && (
            <form onSubmit={handleSaveManual} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-600">Food / Meal Name *</label>
                  <input
                    type="text"
                    required
                    value={foodName}
                    onChange={(e) => setFoodName(e.target.value)}
                    placeholder="e.g., Paneer Tikka Wrap"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Food Group</label>
                  <select
                    value={foodGroup}
                    onChange={(e) => setFoodGroup(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  >
                    {FOOD_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Servings</label>
                  <input
                    type="number"
                    step="0.25"
                    min="0.1"
                    value={servings}
                    onChange={(e) => setServings(Number(e.target.value) || 1)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Unit</label>
                  <input
                    type="text"
                    value={servingUnit}
                    onChange={(e) => setServingUnit(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Calories (kcal)</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={calories}
                    onChange={(e) => setCalories(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Protein (g)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={proteinG}
                    onChange={(e) => setProteinG(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Carbs (g)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={carbsG}
                    onChange={(e) => setCarbsG(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Fat (g)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={fatG}
                    onChange={(e) => setFatG(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Sat. Fat (g)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={satFatG}
                    onChange={(e) => setSatFatG(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Fiber (g)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={fiberG}
                    onChange={(e) => setFiberG(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Sugar (g)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={sugarG}
                    onChange={(e) => setSugarG(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Sodium (mg)</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={sodiumMg}
                    onChange={(e) => setSodiumMg(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-600">Meal Photo</label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50">
                    <Camera className="h-4 w-4 text-slate-400" />
                    <span>{uploading ? 'Uploading...' : photoUrl ? 'Photo attached ✓' : 'Attach image'}</span>
                    <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
                  </label>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingLog ? 'Update Entry' : 'Save Entry'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
