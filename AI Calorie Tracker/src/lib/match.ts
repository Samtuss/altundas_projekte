import type { SavedItem } from './db';

const STOP = new Set([
  'a', 'an', 'the', 'and', 'with', 'of', 'some', 'my', 'i', 'had', 'ate', 'drank', 'on', 'in', 'for', 'to', 'plus',
  'g', 'gr', 'gram', 'grams', 'ml', 'x', 'cup', 'cups', 'slice', 'slices', 'piece', 'pieces', 'bit', 'little', 'big',
  'small', 'large', 'medium', 'half', 'one', 'two', 'three', 'portion', 'serving', 'bowl', 'plate', 'glass',
]);

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9äöüß\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t) && !/^\d+$/.test(t))
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t)); // crude singular
}

/** Find a saved item that closely matches a free-text description, to skip an API call. */
export function findLibraryMatch(description: string, items: SavedItem[]): { item: SavedItem; score: number } | null {
  const q = new Set(tokens(description));
  if (q.size === 0) return null;
  let best: { item: SavedItem; score: number } | null = null;
  for (const item of items) {
    const nameT = new Set(tokens(item.name));
    const descT = new Set(tokens(item.description));
    const all = new Set([...nameT, ...descT]);
    if (all.size === 0) continue;
    const inter = [...q].filter((t) => all.has(t)).length;
    const union = new Set([...q, ...all]).size;
    let score = inter / union;
    // Every word of the saved name appears in what the user typed -> strong signal.
    const nameHit = nameT.size > 0 && [...nameT].every((t) => q.has(t));
    if (nameHit) score = Math.max(score, 0.55 + 0.1 * Math.min(nameT.size, 3) - 0.04 * Math.max(0, q.size - nameT.size));
    if (!best || score > best.score) best = { item, score };
  }
  return best && best.score >= 0.5 ? best : null;
}
