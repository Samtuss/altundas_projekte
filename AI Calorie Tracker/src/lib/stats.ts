import type { Entry, WeightEntry } from './db';
import { addDays, dateRange, daysBetween, todayISO } from './dates';
import { emptyNutrients, sumNutrients, type Nutrients } from './nutrients';

export interface DayTotals {
  date: string;
  logged: boolean;
  n: Nutrients;
}

export function dailyTotals(entries: Entry[], from: string, to: string): DayTotals[] {
  const byDate = new Map<string, Entry[]>();
  for (const e of entries) {
    if (e.date < from || e.date > to) continue;
    const l = byDate.get(e.date) ?? [];
    l.push(e);
    byDate.set(e.date, l);
  }
  return dateRange(from, to).map((date) => {
    const l = byDate.get(date);
    return { date, logged: !!l?.length, n: l ? sumNutrients(l.map((e) => e.nutrients)) : emptyNutrients() };
  });
}

/** Trailing rolling average over the last `window` values that are not null. */
export function rolling(values: (number | null)[], window = 7): (number | null)[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1).filter((v): v is number => v !== null);
    return slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : null;
  });
}

/** Weight per day in range (null where no weigh-in). */
export function weightSeries(weights: WeightEntry[], days: string[]): (number | null)[] {
  const m = new Map(weights.map((w) => [w.date, w.kg]));
  return days.map((d) => m.get(d) ?? null);
}

/** Linear regression slope (kg/day) of weigh-ins in the last `lookback` days. */
export function weightSlopePerWeek(weights: WeightEntry[], lookback = 28): number | null {
  const today = todayISO();
  const from = addDays(today, -lookback);
  const pts = weights.filter((w) => w.date >= from && w.date <= today).map((w) => ({ x: daysBetween(from, w.date), y: w.kg }));
  if (pts.length < 3 || pts[pts.length - 1].x - pts[0].x < 6) return null;
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  const num = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0);
  const den = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  return den ? (num / den) * 7 : null;
}

/** Consecutive days with at least one entry, ending today (or yesterday if today is still empty). */
export function loggingStreak(loggedDates: Set<string>): number {
  let d = todayISO();
  if (!loggedDates.has(d)) d = addDays(d, -1);
  let streak = 0;
  while (loggedDates.has(d)) {
    streak++;
    d = addDays(d, -1);
  }
  return streak;
}
