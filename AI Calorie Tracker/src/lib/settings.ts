import { useSyncExternalStore } from 'react';

// API key + model live in localStorage (as requested), everything else in IndexedDB.

export const MODELS = [
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'default · accurate · ~1–2¢ per meal', inPerM: 2, outPerM: 10 },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'cheapest · fast · ~0.1¢ per meal', inPerM: 0.1, outPerM: 0.5 },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'most careful · ~3–4¢ per meal', inPerM: 4, outPerM: 20 },
] as const;

export const DEFAULT_MODEL = 'claude-sonnet-5-5';

export interface AppSettings {
  apiKey: string;
  model: string;
}

const KEY = 'act.settings.v1';
const listeners = new Set<() => void>();
let cache: AppSettings | null = null;

function read(): AppSettings {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    cache = { apiKey: parsed.apiKey ?? '', model: parsed.model || DEFAULT_MODEL };
  } catch {
    cache = { apiKey: '', model: DEFAULT_MODEL };
  }
  return cache;
}

export function getSettings(): AppSettings {
  return read();
}

export function setSettings(patch: Partial<AppSettings>) {
  cache = { ...read(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(cache));
  listeners.forEach((l) => l());
}

export function useSettings(): AppSettings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
  );
}

export function priceFor(model: string) {
  return MODELS.find((m) => m.id === model) ?? { inPerM: 2, outPerM: 10 };
}
