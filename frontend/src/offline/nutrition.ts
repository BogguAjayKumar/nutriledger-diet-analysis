import type {
  FoodEstimateResponse,
  FoodItem,
  NutrientProfile,
  OpenFoodFactsItem,
  ParsedMealCandidate,
  ProfileTargetCalculation,
  UserProfileInput,
} from '../types';

const FOOD_GROUP_KEYWORDS: Record<string, string[]> = {
  'Protein & Dairy': [
    'egg', 'chicken', 'paneer', 'tofu', 'fish', 'salmon', 'tuna', 'mutton',
    'dal', 'lentil', 'rajma', 'chole', 'chickpea', 'curd', 'yogurt', 'milk',
    'cheese', 'whey', 'protein', 'soy', 'sprout', 'meat', 'prawn',
    'rogan', 'machher', 'jhol', 'vindaloo', 'chettinad', 'dalma', 'pork',
  ],
  'Grains & Breads': [
    'roti', 'chapati', 'paratha', 'naan', 'rice', 'biryani', 'pulao', 'oat',
    'bread', 'toast', 'idli', 'dosa', 'poha', 'upma', 'pasta', 'noodle',
    'quinoa', 'millets', 'bhakri', 'bajra', 'jowar', 'sabudana', 'cereal', 'muesli',
  ],
  Fruits: [
    'banana', 'apple', 'mango', 'orange', 'berry', 'berries', 'papaya',
    'watermelon', 'grape', 'guava', 'pomegranate', 'avocado', 'fruit',
  ],
  Vegetables: [
    'salad', 'broccoli', 'spinach', 'palak', 'bhindi', 'okra', 'carrot',
    'cucumber', 'tomato', 'potato', 'aloo', 'gobi', 'cauliflower', 'beans',
    'sabzi', 'veg', 'vegetable', 'mushroom', 'khar',
  ],
  Beverages: [
    'coffee', 'tea', 'chai', 'latte', 'juice', 'smoothie', 'shake',
    'buttermilk', 'chaas', 'lassi', 'cola', 'soda', 'drink', 'coconut water',
  ],
  'Oils & Fats': [
    'ghee', 'butter', 'oil', 'peanut butter', 'almond', 'walnut', 'cashew',
    'nuts', 'seeds', 'chia', 'flax', 'mayo', 'cream',
  ],
  'Snacks & Sweets': [
    'biscuit', 'cookie', 'cake', 'chocolate', 'ice cream', 'samosa', 'pakora',
    'chips', 'namkeen', 'gulab', 'laddu', 'jalebi', 'halwa', 'brownie',
    'pizza', 'burger', 'fries', 'maggi', 'pastry', 'donut', 'bar',
    'dhokla', 'rasgulla', 'bhutte',
  ],
};

const UNIT_WORDS = new Set([
  'cup', 'cups', 'bowl', 'bowls', 'piece', 'pieces', 'pc', 'pcs',
  'slice', 'slices', 'tbsp', 'tablespoon', 'tablespoons', 'tsp', 'teaspoon',
  'teaspoons', 'glass', 'glasses', 'plate', 'plates', 'scoop', 'scoops',
  'serving', 'servings', 'packet', 'pack', 'bar', 'handful', 'katori',
]);

const FRACTION_WORDS: Record<string, number> = {
  half: 0.5,
  quarter: 0.25,
  a: 1.0,
  an: 1.0,
  one: 1.0,
  two: 2.0,
  three: 3.0,
  four: 4.0,
  five: 5.0,
  six: 6.0,
};

