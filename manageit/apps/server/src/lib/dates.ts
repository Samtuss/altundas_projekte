/**
 * Datums-Helfer. In der DB speichern wir Tage als Text "YYYY-MM-DD" (ISO).
 * Vorteil: lesbar, sortierbar, und Vergleiche wie date >= '2026-12-01' funktionieren direkt.
 * Alles in lokaler Zeit (der Server läuft in Österreich, Zeitzone des Rechners).
 */

const pad = (n: number) => String(n).padStart(2, '0');

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Date → "2026-12-02" (lokale Zeit) */
export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2026-12-02" → Date um 00:00 lokale Zeit */
export function fromIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, days: number): string {
  const d = fromIsoDate(iso);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** Montag der Woche, in der `iso` liegt. */
export function startOfWeek(iso: string): string {
  const d = fromIsoDate(iso);
  const weekday = (d.getDay() + 6) % 7; // Mo=0 … So=6
  return addDays(iso, -weekday);
}

/** Untis-Datum 20261202 → "2026-12-02" */
export function untisDateToIso(n: number): string {
  const s = String(n);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

/** Untis-Uhrzeit 815 → "08:15" */
export function untisTimeToHHMM(n: number): string {
  const s = String(n).padStart(4, '0');
  return `${s.slice(0, 2)}:${s.slice(2)}`;
}
