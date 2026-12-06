import type { Activity, Goal, Profile, TargetOverrides } from './db';

export const ACTIVITY: Record<Activity, { label: string; factor: number; hint: string }> = {
  sedentary: { label: 'Sedentary', factor: 1.2, hint: 'desk job, little exercise' },
  light: { label: 'Light', factor: 1.375, hint: 'training 1–3×/week' },
  moderate: { label: 'Moderate', factor: 1.55, hint: 'training 3–5×/week' },
  active: { label: 'Active', factor: 1.725, hint: 'hard training 6–7×/week' },
  very_active: { label: 'Very active', factor: 1.9, hint: 'physical job + training' },
};

export const GOAL_LABEL: Record<Goal, string> = { bulk: 'Bulk', cut: 'Cut', maintain: 'Maintain' };

export const KCAL_PER_KG = 7700;
export const DEFAULT_SUGAR_LIMIT = 50;
export const DEFAULT_SODIUM_LIMIT = 2300;

export interface Targets {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number; // upper limit
  sodium_mg: number; // upper limit
  water_ml: number;
}

export interface TargetMath {
  bmr: number;
  activityFactor: number;
  tdee: number;
  goalAdjust: number;
  goalReason: string;
  proteinPerKg: number;
  fatPerKg: number;
  auto: Targets;
  final: Targets;
  overridden: Set<keyof Targets>;
}

/** Mifflin-St Jeor BMR -> TDEE -> goal adjustment -> macro split. Every value can be overridden. */
export function computeTargets(p: Profile, weightKg = p.weightKg): TargetMath {
  const w = weightKg || 0;
  const bmr = 10 * w + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
  const activityFactor = ACTIVITY[p.activity].factor;
  const tdee = bmr * activityFactor;

  let goalAdjust = 0;
  let goalReason = 'maintenance: no adjustment';
  if (p.goal !== 'maintain') {
    if (p.rateKgPerWeek !== null && p.rateKgPerWeek !== 0 && Number.isFinite(p.rateKgPerWeek)) {
      const rate = p.goal === 'bulk' ? Math.abs(p.rateKgPerWeek) : -Math.abs(p.rateKgPerWeek);
      goalAdjust = (rate * KCAL_PER_KG) / 7;
      goalReason = `${rate > 0 ? '+' : ''}${rate} kg/week × ${KCAL_PER_KG} kcal/kg ÷ 7`;
    } else if (p.goal === 'bulk') {
      goalAdjust = 300;
      goalReason = 'lean bulk default +300 kcal (range 250–400)';
    } else {
      goalAdjust = -450;
      goalReason = 'cut default −450 kcal (range 400–500)';
    }
  }

  const calories = Math.round(tdee + goalAdjust);
  const proteinPerKg = p.goal === 'cut' ? 2.2 : 2.0;
  const protein = Math.round(w * proteinPerKg);
  // Fat: at least 0.8 g/kg, and at least 25% of calories.
  const fatPerKg = 0.8;
  const fat = Math.round(Math.max(w * fatPerKg, (calories * 0.25) / 9));
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  const fiber = Math.round((calories / 1000) * 14);
  const water = Math.round(w * 35);

  const auto: Targets = {
    calories,
    protein_g: protein,
    carbs_g: carbs,
    fat_g: fat,
    fiber_g: fiber,
    sugar_g: DEFAULT_SUGAR_LIMIT,
    sodium_mg: DEFAULT_SODIUM_LIMIT,
    water_ml: water,
  };

  const overridden = new Set<keyof Targets>();
  const final = { ...auto };
  const o: TargetOverrides = p.overrides || {};
  (Object.keys(auto) as (keyof Targets)[]).forEach((k) => {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      final[k] = v;
      overridden.add(k);
    }
  });
  // If calories/protein/fat were overridden but carbs were not, carbs fill the remainder.
  if (!overridden.has('carbs_g') && (overridden.has('calories') || overridden.has('protein_g') || overridden.has('fat_g'))) {
    final.carbs_g = Math.max(0, Math.round((final.calories - final.protein_g * 4 - final.fat_g * 9) / 4));
  }

  return { bmr, activityFactor, tdee, goalAdjust, goalReason, proteinPerKg, fatPerKg, auto, final, overridden };
}