const COMMON_ALIASES: Record<string, string> = {
  rice: 'Steamed White Rice',
  roti: 'Whole Wheat Roti (Chapati)',
  rotis: 'Whole Wheat Roti (Chapati)',
  chapati: 'Whole Wheat Roti (Chapati)',
  chapatis: 'Whole Wheat Roti (Chapati)',
  curd: 'Plain Curd / Yogurt',
  yogurt: 'Plain Curd / Yogurt',
  dal: 'Yellow Dal Tadka',
  chai: 'Masala Chai (With Milk & Sugar)',
  tea: 'Masala Chai (With Milk & Sugar)',
  coffee: 'Black Coffee (Unsweetened)',
  egg: 'Boiled Egg',
  eggs: 'Boiled Egg',
  idli: 'Idli (Steamed)',
  idlis: 'Idli (Steamed)',
  dosa: 'Masala Dosa',
  poha: 'Vegetable Poha',
  oats: 'Rolled Oats (Dry)',
  sabzi: 'Mixed Vegetable Sabzi',
  salad: 'Cucumber Tomato Kachumber Salad',
  milk: 'Toned Milk',
  'whole milk': 'Whole Milk',
  'skim milk': 'Skim Milk',
  'almond milk': 'Almond Milk (Unsweetened)',
  'soy milk': 'Soy Milk (Unsweetened)',
  ghee: 'Desi Ghee',
  momo: 'Momos',
  samosa: 'Samosa (1 Piece)',
  chana: 'Roasted Chana (Bengal Gram)',
  channa: 'Roasted Chana (Bengal Gram)',
  'roasted chana': 'Roasted Chana (Bengal Gram)',
  'roasted channa': 'Roasted Chana (Bengal Gram)',
  groundnut: 'Groundnuts / Peanuts (Roasted)',
  groundnuts: 'Groundnuts / Peanuts (Roasted)',
  peanut: 'Groundnuts / Peanuts (Roasted)',
  peanuts: 'Groundnuts / Peanuts (Roasted)',
  jaggery: 'Jaggery (Gud)',
  gud: 'Jaggery (Gud)',
  'peanut butter': 'Peanut Butter',
  banana: 'Banana (Medium)',
  bananas: 'Banana (Medium)',
  apple: 'Apple (Medium)',
  mango: 'Mango (Ripe)',
  orange: 'Orange (Medium)',
  'ice cream': 'Vanilla Ice Cream',
  'vanilla ice cream': 'Vanilla Ice Cream',
  'chocolate ice cream': 'Chocolate Ice Cream',
  kulfi: 'Kulfi (Malai / Mango)',
  chicken: 'Grilled Chicken Breast',
  salmon: 'Grilled Salmon',
  tuna: 'Tuna (Canned in Water)',
  prawns: 'Prawns / Shrimp (Cooked)',
  shrimp: 'Prawns / Shrimp (Cooked)',
  mutton: 'Mutton / Lamb Curry',
  pizza: 'Margherita Pizza (2 Slices)',
  burger: 'Chicken Burger',
  fries: 'French Fries (Medium)',
  popcorn: 'Air-Popped Popcorn',
  cola: 'Cola / Carbonated Soft Drink',
  coke: 'Cola / Carbonated Soft Drink',
  honey: 'Honey',
  sugar: 'Sugar (White/Brown)',
  dates: 'Dates (Khajoor)',
  date: 'Dates (Khajoor)',
  raisins: 'Raisins (Kishmish)',
  almonds: 'Almonds (Raw)',
  walnuts: 'Walnuts',
  cashews: 'Cashews (Kaju)',
  chia: 'Chia Seeds',
  flax: 'Flax Seeds (Alsi)',
};

const UNIT_GRAM_EQUIV: Record<string, number> = {
  g: 1.0,
  gm: 1.0,
  gms: 1.0,
  gram: 1.0,
  grams: 1.0,
  ml: 1.0,
  l: 1000.0,
  kg: 1000.0,
  tsp: 5.0,
  teaspoon: 5.0,
  teaspoons: 5.0,
  tbsp: 15.0,
  tablespoon: 15.0,
  tablespoons: 15.0,
  cup: 240.0,
  cups: 240.0,
  glass: 240.0,
  glasses: 240.0,
  bowl: 180.0,
  bowls: 180.0,
  katori: 150.0,
  handful: 30.0,
};

const SENTENCE_FILLER_RE =
  /^(?:(?:today|yesterday|this\s+morning|this\s+afternoon|this\s+evening|tonight|just|now|for\s+(?:breakfast|lunch|dinner|snacks?|brunch)|i\s+(?:have\s+)?(?:had|ate|eat|took|drank|consumed)|we\s+(?:had|ate)|had|ate|took|drank|some)\b[\s,:-]*)+/i;

