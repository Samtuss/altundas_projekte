/** Anzeige-Helfer: Datum, Typ-Namen, Status-Namen. */
import { addDays, diffDays } from '@manageit/core';
import type { EventType, LessonStatus } from './types';

export { addDays, diffDays };

const pad = (n: number) => String(n).padStart(2, '0');
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const asDate = (iso: string) => new Date(`${iso}T12:00:00`);

/** "Mo., 30.11." */
export const fmtShort = (iso: string) =>
  asDate(iso).toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit' });

/** "Sonntag, 29. November" */
export const fmtLong = (iso: string) => asDate(iso).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' });

/** "Mo" */
export const fmtWeekday = (iso: string) => asDate(iso).toLocaleDateString('de-AT', { weekday: 'short' }).replace('.', '');

/** "heute", "morgen", "in 3 Tagen", "vor 2 Tagen" */
export function relDay(iso: string, today = todayIso()): string {
  const d = diffDays(today, iso);
  if (d === 0) return 'heute';
  if (d === 1) return 'morgen';
  if (d === -1) return 'gestern';
  return d > 0 ? `in ${d} Tagen` : `vor ${-d} Tagen`;
}

/** Kalenderwoche nach ISO 8601 */
export function isoWeek(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round((d.getTime() - firstThursday.getTime()) / 86400000 / 7 - ((firstThursday.getUTCDay() + 6) % 7 - 3) / 7);
}

/** "vor 5 Min." für Zeitstempel */
export function ago(isoTimestamp: string): string {
  const min = Math.round((Date.now() - Date.parse(isoTimestamp)) / 60000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.round(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  return `vor ${Math.round(h / 24)} Tag(en)`;
}

export const TYPE_LABEL: Record<EventType, string> = {
  schularbeit: 'Schularbeit',
  test: 'Test',
  praesentation: 'Präsentation',
  hue: 'HÜ',
  sonstiges: 'Sonstiges',
};
export const TYPE_PLURAL: Record<EventType, string> = {
  schularbeit: 'Schularbeiten',
  test: 'Tests',
  praesentation: 'Präsentationen',
  hue: 'HÜs',
  sonstiges: 'Sonstiges',
};
export const EVENT_TYPES = Object.keys(TYPE_LABEL) as EventType[];

export const STATUS_LABEL: Record<LessonStatus, string> = {
  normal: '',
  entfall: 'Entfall',
  vertretung: 'Vertretung',
  geaendert: 'Geändert',
};

export const hours = (h: number) => `${h.toLocaleString('de-AT', { maximumFractionDigits: 1 })} h`;
