import Dexie, { type Table } from 'dexie';
import type { Nutrients } from './nutrients';

export const CATEGORIES = ['food', 'drink', 'meal', 'snack', 'supplement', 'recipe'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  food: 'Foods',
  drink: 'Drinks',
  meal: 'Meals',
  snack: 'Snacks',
  supplement: 'Supplements',
  recipe: 'Recipes',
};

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;
export type Meal = (typeof MEALS)[number];
export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snacks: 'Snacks',
};

export type Confidence = 'low' | 'medium' | 'high';

export interface ComponentItem {
  name: string;
  amount: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** One logged food/drink on a given day. `nutrients` are the final values (already multiplied). */
export interface Entry {
  id?: number;
  date: string; // YYYY-MM-DD (local)
  time: string; // HH:mm
  meal: Meal;
  name: string;
  category: Category;
  description: string; // what the user typed
  portion_description: string;
  items: ComponentItem[];
  multiplier: number;
  baseNutrients: Nutrients; // values for multiplier 1
  nutrients: Nutrients; // baseNutrients * multiplier (possibly hand-edited)
  confidence: Confidence;
  assumptions: string;
  savedItemId?: number;
  createdAt: number;
}

/** A library item. `nutrients` are per one serving / portion. */
export interface SavedItem {
  id?: number;
  name: string;
  category: Category;
  description: string;
  portion_description: string;
  items: ComponentItem[];
  nutrients: Nutrients;
  confidence: Confidence;
  assumptions: string;
  favorite: 0 | 1;
  useCount: number;
  lastUsedAt: number;
  createdAt: number;
  /** Recipes only: how many servings the whole batch yields. */
  recipeServings?: number;
}

export type Sex = 'male' | 'female';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type Goal = 'bulk' | 'cut' | 'maintain';

export interface TargetOverrides {
  calories?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
  fiber_g?: number;
  sugar_g?: number;
  sodium_mg?: number;
  water_ml?: number;
}

export interface Profile {
  id: 'me';
  heightCm: number;
  weightKg: number;
  age: number;
  sex: Sex;
  activity: Activity;
  goal: Goal;
  /** kg per week, signed (+ for bulk, - for cut). null = use default surplus/deficit. */
  rateKgPerWeek: number | null;
  notes: string;
  overrides: TargetOverrides;
}

export interface WeightEntry {
  date: string; // YYYY-MM-DD, primary key
  kg: number;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

class TrackerDB extends Dexie {
  entries!: Table<Entry, number>;
  savedItems!: Table<SavedItem, number>;
  profile!: Table<Profile, string>;
  weights!: Table<WeightEntry, string>;
  settings!: Table<SettingRow, string>;

  constructor() {
    super('ai-calorie-tracker');
    this.version(1).stores({
      entries: '++id, date, createdAt, savedItemId',
      savedItems: '++id, name, category, favorite, lastUsedAt, useCount',
      profile: 'id',
      weights: 'date',
      settings: 'key',
    });
  }
}

export const db = new TrackerDB();

export const DEFAULT_PROFILE: Profile = {
  id: 'me',
  heightCm: 180,
  weightKg: 80,
  age: 25,
  sex: 'male',
  activity: 'moderate',
  goal: 'maintain',
  rateKgPerWeek: null,
  notes: '',
  overrides: {},
};

export async function getProfile(): Promise<Profile> {
  return (await db.profile.get('me')) ?? DEFAULT_PROFILE;
}

// ---------- export / import ----------

export interface Backup {
  app: 'ai-calorie-tracker';
  version: 1;
  exportedAt: string;
  entries: Entry[];
  savedItems: SavedItem[];
  profile: Profile[];
  weights: WeightEntry[];
  settings: SettingRow[];
}

export async function exportAll(): Promise<Backup> {
  return {
    app: 'ai-calorie-tracker',
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: await db.entries.toArray(),
    savedItems: await db.savedItems.toArray(),
    profile: await db.profile.toArray(),
    weights: await db.weights.toArray(),
    settings: await db.settings.toArray(),
  };
}

/** mode 'replace' wipes local data first; 'merge' adds entries/items and overwrites profile/weights by key. */
export async function importAll(data: Backup, mode: 'replace' | 'merge'): Promise<void> {
  if (data?.app !== 'ai-calorie-tracker') throw new Error('This file is not an AI Calorie Tracker backup.');
  await db.transaction('rw', [db.entries, db.savedItems, db.profile, db.weights, db.settings], async () => {
    if (mode === 'replace') {
      await Promise.all([db.entries.clear(), db.savedItems.clear(), db.profile.clear(), db.weights.clear(), db.settings.clear()]);
      await db.entries.bulkPut(data.entries ?? []);
      await db.savedItems.bulkPut(data.savedItems ?? []);
    } else {
      // Merge: skip exact duplicates (same createdAt + name), give new ids otherwise.
      const existing = new Set((await db.entries.toArray()).map((e) => `${e.createdAt}|${e.name}`));
      const entries = (data.entries ?? []).filter((e) => !existing.has(`${e.createdAt}|${e.name}`)).map(({ id: _id, ...e }) => e);
      await db.entries.bulkAdd(entries as Entry[]);
      const existingItems = new Set((await db.savedItems.toArray()).map((s) => `${s.createdAt}|${s.name}`));
      const items = (data.savedItems ?? []).filter((s) => !existingItems.has(`${s.createdAt}|${s.name}`)).map(({ id: _id, ...s }) => s);
      await db.savedItems.bulkAdd(items as SavedItem[]);
    }
    await db.profile.bulkPut(data.profile ?? []);
    await db.weights.bulkPut(data.weights ?? []);
    await db.settings.bulkPut(data.settings ?? []);
  });
}