export function round1(val: number | undefined | null): number {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function scaleNutrients(food: NutrientProfile, servings: number): NutrientProfile {
  return {
    calories: round1(food.calories * servings),
    protein_g: round1(food.protein_g * servings),
    carbs_g: round1(food.carbs_g * servings),
    fat_g: round1(food.fat_g * servings),
    saturated_fat_g: round1(food.saturated_fat_g * servings),
    fiber_g: round1(food.fiber_g * servings),
    sugar_g: round1(food.sugar_g * servings),
    sodium_mg: round1(food.sodium_mg * servings),
  };
}

export function autoCategorizeFoodGroup(foodName: string, explicitGroup?: string | null): string {
  if (explicitGroup && explicitGroup.trim()) return explicitGroup.trim();
  const lowered = foodName.toLowerCase();
  for (const [group, keywords] of Object.entries(FOOD_GROUP_KEYWORDS)) {
    if (keywords.some((kw) => lowered.includes(kw))) return group;
  }
  return 'Mixed Meals';
}

export function autoGenerateTags(params: {
  sourceTag: string;
  calories: number;
  proteinG: number;
  fatG: number;
  fiberG: number;
  sugarG: number;
  sodiumMg: number;
  existingTags?: string[] | null;
}): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  const addTag = (tag: string) => {
    const clean = tag.trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      tags.push(clean);
    }
  };
  for (const t of params.existingTags || []) addTag(t);
  addTag(params.sourceTag);

  if (params.proteinG >= 15 || (params.calories > 0 && (params.proteinG * 4) / params.calories >= 0.25)) {
    addTag('High Protein');
  }
  if (params.fiberG >= 5) addTag('High Fiber');
  if (params.sugarG >= 12) addTag('High Sugar');
  if (params.sodiumMg >= 500) addTag('High Sodium');
  if (params.fatG >= 18) addTag('High Fat');
  if (params.calories > 0 && params.calories <= 150) addTag('Light');
  return tags;
}

function stripSentenceFillers(text: string): string {
  return text.trim().replace(/[.!?]+$/, '').replace(SENTENCE_FILLER_RE, '').trim();
}

function diceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) || 0) + 1);
  }
  let hits = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const cnt = bigrams.get(bg) || 0;
    if (cnt > 0) {
      hits++;
      bigrams.set(bg, cnt - 1);
    }
  }
  return (2 * hits) / (a.length + b.length - 2);
}

function scoreFoodMatch(query: string, foodName: string): number {
  const q = query.toLowerCase().trim();
  const qSingular = q.length > 3 && q.endsWith('s') && !q.endsWith('ss') ? q.slice(0, -1) : q;
  const f = foodName.toLowerCase().trim();
  const fBase = f.replace(/\s*\([^)]*\)/g, '').trim();

  if (q in COMMON_ALIASES && foodName === COMMON_ALIASES[q]) return 0.99;
  if (q === f || q === fBase || qSingular === fBase) return 1.0;
  if (fBase.startsWith(q) || f.startsWith(q) || fBase.startsWith(qSingular)) {
    return 0.92 + 0.06 * (q.length / Math.max(fBase.length, 1));
  }
  if (fBase.includes(q) || fBase.includes(qSingular)) {
    return 0.85 + 0.06 * (q.length / Math.max(fBase.length, 1));
  }
  const qTokens = new Set(q.match(/[a-z0-9]+/g) || []);
  const fTokens = new Set(f.match(/[a-z0-9]+/g) || []);
  let inter = 0;
  for (const t of qTokens) if (fTokens.has(t)) inter++;
  const union = new Set([...qTokens, ...fTokens]).size;
  const overlap = inter / Math.max(union, 1);
  return 0.6 * overlap + 0.4 * diceSimilarity(q, f);
}

function bestFoodMatch(query: string, foods: FoodItem[]): [FoodItem | null, number] {
  let bestFood: FoodItem | null = null;
  let bestScore = 0;
  for (const food of foods) {
    let score = scoreFoodMatch(query, food.name);
    if (food.source === 'seed' || food.source === 'custom') score += 0.015;
    if (score > bestScore) {
      bestScore = score;
      bestFood = food;
    }
  }
  return [bestFood, bestScore];
}

