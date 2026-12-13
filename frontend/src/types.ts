export type MealSlot = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snacks';
export type SourceTag = 'Homemade' | 'Eating Out' | 'Packaged';

export interface NutrientProfile {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  saturated_fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
}

export interface FoodItem extends NutrientProfile {
  id: number;
  name: string;
  brand: string | null;
  category: string;
  region: string;
  key_ingredients: string | null;
  food_outcome: string | null;
  serving_unit: string;
  serving_grams: number;
  source: string;
  is_favorite: boolean;
  created_at: string;
}

export interface OpenFoodFactsItem extends NutrientProfile {
  name: string;
  brand: string | null;
  category: string;
  serving_unit: string;
  serving_grams: number;
  source: string;
  key_ingredients?: string | null;
  food_outcome?: string | null;
  countries?: string | null;
}

export interface FoodDatasetStats {
  total_foods: number;
  by_source: Record<string, number>;
  openfoodfacts_local_total: number;
}

export interface SavedMealItem {
  id: number;
  food_item_id: number;
  servings: number;
  food_item: FoodItem;
}

export interface SavedMeal {
  id: number;
  name: string;
  default_meal_slot: MealSlot;
  default_source_tag: SourceTag;
  notes: string | null;
  created_at: string;
  items: SavedMealItem[];
  totals: NutrientProfile;
}

export interface MealLog extends NutrientProfile {
  id: number;
  log_date: string;
  meal_slot: MealSlot;
  food_name: string;
  food_item_id: number | null;
  servings: number;
  serving_unit: string;
  source_tag: SourceTag;
  food_group: string;
  tags: string[];
  notes: string | null;
  photo_url: string | null;
  created_at: string;
}

export interface ParsedMealCandidate extends NutrientProfile {
  raw_segment: string;
  matched_food_id: number | null;
  food_name: string;
  servings: number;
  serving_unit: string;
  food_group: string;
  confidence: 'exact' | 'fuzzy' | 'estimated';
}

export interface FoodEstimateResponse extends NutrientProfile {
  serving_grams: number;
  category: string;
  food_outcome: string;
  breakdown: ParsedMealCandidate[];
}

export interface DailyTarget extends NutrientProfile {
  id: number;
  preset_name: string;
  water_ml: number;
  updated_at: string;
}

export interface BudgetProgress {
  metric: string;
  label: string;
  unit: string;
  consumed: number;
  target: number;
  remaining: number;
  percent: number;
  mode: 'limit' | 'goal';
  status: 'on_track' | 'warning' | 'over' | 'achieved' | 'low';
}

export interface BudgetAlert {
  severity: 'info' | 'warning' | 'danger' | 'success';
  title: string;
  message: string;
}

export interface MealSlotSummary {
  meal_slot: MealSlot;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  entries_count: number;
}

export interface DailyTrendPoint extends NutrientProfile {
  log_date: string;
  water_ml: number;
  weight_kg: number | null;
}

export interface WeightLog {
  id: number;
  log_date: string;
  weight_kg: number;
  notes: string | null;
  created_at: string;
}

export interface DashboardSummary {
  log_date: string;
  totals: NutrientProfile;
  water_ml: number;
  target: DailyTarget;
  budgets: BudgetProgress[];
  alerts: BudgetAlert[];
  meal_slots: MealSlotSummary[];
  weekly_trend: DailyTrendPoint[];
  recent_logs: MealLog[];
  latest_weight: WeightLog | null;
}

export interface CategoryBreakdown {
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  entries_count: number;
  percent_calories: number;
}

export interface TopFoodContributor {
  food_name: string;
  food_group: string;
  times_logged: number;
  total_calories: number;
  total_fat_g: number;
  total_protein_g: number;
  total_sugar_g: number;
}

export interface AnalyticsReport {
  start_date: string;
  end_date: string;
  days_logged: number;
  total_entries: number;
  averages: NutrientProfile;
  average_water_ml: number;
  daily_series: DailyTrendPoint[];
  by_source: CategoryBreakdown[];
  by_food_group: CategoryBreakdown[];
  by_meal_slot: CategoryBreakdown[];
  top_calorie_foods: TopFoodContributor[];
  top_fat_foods: TopFoodContributor[];
  insights: BudgetAlert[];
}

export type SexType = 'unspecified' | 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active';
export type GoalType = 'minimum' | 'maintenance' | 'muscle_gain';

export interface UserProfileInput {
  age: number;
  height_cm: number;
  weight_kg: number;
  sex: SexType;
  activity_level: ActivityLevel;
  goal_type: GoalType;
  apply_target?: boolean;
}

export interface UserProfile {
  id: number;
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  sex: SexType;
  activity_level: ActivityLevel;
  goal_type: GoalType;
  updated_at: string;
}

export interface ProfileTargetCalculation {
  bmi: number;
  bmi_category: string;
  healthy_weight_min_kg: number;
  healthy_weight_max_kg: number;
  bmr_calories: number;
  tdee_calories: number;
  minimum_calories: number;
  recommended_target: Omit<DailyTarget, 'id' | 'updated_at'>;
  explanation: string[];
}

export interface UserProfileResponse {
  profile: UserProfile;
  is_configured: boolean;
  calculation: ProfileTargetCalculation | null;
  applied_target: DailyTarget | null;
}

export interface PhotoFoodCandidate extends NutrientProfile {
  matched_food_id: number | null;
  food_name: string;
  category: string;
  region: string;
  servings: number;
  serving_unit: string;
  confidence_score: number;
  match_reason: string;
  food_outcome: string | null;
}

export interface PhotoIdentifyResponse {
  photo_url: string;
  method: 'gemini_vision' | 'openai_vision' | 'local_visual';
  visual_summary: string;
  detected_tags: string[];
  candidates: PhotoFoodCandidate[];
}
