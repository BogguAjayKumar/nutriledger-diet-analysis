import type {
  AnalyticsReport,
  DailyTarget,
  DashboardSummary,
  FoodDatasetStats,
  FoodEstimateResponse,
  FoodItem,
  MealLog,
  MealSlot,
  OpenFoodFactsItem,
  ParsedMealCandidate,
  PhotoIdentifyResponse,
  ProfileTargetCalculation,
  SavedMeal,
  SavedMealItem,
  SourceTag,
  UserProfile,
  UserProfileInput,
  UserProfileResponse,
  WeightLog,
} from '../types';
import { buildAnalyticsReport, buildDashboardSummary, buildLogsCsv } from './analytics';
import {
  autoCategorizeFoodGroup,
  autoGenerateTags,
  calculateTargetsFromProfile,
  estimateCustomFood,
  generateFoodOutcome,
  parseMealText,
  round1,
  round2,
  scaleNutrients,
  searchOpenFoodFactsWeb,
} from './nutrition';
import { identifyFoodPhotoOffline } from './photoId';
import {
  computeSavedMealTotals,
  fileToCompressedDataUrl,
  getOfflineState,
  persistState,
  TARGET_PRESETS,
} from './storage';

const SOURCE_RANK: Record<string, number> = {
  custom: 0,
  seed: 0,
  indian_1014: 1,
  packaged_india: 2,
  ifct2017: 3,
};

