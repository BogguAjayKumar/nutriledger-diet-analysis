import type { FoodItem, PhotoFoodCandidate, PhotoIdentifyResponse } from '../types';
import { parseMealText, round1 } from './nutrition';

const VISUAL_COLOR_FOOD_HINTS: Record<string, string[]> = {
  curry_orange_red: [
    'butter chicken', 'paneer', 'tikka', 'dal makhani', 'rajma', 'chole',
    'pav bhaji', 'sambar', 'curry', 'masala', 'rogan josh', 'tandoori', 'biryani',
  ],
  golden_fried_bread: [
    'roti', 'chapati', 'paratha', 'naan', 'dosa', 'samosa', 'poha', 'puri',
    'jalebi', 'pakora', 'bhature', 'oats', 'bread', 'toast', 'omelette', 'khichdi',
  ],
  green_leafy: [
    'palak', 'spinach', 'salad', 'saag', 'chutney', 'okra', 'bhindi',
    'cucumber', 'avocado', 'vegetable', 'sabzi', 'pesto', 'sprout',
  ],
  white_cream_grain: [
    'rice', 'idli', 'curd', 'yogurt', 'milk', 'lassi', 'rasgulla',
    'boiled egg', 'egg', 'upma', 'paneer', 'tofu', 'coconut',
  ],
  dark_beverage_sweet: [
    'chai', 'coffee', 'tea', 'gulab jamun', 'chocolate', 'brownie',
    'rajma', 'black', 'dal', 'mutton',
  ],
};

interface VisualFeatures {
  curry_orange_red: number;
  golden_fried_bread: number;
  green_leafy: number;
  white_cream_grain: number;
  dark_beverage_sweet: number;
  quadrant_diversity: number;
}

async function extractCanvasFeatures(dataUrl: string): Promise<VisualFeatures> {
  const fallback: VisualFeatures = {
    curry_orange_red: 0.2,
    golden_fried_bread: 0.25,
    green_leafy: 0.1,
    white_cream_grain: 0.2,
    dark_beverage_sweet: 0.1,
    quadrant_diversity: 0.3,
  };
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(fallback);
    img.onload = () => {
      try {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const total = size * size;
        let curry = 0;
        let golden = 0;
        let green = 0;
        let white = 0;
        let dark = 0;
        const qSums = [
          [0, 0, 0, 0],
          [0, 0, 0, 0],
          [0, 0, 0, 0],
          [0, 0, 0, 0],
        ];
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const bright = (r + g + b) / 3;
            if (r > 135 && r > g + 18 && g >= b - 10 && b < 140) curry++;
            if (r > 140 && g > 105 && b < 130 && Math.abs(r - g) < 65 && r >= b + 20) golden++;
            if (g > r + 10 && g > b + 8 && g > 60) green++;
            if (bright > 185 && Math.max(Math.abs(r - g), Math.abs(g - b)) < 32) white++;
            if (bright < 68) dark++;
            const qi = (y >= size / 2 ? 2 : 0) + (x >= size / 2 ? 1 : 0);
            qSums[qi][0] += r;
            qSums[qi][1] += g;
            qSums[qi][2] += b;
            qSums[qi][3] += 1;
          }
        }
        const qMeans = qSums.map((q) => [q[0] / q[3], q[1] / q[3], q[2] / q[3]]);
        const avg = [0, 1, 2].map((c) => qMeans.reduce((s, m) => s + m[c], 0) / 4);
        const stdMean =
          [0, 1, 2].reduce(
            (s, c) => s + Math.sqrt(qMeans.reduce((acc, m) => acc + (m[c] - avg[c]) ** 2, 0) / 4),
            0
          ) / 3;
        resolve({
          curry_orange_red: curry / total,
          golden_fried_bread: golden / total,
          green_leafy: green / total,
          white_cream_grain: white / total,
          dark_beverage_sweet: dark / total,
          quadrant_diversity: Math.min(1, stdMean / 60),
        });
      } catch {
        resolve(fallback);
      }
    };
    img.src = dataUrl;
  });
}

function foodToCandidate(
  food: FoodItem,
  score: number,
  reason: string,
  servings = 1
): PhotoFoodCandidate {
  return {
    matched_food_id: food.id,
    food_name: food.name,
    category: food.category,
    region: food.region,
    servings,
    serving_unit: food.serving_unit,
    calories: round1(food.calories * servings),
    protein_g: round1(food.protein_g * servings),
    carbs_g: round1(food.carbs_g * servings),
    fat_g: round1(food.fat_g * servings),
    saturated_fat_g: round1(food.saturated_fat_g * servings),
    fiber_g: round1(food.fiber_g * servings),
    sugar_g: round1(food.sugar_g * servings),
    sodium_mg: round1(food.sodium_mg * servings),
    confidence_score: Math.max(15, Math.min(98, score)),
    match_reason: reason,
    food_outcome: food.food_outcome,
  };
}