function parseQtyAndUnit(spec: string): [number, string | null, number | null] {
  const s = spec.trim().toLowerCase();
  if (!s) return [1.0, null, null];
  if (UNIT_WORDS.has(s) || s in UNIT_GRAM_EQUIV) {
    return [1.0, s, UNIT_GRAM_EQUIV[s] ?? null];
  }
  const m = s.match(/^(\d+(?:\.\d+)?|\d+\/\d+|half|quarter|a|an|one|two|three|four|five|six)\s*([a-z]+)?$/);
  if (!m) return [1.0, null, null];

  const rawQty = m[1];
  const unit = m[2] || null;
  let qty: number;
  if (rawQty.includes('/')) {
    const [num, den] = rawQty.split('/');
    qty = Number(num) / Math.max(Number(den), 1.0);
  } else if (rawQty in FRACTION_WORDS) {
    qty = FRACTION_WORDS[rawQty];
  } else {
    qty = Number(rawQty);
  }

  if (unit && ['g', 'gm', 'gms', 'gram', 'grams', 'ml'].includes(unit)) return [qty, unit, qty];
  if (unit && ['l', 'kg'].includes(unit)) return [qty, unit, qty * 1000.0];
  if (unit && unit in UNIT_GRAM_EQUIV) return [qty, unit, qty * UNIT_GRAM_EQUIV[unit]];
  return [qty, unit, null];
}

export function parseMealText(text: string, foods: FoodItem[]): ParsedMealCandidate[] {
  const cleanedInput = stripSentenceFillers(text);
  const normalized = cleanedInput.replace(/\s+(?:and|\+|&|plus|also|then)\s+/gi, ', ');
  const rawSegments = normalized.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);

  const segments: string[] = [];
  for (const seg of rawSegments) {
    const segClean = stripSentenceFillers(seg);
    if (!segClean) continue;
    if (/\s+with\s+/i.test(segClean)) {
      const [, directScore] = bestFoodMatch(segClean, foods);
      if (directScore < 0.78) {
        const parts = segClean.split(/\s+with\s+/i).map((p) => p.trim()).filter(Boolean);
        segments.push(...parts);
        continue;
      }
    }
    segments.push(segClean);
  }

  const candidates: ParsedMealCandidate[] = [];
  for (const seg of segments) {
    let servings = 1.0;
    let specUnit: string | null = null;
    let gramsOverride: number | null = null;
    let working = stripSentenceFillers(seg);
    if (!working) continue;

    const parenMatch = working.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (parenMatch) {
      working = parenMatch[1].trim();
      [servings, specUnit, gramsOverride] = parseQtyAndUnit(parenMatch[2]);
    } else {
      const gramMatch = working.match(
        /^(\d+(?:\.\d+)?)\s*(g|gm|gms|grams|ml|tsp|tbsp|cup|cups|bowl|bowls|glass|glasses|handful)\b\s*(?:of\s+)?(.+)$/i
      );
      if (gramMatch) {
        const qtyVal = Number(gramMatch[1]);
        specUnit = gramMatch[2].toLowerCase();
        working = gramMatch[3].trim();
        servings = qtyVal;
        if (specUnit in UNIT_GRAM_EQUIV) gramsOverride = qtyVal * UNIT_GRAM_EQUIV[specUnit];
      } else {
        const spaceIdx = working.search(/\s+/);
        const first = spaceIdx > 0 ? working.slice(0, spaceIdx) : '';
        const restAfterFirst = spaceIdx > 0 ? working.slice(spaceIdx).trim() : '';
        if (first && UNIT_WORDS.has(first.toLowerCase()) && restAfterFirst) {
          specUnit = first.toLowerCase();
          servings = 1.0;
          gramsOverride = UNIT_GRAM_EQUIV[specUnit] ?? null;
          working = restAfterFirst;
        } else {
          const qtyMatch = working.match(
            /^(\d+(?:\.\d+)?|\d+\/\d+|half|quarter|a|an|one|two|three|four|five|six)\b\s*(.*)$/i
          );
          if (qtyMatch) {
            const rawQty = qtyMatch[1].toLowerCase();
            let rest = qtyMatch[2].trim();
            if (rawQty.includes('/')) {
              const [num, den] = rawQty.split('/');
              servings = Number(num) / Math.max(Number(den), 1.0);
            } else if (rawQty in FRACTION_WORDS) {
              servings = FRACTION_WORDS[rawQty];
            } else {
              servings = Number(rawQty);
            }
            const restSpace = rest.search(/\s+/);
            if (restSpace > 0) {
              const unitCand = rest.slice(0, restSpace).toLowerCase();
              const tail = rest.slice(restSpace).trim();
              if (UNIT_WORDS.has(unitCand) && tail) {
                specUnit = unitCand;
                gramsOverride = specUnit in UNIT_GRAM_EQUIV ? servings * UNIT_GRAM_EQUIV[specUnit] : null;
                rest = tail.toLowerCase().startsWith('of ') ? tail.slice(3).trim() : tail;
              }
            }
            working = rest || seg;
          }
        }
      }
    }

    const [bestFood, bestScore] = bestFoodMatch(working, foods);
    if (bestFood && bestScore >= 0.42) {
      let effServings = servings;
      const unitMatches =
        specUnit &&
        specUnit.replace(/s$/, '') === bestFood.serving_unit.toLowerCase().replace(/s$/, '');
      if (!unitMatches && gramsOverride !== null && bestFood.serving_grams > 0) {
        effServings = round2(gramsOverride / bestFood.serving_grams);
      }
      const scaled = scaleNutrients(bestFood, effServings);
      candidates.push({
        raw_segment: seg,
        matched_food_id: bestFood.id,
        food_name: bestFood.name,
        servings: round2(effServings),
        serving_unit: bestFood.serving_unit,
        food_group: bestFood.category,
        ...scaled,
        confidence: bestScore >= 0.85 ? 'exact' : 'fuzzy',
      });
    } else {
      const foodGroup = autoCategorizeFoodGroup(working);
      const estServings = gramsOverride ? round2(gramsOverride / 100.0) : servings;
      const title = working.replace(/\b\w/g, (ch) => ch.toUpperCase());
      candidates.push({
        raw_segment: seg,
        matched_food_id: null,
        food_name: title,
        servings: estServings,
        serving_unit: gramsOverride ? '100g' : 'serving',
        food_group: foodGroup,
        calories: round1(180 * estServings),
        protein_g: round1(6 * estServings),
        carbs_g: round1(22 * estServings),
        fat_g: round1(7 * estServings),
        saturated_fat_g: round1(2 * estServings),
        fiber_g: round1(2.5 * estServings),
        sugar_g: round1(3 * estServings),
        sodium_mg: round1(180 * estServings),
        confidence: 'estimated',
      });
    }
  }
  return candidates;
}

