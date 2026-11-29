/**
 * Alle Stellschrauben des Lernplans an einem Ort.
 * Die Zahlen sind Startwerte – passe sie an, wenn sie für dich nicht stimmen.
 */

export type EventType = 'test' | 'schularbeit' | 'praesentation' | 'hue' | 'sonstiges';

export interface PlanSettings {
  /** Wie viele Tage vorher du bei einem Fach mittlerer Schwierigkeit (3) anfängst */
  defaultStudyDays: Record<EventType, number>;
  /** Geschätzter Gesamtaufwand in Stunden bei Schwierigkeit 3 */
  effortHours: Record<EventType, number>;
  /** Ab so vielen Lernstunden an einem Tag gilt der Tag als überladen */
  maxHoursPerDay: number;
  /** Um höchstens so viele Tage wird ein Lernstart nach vorne verschoben */
  maxExtraDays: number;
}

export const DEFAULT_SETTINGS: PlanSettings = {
  defaultStudyDays: { schularbeit: 7, test: 4, praesentation: 5, hue: 1, sonstiges: 2 },
  effortHours: { schularbeit: 8, test: 4, praesentation: 4, hue: 1, sonstiges: 2 },
  maxHoursPerDay: 2,
  maxExtraDays: 7,
};

/**
 * Schwierigkeit 1–5 → Faktor für Lerntage und Aufwand.
 * 1 → 0.6 · 2 → 0.8 · 3 → 1.0 · 4 → 1.2 · 5 → 1.4
 */
export function difficultyFactor(difficulty: number): number {
  const d = Math.min(5, Math.max(1, Math.round(difficulty)));
  return 0.6 + 0.2 * (d - 1);
}
