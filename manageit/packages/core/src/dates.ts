/** Minimale Datums-Helfer für Tage im Format "YYYY-MM-DD". Gerechnet wird in UTC,
 *  damit die Zeitumstellung (Sommer-/Winterzeit) keine halben Tage erzeugt. */

const toUtcMs = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtcMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (iso: string, days: number): string => fromUtcMs(toUtcMs(iso) + days * DAY_MS);

/** Anzahl Tage von a bis b (b − a). diffDays('2026-12-01', '2026-12-04') = 3 */
export const diffDays = (a: string, b: string): number => Math.round((toUtcMs(b) - toUtcMs(a)) / DAY_MS);

/** Alle Tage von `from` (inklusive) bis `to` (exklusive) */
export function daysBetween(from: string, to: string): string[] {
  const n = diffDays(from, to);
  return Array.from({ length: Math.max(0, n) }, (_, i) => addDays(from, i));
}

export const maxDate = (a: string, b: string) => (a > b ? a : b);