export function generateFoodOutcome(params: NutrientProfile & { category?: string }): string {
  const highlights: string[] = [];
  const notes: string[] = [];
  const category = params.category || 'Mixed Meals';

  if (params.protein_g >= 20) highlights.push(`High-Protein (${params.protein_g.toFixed(0)}g)`);
  else if (params.protein_g >= 10) highlights.push(`Good Protein (${params.protein_g.toFixed(0)}g)`);

  if (params.fiber_g >= 6) highlights.push(`High-Fiber (${params.fiber_g.toFixed(0)}g)`);
  else if (params.fiber_g >= 3) highlights.push('Steady Fiber');

  if (params.calories >= 550) highlights.push('Energy-Dense Fuel');
  else if (params.calories > 0 && params.calories <= 150) highlights.push('Light & Low-Calorie');

  if (params.fat_g >= 20 && params.saturated_fat_g >= 8) notes.push('rich in dairy/saturated fat');
  else if (params.fat_g >= 18) notes.push('rich in healthy/dietary fats');
  else if (params.fat_g <= 3 && params.calories > 0) notes.push('very low fat');

  if (params.sugar_g >= 22) notes.push(`high sugar (${params.sugar_g.toFixed(0)}g — fast energy boost)`);
  else if (params.sugar_g >= 12) notes.push('moderate natural/added sugars');

  if (params.sodium_mg >= 650) notes.push('high sodium');

  let fit: string;
  if (params.protein_g >= 18 && params.calories >= 450) {
    fit = 'great for muscle gain or post-workout recovery';
  } else if (params.protein_g >= 12 && params.calories <= 380 && params.sugar_g < 12) {
    fit = 'ideal for fat loss & lasting fullness';
  } else if (params.fiber_g >= 5 && params.sugar_g < 15) {
    fit = 'supports gut health & steady blood sugar';
  } else if (params.sugar_g >= 20 && params.protein_g < 8) {
    fit = 'best as a portioned sweet treat or quick energy';
  } else {
    fit = `balanced ${category.toLowerCase()} choice for daily nutrition`;
  }

  const headline = highlights.length > 0 ? highlights.join(' & ') : 'Everyday Nutrition';
  const joined = [...notes, fit].join(', ');
  return `${headline} • ${joined.charAt(0).toUpperCase() + joined.slice(1)}`;
}