function todayLocalISO(): string {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export const offlineApi = {
  async getDashboard(logDate: string): Promise<DashboardSummary> {
    const state = await getOfflineState();
    return buildDashboardSummary({
      logs: state.mealLogs,
      waters: state.waterLogs,
      weights: state.weightLogs,
      target: state.target,
      targetDate: logDate,
    });
  },

  async getReports(startDate: string, endDate: string): Promise<AnalyticsReport> {
    const state = await getOfflineState();
    return buildAnalyticsReport({
      logs: state.mealLogs,
      waters: state.waterLogs,
      weights: state.weightLogs,
      target: state.target,
      startDate,
      endDate,
    });
  },

  async getCsvContent(startDate: string, endDate: string): Promise<string> {
    const state = await getOfflineState();
    return buildLogsCsv(state.mealLogs, startDate, endDate);
  },

  async listLogs(params: {
    start_date?: string;
    end_date?: string;
    meal_slot?: string;
    source_tag?: string;
    food_group?: string;
    q?: string;
  }): Promise<MealLog[]> {
    const state = await getOfflineState();
    const q = (params.q || '').trim().toLowerCase();
    return state.mealLogs
      .filter((l) => {
        if (params.start_date && l.log_date < params.start_date) return false;
        if (params.end_date && l.log_date > params.end_date) return false;
        if (params.meal_slot && params.meal_slot !== 'All' && l.meal_slot !== params.meal_slot) return false;
        if (params.source_tag && params.source_tag !== 'All' && l.source_tag !== params.source_tag) return false;
        if (params.food_group && params.food_group !== 'All' && l.food_group !== params.food_group) return false;
        if (q) {
          const hay = `${l.food_name} ${l.tags.join(' ')} ${l.notes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.log_date.localeCompare(a.log_date) || b.id - a.id);
  },

  async createLog(payload: {
    log_date: string;
    meal_slot: MealSlot;
    food_name: string;
    food_item_id?: number | null;
    servings: number;
    serving_unit: string;
    source_tag: SourceTag;
    food_group?: string;
    tags?: string[];
    calories?: number;
    protein_g?: number;
    carbs_g?: number;
    fat_g?: number;
    saturated_fat_g?: number;
    fiber_g?: number;
    sugar_g?: number;
    sodium_mg?: number;
    notes?: string;
    photo_url?: string | null;
  }): Promise<MealLog> {
    const state = await getOfflineState();
    const foodItem = payload.food_item_id
      ? state.foods.find((f) => f.id === payload.food_item_id) || null
      : null;

    let nutrients;
    let servingUnit = payload.serving_unit;
    if (foodItem && payload.calories === undefined) {
      nutrients = scaleNutrients(foodItem, payload.servings);
      servingUnit = payload.serving_unit || foodItem.serving_unit;
    } else {
      nutrients = {
        calories: round1(payload.calories),
        protein_g: round1(payload.protein_g),
        carbs_g: round1(payload.carbs_g),
        fat_g: round1(payload.fat_g),
        saturated_fat_g: round1(payload.saturated_fat_g),
        fiber_g: round1(payload.fiber_g),
        sugar_g: round1(payload.sugar_g),
        sodium_mg: round1(payload.sodium_mg),
      };
    }

    const foodGroup = autoCategorizeFoodGroup(
      payload.food_name,
      payload.food_group || foodItem?.category
    );
    const tags = autoGenerateTags({
      sourceTag: payload.source_tag,
      calories: nutrients.calories,
      proteinG: nutrients.protein_g,
      fatG: nutrients.fat_g,
      fiberG: nutrients.fiber_g,
      sugarG: nutrients.sugar_g,
      sodiumMg: nutrients.sodium_mg,
      existingTags: payload.tags,
    });

    const entry: MealLog = {
      id: state.nextId++,
      log_date: payload.log_date,
      meal_slot: payload.meal_slot,
      food_name: payload.food_name.trim(),
      food_item_id: payload.food_item_id ?? null,
      servings: payload.servings,
      serving_unit: servingUnit,
      source_tag: payload.source_tag,
      food_group: foodGroup,
      tags,
      ...nutrients,
      notes: payload.notes ?? null,
      photo_url: payload.photo_url ?? null,
      created_at: new Date().toISOString(),
    };
    state.mealLogs.push(entry);
    await persistState(state);
    return entry;
  },

  async updateLog(id: number, payload: Partial<MealLog>): Promise<MealLog> {
    const state = await getOfflineState();
    const idx = state.mealLogs.findIndex((l) => l.id === id);
    if (idx === -1) throw new Error('Meal log not found');
    const current = state.mealLogs[idx];
    const updated: MealLog = { ...current, ...payload };
    updated.food_group = autoCategorizeFoodGroup(updated.food_name, updated.food_group);
    updated.tags = autoGenerateTags({
      sourceTag: updated.source_tag,
      calories: updated.calories,
      proteinG: updated.protein_g,
      fatG: updated.fat_g,
      fiberG: updated.fiber_g,
      sugarG: updated.sugar_g,
      sodiumMg: updated.sodium_mg,
      existingTags: payload.tags ?? null,
    });
    state.mealLogs[idx] = updated;
    await persistState(state);
    return updated;
  },

  async duplicateLog(id: number, targetDate: string): Promise<MealLog> {
    const state = await getOfflineState();
    const src = state.mealLogs.find((l) => l.id === id);
    if (!src) throw new Error('Meal log not found');
    const dup: MealLog = {
      ...src,
      id: state.nextId++,
      log_date: targetDate || todayLocalISO(),
      created_at: new Date().toISOString(),
    };
    state.mealLogs.push(dup);
    await persistState(state);
    return dup;
  },

  async deleteLog(id: number): Promise<void> {
    const state = await getOfflineState();
    state.mealLogs = state.mealLogs.filter((l) => l.id !== id);
    await persistState(state);
  },

  async parseMealText(text: string): Promise<ParsedMealCandidate[]> {
    const state = await getOfflineState();
    return parseMealText(text, state.foods);
  },

  async uploadPhoto(file: File): Promise<{ photo_url: string }> {
    const dataUrl = await fileToCompressedDataUrl(file);
    return { photo_url: dataUrl };
  },

  async addWater(log_date: string, amount_ml: number) {
    const state = await getOfflineState();
    const entry = {
      id: state.nextId++,
      log_date,
      amount_ml,
      created_at: new Date().toISOString(),
    };
    state.waterLogs.push(entry);
    await persistState(state);
    return entry;
  },

  async upsertWeight(log_date: string, weight_kg: number, notes?: string): Promise<WeightLog> {
    const state = await getOfflineState();
    const existing = state.weightLogs.find((w) => w.log_date === log_date);
    if (existing) {
      existing.weight_kg = weight_kg;
      existing.notes = notes ?? null;
      await persistState(state);
      return existing;
    }
    const entry: WeightLog = {
      id: state.nextId++,
      log_date,
      weight_kg,
      notes: notes ?? null,
      created_at: new Date().toISOString(),
    };
    state.weightLogs.push(entry);
    await persistState(state);
    return entry;
  },

  async listWeightLogs(): Promise<WeightLog[]> {
    const state = await getOfflineState();
    return [...state.weightLogs].sort((a, b) => b.log_date.localeCompare(a.log_date));
  },

  async listFoods(params?: {
    q?: string;
    category?: string;
    region?: string;
    source?: string;
    favorites_only?: boolean;
    limit?: number;
  }): Promise<FoodItem[]> {
    const state = await getOfflineState();
    const q = (params?.q || '').trim().toLowerCase();
    const limit = params?.limit ?? 200;

    return state.foods
      .filter((f) => {
        if (params?.category && params.category !== 'All' && f.category !== params.category) return false;
        if (params?.region && params.region !== 'All' && f.region !== params.region) return false;
        if (params?.source && params.source !== 'All' && f.source !== params.source) return false;
        if (params?.favorites_only && !f.is_favorite) return false;
        if (q) {
          const hay = `${f.name} ${f.brand || ''} ${f.region} ${f.key_ingredients || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
        const ra = SOURCE_RANK[a.source] ?? 4;
        const rb = SOURCE_RANK[b.source] ?? 4;
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name);
      })
      .slice(0, limit);
  },

  async getFoodStats(): Promise<FoodDatasetStats> {
    const state = await getOfflineState();
    const bySource: Record<string, number> = {};
    for (const f of state.foods) {
      bySource[f.source] = (bySource[f.source] || 0) + 1;
    }
    return {
      total_foods: state.foods.length,
      by_source: bySource,
      openfoodfacts_local_total: 0,
    };
  },

  async searchOpenFoodFacts(q: string): Promise<OpenFoodFactsItem[]> {
    return searchOpenFoodFactsWeb(q, 15);
  },

  async createFood(payload: Omit<FoodItem, 'id' | 'created_at'>): Promise<FoodItem> {
    const state = await getOfflineState();
    const foodOutcome =
      (payload.food_outcome || '').trim() ||
      generateFoodOutcome({
        calories: payload.calories,
        protein_g: payload.protein_g,
        carbs_g: payload.carbs_g,
        fat_g: payload.fat_g,
        saturated_fat_g: payload.saturated_fat_g,
        fiber_g: payload.fiber_g,
        sugar_g: payload.sugar_g,
        sodium_mg: payload.sodium_mg,
        category: payload.category,
      });
    const created: FoodItem = {
      ...payload,
      food_outcome: foodOutcome,
      id: state.nextId++,
      created_at: new Date().toISOString(),
    };
    state.foods.push(created);
    await persistState(state);
    return created;
  },

  async estimateFood(payload: {
    name: string;
    ingredients_text: string;
    category?: string;
  }): Promise<FoodEstimateResponse> {
    const state = await getOfflineState();
    return estimateCustomFood({
      name: payload.name,
      ingredientsText: payload.ingredients_text,
      foods: state.foods,
      explicitCategory: payload.category,
    });
  },

  async updateFood(id: number, payload: Partial<FoodItem>): Promise<FoodItem> {
    const state = await getOfflineState();
    const idx = state.foods.findIndex((f) => f.id === id);
    if (idx === -1) throw new Error('Food item not found');
    state.foods[idx] = { ...state.foods[idx], ...payload };
    await persistState(state);
    return state.foods[idx];
  },

  async deleteFood(id: number): Promise<void> {
    const state = await getOfflineState();
    state.foods = state.foods.filter((f) => f.id !== id);
    await persistState(state);
  },

  async listSavedMeals(): Promise<SavedMeal[]> {
    const state = await getOfflineState();
    return [...state.savedMeals].sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async createSavedMeal(payload: {
    name: string;
    default_meal_slot: MealSlot;
    default_source_tag: SourceTag;
    notes?: string;
    items: { food_item_id: number; servings: number }[];
  }): Promise<SavedMeal> {
    const state = await getOfflineState();
    const items: SavedMealItem[] = payload.items.map((it) => {
      const food = state.foods.find((f) => f.id === it.food_item_id);
      if (!food) throw new Error(`Food item ${it.food_item_id} not found`);
      return {
        id: state.nextId++,
        food_item_id: food.id,
        servings: it.servings,
        food_item: food,
      };
    });
    const meal: SavedMeal = {
      id: state.nextId++,
      name: payload.name,
      default_meal_slot: payload.default_meal_slot,
      default_source_tag: payload.default_source_tag,
      notes: payload.notes ?? null,
      created_at: new Date().toISOString(),
      items,
      totals: computeSavedMealTotals(items),
    };
    state.savedMeals.push(meal);
    await persistState(state);
    return meal;
  },

  async logSavedMeal(
    mealId: number,
    payload: { log_date: string; meal_slot?: MealSlot; source_tag?: SourceTag; multiplier?: number }
  ): Promise<MealLog[]> {
    const state = await getOfflineState();
    const meal = state.savedMeals.find((m) => m.id === mealId);
    if (!meal) throw new Error('Saved meal not found');
    const slot = payload.meal_slot || meal.default_meal_slot;
    const sourceTag = payload.source_tag || meal.default_source_tag;
    const mult = payload.multiplier ?? 1.0;

    const createdLogs: MealLog[] = [];
    for (const item of meal.items) {
      const effServings = round2(item.servings * mult);
      const scaled = scaleNutrients(item.food_item, effServings);
      const tags = autoGenerateTags({
        sourceTag,
        calories: scaled.calories,
        proteinG: scaled.protein_g,
        fatG: scaled.fat_g,
        fiberG: scaled.fiber_g,
        sugarG: scaled.sugar_g,
        sodiumMg: scaled.sodium_mg,
        existingTags: [meal.name],
      });
      const log: MealLog = {
        id: state.nextId++,
        log_date: payload.log_date,
        meal_slot: slot,
        food_name: item.food_item.name,
        food_item_id: item.food_item.id,
        servings: effServings,
        serving_unit: item.food_item.serving_unit,
        source_tag: sourceTag,
        food_group: item.food_item.category,
        tags,
        ...scaled,
        notes: `Logged from saved meal: ${meal.name}`,
        photo_url: null,
        created_at: new Date().toISOString(),
      };
      state.mealLogs.push(log);
      createdLogs.push(log);
    }
    await persistState(state);
    return createdLogs;
  },

  async deleteSavedMeal(mealId: number): Promise<void> {
    const state = await getOfflineState();
    state.savedMeals = state.savedMeals.filter((m) => m.id !== mealId);
    await persistState(state);
  },

  async getTargets(): Promise<DailyTarget> {
    const state = await getOfflineState();
    return state.target;
  },

  async getTargetPresets() {
    return TARGET_PRESETS;
  },

  async updateTargets(payload: Omit<DailyTarget, 'id' | 'updated_at'>): Promise<DailyTarget> {
    const state = await getOfflineState();
    state.target = {
      ...state.target,
      ...payload,
      updated_at: new Date().toISOString(),
    };
    await persistState(state);
    return state.target;
  },

  async applyTargetPreset(presetName: string): Promise<DailyTarget> {
    const preset = TARGET_PRESETS[presetName];
    if (!preset) throw new Error('Preset not found');
    const state = await getOfflineState();
    state.target = {
      ...state.target,
      preset_name: presetName,
      ...preset,
      updated_at: new Date().toISOString(),
    };
    await persistState(state);
    return state.target;
  },

  async clearAllLogs(): Promise<{ status: string }> {
    const state = await getOfflineState();
    state.mealLogs = [];
    state.waterLogs = [];
    state.weightLogs = [];
    await persistState(state);
    return { status: 'cleared' };
  },

  async identifyPhoto(
    file: File,
    hint = '',
    _visionProvider = 'auto',
    _apiKey = ''
  ): Promise<PhotoIdentifyResponse> {
    const state = await getOfflineState();
    const dataUrl = await fileToCompressedDataUrl(file);
    return identifyFoodPhotoOffline({
      dataUrl,
      filename: file.name || 'meal.jpg',
      foods: state.foods,
      hint,
    });
  },

  async getProfile(): Promise<UserProfileResponse> {
    const state = await getOfflineState();
    const profile: UserProfile = state.profile || {
      id: 1,
      age: null,
      height_cm: null,
      weight_kg: null,
      sex: 'unspecified',
      activity_level: 'light',
      goal_type: 'minimum',
      updated_at: new Date().toISOString(),
    };
    const is_configured = Boolean(profile.age && profile.height_cm && profile.weight_kg);
    const calculation =
      is_configured && profile.age && profile.height_cm && profile.weight_kg
        ? calculateTargetsFromProfile({
            age: profile.age,
            height_cm: profile.height_cm,
            weight_kg: profile.weight_kg,
            sex: profile.sex,
            activity_level: profile.activity_level,
            goal_type: profile.goal_type,
          })
        : null;
    return {
      profile,
      is_configured,
      calculation,
      applied_target: state.target,
    };
  },

  async previewProfile(input: UserProfileInput): Promise<ProfileTargetCalculation> {
    return calculateTargetsFromProfile(input);
  },

  async saveProfile(input: UserProfileInput): Promise<UserProfileResponse> {
    const state = await getOfflineState();
    const profile: UserProfile = {
      id: 1,
      age: input.age,
      height_cm: input.height_cm,
      weight_kg: input.weight_kg,
      sex: input.sex,
      activity_level: input.activity_level,
      goal_type: input.goal_type,
      updated_at: new Date().toISOString(),
    };
    state.profile = profile;

    const today = todayLocalISO();
    const existingWt = state.weightLogs.find((w) => w.log_date === today);
    if (existingWt) {
      existingWt.weight_kg = input.weight_kg;
    } else {
      state.weightLogs.push({
        id: state.nextId++,
        log_date: today,
        weight_kg: input.weight_kg,
        notes: 'From body profile',
        created_at: new Date().toISOString(),
      });
    }

    const calculation = calculateTargetsFromProfile(input);
    if (input.apply_target !== false) {
      state.target = {
        ...state.target,
        ...calculation.recommended_target,
        updated_at: new Date().toISOString(),
      };
    }
    await persistState(state);
    return {
      profile,
      is_configured: true,
      calculation,
      applied_target: state.target,
    };
  },
};
