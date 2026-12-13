import type {
  DailyTarget,
  FoodItem,
  MealLog,
  MealSlot,
  NutrientProfile,
  SavedMeal,
  SavedMealItem,
  SourceTag,
  UserProfile,
  WeightLog,
} from '../types';
import type { StoredWaterLog } from './analytics';
import { round1, scaleNutrients } from './nutrition';

export const TARGET_PRESETS: Record<string, Omit<DailyTarget, 'id' | 'preset_name' | 'updated_at'>> = {
  Maintenance: {
    calories: 2100,
    protein_g: 110,
    carbs_g: 235,
    fat_g: 70,
    saturated_fat_g: 20,
    fiber_g: 30,
    sugar_g: 40,
    sodium_mg: 2300,
    water_ml: 2750,
  },
  'Fat Loss': {
    calories: 1650,
    protein_g: 125,
    carbs_g: 150,
    fat_g: 55,
    saturated_fat_g: 16,
    fiber_g: 32,
    sugar_g: 28,
    sodium_mg: 2000,
    water_ml: 3000,
  },
  'Muscle Gain': {
    calories: 2650,
    protein_g: 155,
    carbs_g: 320,
    fat_g: 80,
    saturated_fat_g: 24,
    fiber_g: 35,
    sugar_g: 50,
    sodium_mg: 2500,
    water_ml: 3500,
  },
  'Low Carb': {
    calories: 1900,
    protein_g: 135,
    carbs_g: 95,
    fat_g: 105,
    saturated_fat_g: 26,
    fiber_g: 28,
    sugar_g: 22,
    sodium_mg: 2300,
    water_ml: 3000,
  },
};

export interface OfflineState {
  foods: FoodItem[];
  savedMeals: SavedMeal[];
  mealLogs: MealLog[];
  waterLogs: StoredWaterLog[];
  weightLogs: WeightLog[];
  target: DailyTarget;
  profile?: UserProfile;
  nextId: number;
}

const DB_NAME = 'nutriledger_offline_v1';
const STORE_NAME = 'app_state';
const STATE_KEY = 'root';

let cachedState: OfflineState | null = null;
let initPromise: Promise<OfflineState> | null = null;

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readStateFromIdb(): Promise<OfflineState | null> {
  try {
    const db = await openIdb();
    return await new Promise<OfflineState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as OfflineState) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function persistState(state: OfflineState): Promise<void> {
  cachedState = state;
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // fallback if storage quota or idb fails
  }
}

export function computeSavedMealTotals(items: SavedMealItem[]): NutrientProfile {
  const totals: NutrientProfile = {
    calories: 0,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
    saturated_fat_g: 0,
    fiber_g: 0,
    sugar_g: 0,
    sodium_mg: 0,
  };
  for (const item of items) {
    const scaled = scaleNutrients(item.food_item, item.servings);
    totals.calories = round1(totals.calories + scaled.calories);
    totals.protein_g = round1(totals.protein_g + scaled.protein_g);
    totals.carbs_g = round1(totals.carbs_g + scaled.carbs_g);
    totals.fat_g = round1(totals.fat_g + scaled.fat_g);
    totals.saturated_fat_g = round1(totals.saturated_fat_g + scaled.saturated_fat_g);
    totals.fiber_g = round1(totals.fiber_g + scaled.fiber_g);
    totals.sugar_g = round1(totals.sugar_g + scaled.sugar_g);
    totals.sodium_mg = round1(totals.sodium_mg + scaled.sodium_mg);
  }
  return totals;
}

function buildStarterSavedMeals(foods: FoodItem[], startId: number): { meals: SavedMeal[]; nextId: number } {
  const byName = new Map(foods.map((f) => [f.name, f]));
  const combos: {
    name: string;
    slot: MealSlot;
    source: SourceTag;
    notes: string;
    items: [string, number][];
  }[] = [
    {
      name: 'Morning Protein Breakfast',
      slot: 'Breakfast',
      source: 'Homemade',
      notes: 'Quick high-protein start to the day',
      items: [
        ['Boiled Egg', 2],
        ['Whole Wheat Bread', 2],
        ['Black Coffee (Unsweetened)', 1],
      ],
    },
    {
      name: 'Power Oats Bowl',
      slot: 'Breakfast',
      source: 'Homemade',
      notes: 'Oats + Whey + Banana + Almonds',
      items: [
        ['Rolled Oats (Dry)', 1],
        ['Whey Protein Isolate', 1],
        ['Banana (Medium)', 1],
        ['Almonds (Raw)', 0.5],
      ],
    },
    {
      name: 'Classic Dal Roti Lunch',
      slot: 'Lunch',
      source: 'Homemade',
      notes: 'Balanced home-cooked Indian thali',
      items: [
        ['Whole Wheat Roti (Chapati)', 2],
        ['Yellow Dal Tadka', 1],
        ['Mixed Vegetable Sabzi', 1],
        ['Plain Curd / Yogurt', 1],
      ],
    },
    {
      name: 'Evening Chai & Makhana',
      slot: 'Snacks',
      source: 'Homemade',
      notes: 'Light tea-time snack',
      items: [
        ['Masala Chai (With Milk & Sugar)', 1],
        ['Roasted Makhana (Fox Nuts)', 1],
      ],
    },
  ];

  let id = startId;
  const now = new Date().toISOString();
  const meals: SavedMeal[] = [];
  for (const c of combos) {
    const mealItems: SavedMealItem[] = [];
    for (const [fname, servings] of c.items) {
      const food = byName.get(fname);
      if (food) {
        mealItems.push({ id: id++, food_item_id: food.id, servings, food_item: food });
      }
    }
    if (mealItems.length > 0) {
      meals.push({
        id: id++,
        name: c.name,
        default_meal_slot: c.slot,
        default_source_tag: c.source,
        notes: c.notes,
        created_at: now,
        items: mealItems,
        totals: computeSavedMealTotals(mealItems),
      });
    }
  }
  return { meals, nextId: id };
}

async function seedInitialState(): Promise<OfflineState> {
  let foods: FoodItem[] = [];
  try {
    const resp = await fetch('/data/foods.json');
    if (resp.ok) {
      foods = (await resp.json()) as FoodItem[];
    }
  } catch {
    foods = [];
  }

  const maxFoodId = foods.reduce((m, f) => Math.max(m, f.id), 0);
  const { meals, nextId } = buildStarterSavedMeals(foods, maxFoodId + 1);
  const state: OfflineState = {
    foods,
    savedMeals: meals,
    mealLogs: [],
    waterLogs: [],
    weightLogs: [],
    target: {
      id: 1,
      preset_name: 'Maintenance',
      ...TARGET_PRESETS.Maintenance,
      updated_at: new Date().toISOString(),
    },
    nextId,
  };
  await persistState(state);
  return state;
}

export async function getOfflineState(): Promise<OfflineState> {
  if (cachedState) return cachedState;
  if (!initPromise) {
    initPromise = (async () => {
      const existing = await readStateFromIdb();
      if (existing && Array.isArray(existing.foods) && existing.foods.length > 0) {
        cachedState = existing;
        return existing;
      }
      return await seedInitialState();
    })();
  }
  return initPromise;
}

export async function fileToCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ''));
      img.onload = () => {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