export function estimateCustomFood(params: {
  name: string;
  ingredientsText: string;
  foods: FoodItem[];
  explicitCategory?: string;
}): FoodEstimateResponse {
  const sourceText = params.ingredientsText.trim() || params.name.trim();
  const breakdown = sourceText ? parseMealText(sourceText, params.foods) : [];
  const foodById = new Map(params.foods.map((f) => [f.id, f]));

  const sumField = (key: keyof NutrientProfile) =>
    round1(breakdown.reduce((acc, b) => acc + b[key], 0));

  let servingGrams = 0;
  for (const b of breakdown) {
    const matched = b.matched_food_id ? foodById.get(b.matched_food_id) : undefined;
    servingGrams += b.servings * (matched ? matched.serving_grams : 100.0);
  }
  servingGrams = servingGrams > 0 ? round1(servingGrams) : 100.0;

  const totals: NutrientProfile = {
    calories: sumField('calories'),
    protein_g: sumField('protein_g'),
    carbs_g: sumField('carbs_g'),
    fat_g: sumField('fat_g'),
    saturated_fat_g: sumField('saturated_fat_g'),
    fiber_g: sumField('fiber_g'),
    sugar_g: sumField('sugar_g'),
    sodium_mg: sumField('sodium_mg'),
  };
  const category = autoCategorizeFoodGroup(params.name || sourceText, params.explicitCategory);
  return {
    ...totals,
    serving_grams: servingGrams,
    category,
    food_outcome: generateFoodOutcome({ ...totals, category }),
    breakdown,
  };
}

export async function searchOpenFoodFactsWeb(query: string, limit = 15): Promise<OpenFoodFactsItem[]> {
  const qs = new URLSearchParams({
    search_terms: query,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: String(limit),
    fields: 'product_name,brands,nutriments,categories_tags',
  });
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?${qs.toString()}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return [];
    const data = await resp.json();
    const results: OpenFoodFactsItem[] = [];
    for (const prod of data?.products || []) {
      const name = String(prod?.product_name || '').trim();
      if (!name) continue;
      const nutr = prod?.nutriments || {};
      let kcal = Number(nutr['energy-kcal_100g'] ?? nutr['energy-kcal'] ?? 0);
      if (kcal <= 0 && nutr.energy_100g) kcal = Number(nutr.energy_100g) / 4.184;
      const cat = autoCategorizeFoodGroup(name);
      const profile: NutrientProfile = {
        calories: round1(kcal),
        protein_g: round1(nutr.proteins_100g),
        carbs_g: round1(nutr.carbohydrates_100g),
        fat_g: round1(nutr.fat_100g),
        saturated_fat_g: round1(nutr['saturated-fat_100g']),
        fiber_g: round1(nutr.fiber_100g),
        sugar_g: round1(nutr.sugars_100g),
        sodium_mg: round1(Number(nutr.sodium_100g || 0) * 1000),
      };
      results.push({
        name: name.slice(0, 160),
        brand: prod.brands || null,
        category: cat,
        serving_unit: '100g',
        serving_grams: 100,
        source: 'openfoodfacts',
        ...profile,
        food_outcome: generateFoodOutcome({ ...profile, category: cat }),
      });
    }
    return results;
  } catch {
    return [];
  }
}

const ACTIVITY_MULTIPLIERS: Record<string, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
};

