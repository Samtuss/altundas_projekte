// Single source of truth for every nutrient field the app tracks.

export const MACRO_KEYS = [
  'calories',
  'protein_g',
  'carbs_g',
  'fat_g',
  'fiber_g',
  'sugar_g',
  'saturated_fat_g',
] as const;

export const MICRO_KEYS = [
  'sodium_mg',
  'potassium_mg',
  'calcium_mg',
  'iron_mg',
  'magnesium_mg',
  'vitamin_c_mg',
  'vitamin_d_ug',
  'vitamin_b12_ug',
  'caffeine_mg',
  'alcohol_g',
  'water_ml',
] as const;

export const NUTRIENT_KEYS = [...MACRO_KEYS, ...MICRO_KEYS] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
export type Nutrients = Record<NutrientKey, number>;

export const NUTRIENT_META: Record<NutrientKey, { label: string; unit: string; decimals: number }> = {
  calories: { label: 'Calories', unit: 'kcal', decimals: 0 },
  protein_g: { label: 'Protein', unit: 'g', decimals: 0 },
  carbs_g: { label: 'Carbs', unit: 'g', decimals: 0 },
  fat_g: { label: 'Fat', unit: 'g', decimals: 0 },
  fiber_g: { label: 'Fiber', unit: 'g', decimals: 1 },
  sugar_g: { label: 'Sugar', unit: 'g', decimals: 0 },
  saturated_fat_g: { label: 'Saturated fat', unit: 'g', decimals: 1 },
  sodium_mg: { label: 'Sodium', unit: 'mg', decimals: 0 },
  potassium_mg: { label: 'Potassium', unit: 'mg', decimals: 0 },
  calcium_mg: { label: 'Calcium', unit: 'mg', decimals: 0 },
  iron_mg: { label: 'Iron', unit: 'mg', decimals: 1 },
  magnesium_mg: { label: 'Magnesium', unit: 'mg', decimals: 0 },
  vitamin_c_mg: { label: 'Vitamin C', unit: 'mg', decimals: 0 },
  vitamin_d_ug: { label: 'Vitamin D', unit: 'µg', decimals: 1 },
  vitamin_b12_ug: { label: 'Vitamin B12', unit: 'µg', decimals: 1 },
  caffeine_mg: { label: 'Caffeine', unit: 'mg', decimals: 0 },
  alcohol_g: { label: 'Alcohol', unit: 'g', decimals: 1 },
  water_ml: { label: 'Water / fluids', unit: 'ml', decimals: 0 },
};

export function emptyNutrients(): Nutrients {
  return Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Nutrients;
}

export function normalizeNutrients(input: Partial<Record<string, unknown>> | undefined): Nutrients {
  const out = emptyNutrients();
  if (!input) return out;
  for (const k of NUTRIENT_KEYS) {
    const v = Number(input[k]);
    out[k] = Number.isFinite(v) && v > 0 ? v : 0;
  }
  return out;
}

export function scaleNutrients(n: Nutrients, factor: number): Nutrients {
  const out = emptyNutrients();
  for (const k of NUTRIENT_KEYS) out[k] = round(n[k] * factor, 2);
  return out;
}

export function addNutrients(a: Nutrients, b: Nutrients): Nutrients {
  const out = emptyNutrients();
  for (const k of NUTRIENT_KEYS) out[k] = (a[k] || 0) + (b[k] || 0);
  return out;
}

export function sumNutrients(list: Nutrients[]): Nutrients {
  return list.reduce(addNutrients, emptyNutrients());
}

export function round(v: number, decimals = 0): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export function fmt(key: NutrientKey, v: number): string {
  return round(v, NUTRIENT_META[key].decimals).toLocaleString(undefined, {
    maximumFractionDigits: NUTRIENT_META[key].decimals,
  });
}

export function fmtN(v: number, decimals = 0): string {
  return round(v, decimals).toLocaleString(undefined, { maximumFractionDigits: decimals });
}