export async function identifyFoodPhotoOffline(params: {
  dataUrl: string;
  filename: string;
  foods: FoodItem[];
  hint?: string;
}): Promise<PhotoIdentifyResponse> {
  const { dataUrl, filename, foods, hint = '' } = params;
  const features = await extractCanvasFeatures(dataUrl);

  const detectedTags: string[] = [];
  if (features.curry_orange_red >= 0.14) detectedTags.push('Curry / Gravy Tones');
  if (features.golden_fried_bread >= 0.16) detectedTags.push('Golden Bread / Grain');
  if (features.green_leafy >= 0.09) detectedTags.push('Greens / Salad / Herbs');
  if (features.white_cream_grain >= 0.18) detectedTags.push('Rice / Dairy / Idli Tones');
  if (features.dark_beverage_sweet >= 0.22) detectedTags.push('Roasted / Chai / Dark Tones');
  if (features.quadrant_diversity >= 0.35) detectedTags.push('Multi-Item Plate');
  if (detectedTags.length === 0) detectedTags.push('Balanced Plate Tones');

  const ignore = new Set([
    'img', 'image', 'photo', 'pic', 'picture', 'meal', 'food', 'dsc', 'pxl', 'screenshot', 'whatsapp', 'jpeg', 'jpg', 'png',
  ]);
  const stem = filename.replace(/\.[^.]+$/, '').toLowerCase();
  const fnTokens = stem.split(/[^a-z]+/).filter((t) => t.length >= 3 && !ignore.has(t));
  const hintTokens = hint
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const candidates: PhotoFoodCandidate[] = [];
  const usedIds = new Set<number>();
  const byId = new Map(foods.map((f) => [f.id, f]));

  if (hint.trim()) {
    const parsed = parseMealText(hint.trim(), foods);
    for (const p of parsed) {
      const f = p.matched_food_id ? byId.get(p.matched_food_id) : undefined;
      if (f && !usedIds.has(f.id)) {
        usedIds.add(f.id);
        candidates.push(
          foodToCandidate(
            f,
            p.confidence === 'exact' ? 92 : 78,
            `Matched from photo hint: '${p.raw_segment}'`,
            p.servings
          )
        );
      }
    }
  }

  const scored: { score: number; food: FoodItem; reason: string }[] = [];
  for (const f of foods) {
    if (usedIds.has(f.id)) continue;
    const hay = `${f.name} ${f.category} ${f.region} ${f.key_ingredients || ''}`.toLowerCase();
    let score = 0;
    const reasons: string[] = [];

    const fnHits = fnTokens.filter((t) => hay.includes(t));
    if (fnHits.length > 0) {
      score += 48 + 12 * fnHits.length;
      reasons.push(`Photo name (${fnHits.join(', ')})`);
    }

    const hHits = hintTokens.filter((t) => hay.includes(t));
    if (hHits.length > 0) {
      score += 36 + 10 * hHits.length;
      reasons.push(`Hint (${hHits.join(', ')})`);
    }

    let visualBoost = 0;
    let visualLabel = '';
    for (const [bucket, words] of Object.entries(VISUAL_COLOR_FOOD_HINTS)) {
      const weight = features[bucket as keyof VisualFeatures] ?? 0;
      if (weight >= 0.08 && words.some((w) => hay.includes(w))) {
        const bScore = weight * 85;
        if (bScore > visualBoost) {
          visualBoost = bScore;
          visualLabel = bucket.replace(/_/g, ' ');
        }
      }
    }
    if (visualBoost > 0) {
      score += visualBoost;
      reasons.push(`Visual match (${visualLabel})`);
    }

    if (f.source === 'seed') score += 6;
    else if (f.source === 'indian_1014') score += 3;
    if (f.is_favorite) score += 5;

    if (score >= 14) {
      scored.push({ score, food: f, reason: reasons.join(' + ') || 'Visual plate profile' });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  for (const item of scored.slice(0, Math.max(0, 8 - candidates.length))) {
    candidates.push(
      foodToCandidate(
        item.food,
        Math.min(89, Math.max(35, Math.round(item.score))),
        item.reason,
        1
      )
    );
  }

  if (candidates.length === 0) {
    for (const f of foods.slice(0, 6)) {
      candidates.push(foodToCandidate(f, 40, 'Popular catalog dish', 1));
    }
  }

  return {
    photo_url: dataUrl,
    method: 'local_visual',
    visual_summary: `Visual plate scan detected ${detectedTags
      .slice(0, 3)
      .map((t) => t.toLowerCase())
      .join(', ')}. Select the matching dish(es) below or add a quick hint to refine.`,
    detected_tags: detectedTags,
    candidates,
  };
}
