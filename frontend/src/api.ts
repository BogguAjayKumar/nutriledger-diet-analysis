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
  SavedMeal,
  SourceTag,
  WeightLog,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: options?.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail);
    } catch {
      // ignore non-json error
    }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function todayISO(): string {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
}

export const api = {
  getDashboard: (logDate: string) =>
    request<DashboardSummary>(`/api/analytics/dashboard?log_date=${encodeURIComponent(logDate)}`),

  getReports: (startDate: string, endDate: string) =>
    request<AnalyticsReport>(
      `/api/analytics/reports?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`
    ),

  exportCsvUrl: (startDate: string, endDate: string) =>
    `/api/analytics/export.csv?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`,

  listLogs: (params: {
    start_date?: string;
    end_date?: string;
    meal_slot?: string;
    source_tag?: string;
    food_group?: string;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    return request<MealLog[]>(`/api/logs?${qs.toString()}`);
  },

  createLog: (payload: {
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
  }) =>
    request<MealLog>('/api/logs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateLog: (id: number, payload: Partial<MealLog>) =>
    request<MealLog>(`/api/logs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  duplicateLog: (id: number, targetDate: string) =>
    request<MealLog>(`/api/logs/${id}/duplicate?target_date=${encodeURIComponent(targetDate)}`, {
      method: 'POST',
    }),

  deleteLog: (id: number) => request<void>(`/api/logs/${id}`, { method: 'DELETE' }),

  parseMealText: (text: string, meal_slot: MealSlot, source_tag: SourceTag) =>
    request<ParsedMealCandidate[]>('/api/logs/parse', {
      method: 'POST',
      body: JSON.stringify({ text, meal_slot, source_tag }),
    }),

  uploadPhoto: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ photo_url: string }>('/api/uploads/photo', {
      method: 'POST',
      body: fd,
    });
  },

  addWater: (log_date: string, amount_ml: number) =>
    request('/api/water', {
      method: 'POST',
      body: JSON.stringify({ log_date, amount_ml }),
    }),

  upsertWeight: (log_date: string, weight_kg: number, notes?: string) =>
    request<WeightLog>('/api/weight', {
      method: 'POST',
      body: JSON.stringify({ log_date, weight_kg, notes }),
    }),

  listWeightLogs: () => request<WeightLog[]>('/api/weight'),

  listFoods: (params?: {
    q?: string;
    category?: string;
    region?: string;
    source?: string;
    favorites_only?: boolean;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.category) qs.set('category', params.category);
    if (params?.region) qs.set('region', params.region);
    if (params?.source) qs.set('source', params.source);
    if (params?.favorites_only) qs.set('favorites_only', 'true');
    if (params?.limit) qs.set('limit', String(params.limit));
    return request<FoodItem[]>(`/api/foods?${qs.toString()}`);
  },

  getFoodStats: () => request<FoodDatasetStats>('/api/foods/stats'),

  searchOpenFoodFacts: (q: string) =>
    request<OpenFoodFactsItem[]>(`/api/foods/openfoodfacts?q=${encodeURIComponent(q)}`),

  createFood: (payload: Omit<FoodItem, 'id' | 'created_at'>) =>
    request<FoodItem>('/api/foods', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  estimateFood: (payload: { name: string; ingredients_text: string; category?: string }) =>
    request<FoodEstimateResponse>('/api/foods/estimate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateFood: (id: number, payload: Partial<FoodItem>) =>
    request<FoodItem>(`/api/foods/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteFood: (id: number) => request<void>(`/api/foods/${id}`, { method: 'DELETE' }),

  listSavedMeals: () => request<SavedMeal[]>('/api/saved-meals'),

  createSavedMeal: (payload: {
    name: string;
    default_meal_slot: MealSlot;
    default_source_tag: SourceTag;
    notes?: string;
    items: { food_item_id: number; servings: number }[];
  }) =>
    request<SavedMeal>('/api/saved-meals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logSavedMeal: (
    mealId: number,
    payload: { log_date: string; meal_slot?: MealSlot; source_tag?: SourceTag; multiplier?: number }
  ) =>
    request<MealLog[]>(`/api/saved-meals/${mealId}/log`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteSavedMeal: (mealId: number) =>
    request<void>(`/api/saved-meals/${mealId}`, { method: 'DELETE' }),

  getTargets: () => request<DailyTarget>('/api/targets'),

  getTargetPresets: () => request<Record<string, Omit<DailyTarget, 'id' | 'preset_name' | 'updated_at'>>>('/api/targets/presets'),

  updateTargets: (payload: Omit<DailyTarget, 'id' | 'updated_at'>) =>
    request<DailyTarget>('/api/targets', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  applyTargetPreset: (presetName: string) =>
    request<DailyTarget>(`/api/targets/preset/${encodeURIComponent(presetName)}`, {
      method: 'POST',
    }),

  clearAllLogs: () => request('/api/admin/clear-logs', { method: 'POST' }),
};