export function calculateTargetsFromProfile(input: UserProfileInput): ProfileTargetCalculation {
  const { age, height_cm, weight_kg, sex, activity_level, goal_type } = input;
  const heightM = Math.max(height_cm / 100, 0.8);
  const bmi = round1(weight_kg / (heightM * heightM));
  const bmi_category =
    bmi < 18.5
      ? 'Underweight'
      : bmi < 25.0
        ? 'Healthy Weight'
        : bmi < 30.0
          ? 'Overweight'
          : 'Obese';

  const healthy_weight_min_kg = round1(18.5 * heightM * heightM);
  const healthy_weight_max_kg = round1(24.9 * heightM * heightM);

  const sexOffset = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
  const bmr = Math.max(Math.round(10 * weight_kg + 6.25 * height_cm - 5 * age + sexOffset), 900);
  const mult = ACTIVITY_MULTIPLIERS[activity_level] ?? 1.375;
  const tdee = Math.round(bmr * mult);

  let safeFloor = sex === 'male' ? 1400 : sex === 'female' ? 1200 : 1300;
  if (age < 18) safeFloor = Math.max(safeFloor, 1500);

  const minimum_calories =
    bmi < 18.5 ? Math.max(safeFloor, tdee) : Math.max(safeFloor, Math.min(tdee, Math.max(bmr, tdee - 400)));

  let targetCalories = minimum_calories;
  let presetName = 'Personal Minimum';
  if (goal_type === 'maintenance') {
    targetCalories = Math.max(safeFloor, tdee);
    presetName = 'Personal Maintenance';
  } else if (goal_type === 'muscle_gain') {
    targetCalories = Math.max(safeFloor, tdee + 300);
    presetName = 'Personal Muscle Gain';
  }

  const refWeight =
    bmi > 27.0
      ? Math.min(weight_kg, healthy_weight_max_kg + 0.25 * (weight_kg - healthy_weight_max_kg))
      : weight_kg;

  let proteinFactor = goal_type === 'muscle_gain' ? 1.45 : goal_type === 'minimum' ? 1.15 : 1.0;
  if (age >= 50) proteinFactor = Math.max(proteinFactor, 1.15);
  const protein_g = Math.round(Math.max(45, refWeight * proteinFactor));

  const fat_g = Math.round(Math.max(40, (targetCalories * 0.28) / 9));
  const saturated_fat_g = Math.round(Math.max(12, (targetCalories * 0.09) / 9));
  const remainingCal = Math.max(targetCalories - protein_g * 4 - fat_g * 9, 360);
  const carbs_g = Math.round(Math.max(90, remainingCal / 4));

  let baseFiber = sex === 'male' ? 30 : sex === 'female' ? 25 : 28;
  if (age >= 50) baseFiber = Math.max(22, baseFiber - 2);
  const fiber_g = Math.round(Math.max(baseFiber, (targetCalories / 1000) * 14));
  const sugar_g = Math.round(Math.min(50, Math.max(22, (targetCalories * 0.08) / 4)));
  const sodium_mg = age >= 51 ? 2000 : 2300;
  const water_ml = Math.round(Math.max(1800, Math.min(4200, weight_kg * 35)) / 50) * 50;

  return {
    bmi,
    bmi_category,
    healthy_weight_min_kg,
    healthy_weight_max_kg,
    bmr_calories: bmr,
    tdee_calories: tdee,
    minimum_calories,
    recommended_target: {
      preset_name: presetName,
      calories: targetCalories,
      protein_g,
      carbs_g,
      fat_g,
      saturated_fat_g,
      fiber_g,
      sugar_g,
      sodium_mg,
      water_ml,
    },
    explanation: [
      `Age (${age} yrs), Height (${height_cm.toFixed(0)} cm), and Weight (${weight_kg.toFixed(1)} kg) give a BMI of ${bmi} (${bmi_category}; healthy range ${healthy_weight_min_kg}–${healthy_weight_max_kg} kg).`,
      `Resting BMR is ${bmr} kcal/day and estimated daily maintenance (TDEE) is ${tdee} kcal/day.`,
      `Minimum safe target matching all 3 factors is ${minimum_calories} kcal/day, with at least ${protein_g}g protein, ${fiber_g}g fiber, and ${water_ml} ml water.`,
    ],
  };
}
