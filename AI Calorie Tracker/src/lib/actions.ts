import { db, type Category, type ComponentItem, type Confidence, type Entry, type Meal, type SavedItem } from './db';
import type { Estimate } from './claude';
import { mealForTime, nowTime, todayISO } from './dates';
import { emptyNutrients, scaleNutrients, type Nutrients } from './nutrients';

/** Editable state behind the review card (new estimate, saved item re-log, or editing an entry / library item). */
export interface Draft {
  name: string;
  category: Category;
  description: string;
  portion_description: string;
  items: ComponentItem[];
  base: Nutrients; // values for 1× portion
  multiplier: number;
  confidence: Confidence;
  assumptions: string;
  comment: string;
  recipeServings: number | null;
  date: string;
  time: string;
  meal: Meal;
  entryId?: number;
  savedItemId?: number;
}

function timeAndMeal(date: string) {
  const time = nowTime();
  return { date, time, meal: mealForTime(time) };
}

export function draftFromEstimate(e: Estimate, description: string, date: string): Draft {
  return {
    name: e.name,
    category: e.category,
    description,
    portion_description: e.portion_description,
    items: e.items,
    base: e.nutrients,
    multiplier: 1,
    confidence: e.confidence,
    assumptions: e.assumptions,
    comment: e.comment,
    recipeServings: e.recipe_servings,
    ...timeAndMeal(date),
  };
}

export function draftFromSaved(s: SavedItem, date: string, multiplier = 1): Draft {
  return {
    name: s.name,
    category: s.category,
    description: s.description,
    portion_description: s.portion_description,
    items: s.items,
    base: { ...emptyNutrients(), ...s.nutrients },
    multiplier,
    confidence: s.confidence,
    assumptions: s.assumptions,
    comment: '',
    recipeServings: s.recipeServings ?? null,
    savedItemId: s.id,
    ...timeAndMeal(date),
  };
}

export function draftFromEntry(e: Entry): Draft {
  return {
    name: e.name,
    category: e.category,
    description: e.description,
    portion_description: e.portion_description,
    items: e.items,
    base: e.baseNutrients,
    multiplier: e.multiplier,
    confidence: e.confidence,
    assumptions: e.assumptions,
    comment: '',
    recipeServings: null,
    date: e.date,
    time: e.time,
    meal: e.meal,
    entryId: e.id,
    savedItemId: e.savedItemId,
  };
}

export function draftNutrients(d: Draft): Nutrients {
  return scaleNutrients(d.base, d.multiplier);
}

function savedFromDraft(d: Draft, existing?: SavedItem): SavedItem {
  const now = Date.now();
  return {
    ...(existing ?? { favorite: 0, useCount: 0, lastUsedAt: 0, createdAt: now }),
    name: d.name.trim() || 'Untitled',
    category: d.category,
    description: d.description,
    portion_description: d.portion_description,
    items: d.items,
    nutrients: d.base,
    confidence: d.confidence,
    assumptions: d.assumptions,
    recipeServings: d.category === 'recipe' ? d.recipeServings ?? undefined : undefined,
  } as SavedItem;
}

/** Log a new entry (optionally also saving to the library). Returns the new entry id. */
export async function logDraft(d: Draft, alsoSave: boolean): Promise<number> {
  return db.transaction('rw', db.entries, db.savedItems, async () => {
    let savedItemId = d.savedItemId;
    const now = Date.now();
    if (alsoSave && !savedItemId) {
      savedItemId = await db.savedItems.add({ ...savedFromDraft(d), useCount: 1, lastUsedAt: now });
    } else if (savedItemId) {
      const s = await db.savedItems.get(savedItemId);
      if (s) await db.savedItems.update(savedItemId, { useCount: (s.useCount || 0) + 1, lastUsedAt: now });
    }
    const entry: Entry = {
      date: d.date || todayISO(),
      time: d.time,
      meal: d.meal,
      name: d.name.trim() || 'Untitled',
      category: d.category,
      description: d.description,
      portion_description: d.portion_description,
      items: d.items,
      multiplier: d.multiplier,
      baseNutrients: d.base,
      nutrients: draftNutrients(d),
      confidence: d.confidence,
      assumptions: d.assumptions,
      savedItemId,
      createdAt: now,
    };
    return db.entries.add(entry);
  });
}

export async function updateEntryFromDraft(d: Draft): Promise<void> {
  if (!d.entryId) return;
  await db.entries.update(d.entryId, {
    date: d.date,
    time: d.time,
    meal: d.meal,
    name: d.name.trim() || 'Untitled',
    category: d.category,
    portion_description: d.portion_description,
    multiplier: d.multiplier,
    baseNutrients: d.base,
    nutrients: draftNutrients(d),
    assumptions: d.assumptions,
  });
}

/** Save the draft into the library (new item), or update the library item it came from. */
export async function saveDraftToLibrary(d: Draft, updateExisting: boolean): Promise<number> {
  if (updateExisting && d.savedItemId) {
    const existing = await db.savedItems.get(d.savedItemId);
    if (existing) {
      await db.savedItems.put({ ...savedFromDraft(d, existing), id: existing.id });
      return existing.id!;
    }
  }
  const id = await db.savedItems.add(savedFromDraft(d));
  if (d.entryId) await db.entries.update(d.entryId, { savedItemId: id });
  return id;
}

export async function quickWater(ml: number, date: string): Promise<number> {
  const n = emptyNutrients();
  n.water_ml = ml;
  const time = nowTime();
  return db.entries.add({
    date,
    time,
    meal: mealForTime(time),
    name: `Water ${ml} ml`,
    category: 'drink',
    description: `water ${ml} ml`,
    portion_description: `${ml} ml`,
    items: [],
    multiplier: 1,
    baseNutrients: n,
    nutrients: n,
    confidence: 'high',
    assumptions: '',
    createdAt: Date.now(),
  });
}
