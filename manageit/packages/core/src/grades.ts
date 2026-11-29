/**
 * Noten (österreichisches System: 1 = Sehr gut … 5 = Nicht genügend).
 * Schnitt pro Fach = gewichteter Mittelwert. Je höher, desto schlechter.
 */

export interface Grade {
  subjectId: number;
  /** 1–5 */
  grade: number;
  /** Gewichtung, z. B. Schularbeit 2, Test 1, Mitarbeit 0.5 */
  weight: number;
  date: string;
}

export type GradeStatus = 'gut' | 'achtung' | 'kritisch';

export interface GradeSummary {
  subjectId: number;
  count: number;
  /** Gewichteter Schnitt, auf 2 Stellen gerundet */
  average: number;
  /** Schnitt der letzten 3 Noten – zeigt den Trend */
  recentAverage: number;
  status: GradeStatus;
  reason: string | null;
}

/** Ab diesem Schnitt wird gewarnt bzw. ist das Fach kritisch */
export const GRADE_WARN_AT = 3.75;
export const GRADE_CRITICAL_AT = 4.5;

const round2 = (n: number) => Math.round(n * 100) / 100;

export function weightedAverage(grades: Pick<Grade, 'grade' | 'weight'>[]): number {
  const totalWeight = grades.reduce((s, g) => s + g.weight, 0);
  if (totalWeight <= 0) return 0;
  return round2(grades.reduce((s, g) => s + g.grade * g.weight, 0) / totalWeight);
}

/**
 * Status eines Fachs:
 *  - kritisch: Schnitt ≥ 4,5 (ein „Nicht genügend“ droht) oder die letzten beiden Noten sind 5er
 *  - achtung:  Schnitt ≥ 3,75 oder die letzten 3 Noten sind im Schnitt ≥ 4 (Abwärtstrend)
 */
export function gradeSummaries(grades: Grade[]): GradeSummary[] {
  const bySubject = new Map<number, Grade[]>();
  for (const g of grades) bySubject.set(g.subjectId, [...(bySubject.get(g.subjectId) ?? []), g]);

  return [...bySubject.entries()].map(([subjectId, list]) => {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const average = weightedAverage(sorted);
    const recent = sorted.slice(-3);
    const recentAverage = weightedAverage(recent);
    const lastTwoFails = sorted.length >= 2 && sorted.slice(-2).every((g) => g.grade === 5);

    let status: GradeStatus = 'gut';
    let reason: string | null = null;
    if (average >= GRADE_CRITICAL_AT) [status, reason] = ['kritisch', 'Schnitt im Nicht-genügend-Bereich'];
    else if (lastTwoFails) [status, reason] = ['kritisch', 'Die letzten beiden Noten waren 5er'];
    else if (average >= GRADE_WARN_AT) [status, reason] = ['achtung', 'Schnitt nahe am Nicht genügend'];
    else if (recent.length >= 3 && recentAverage >= 4) [status, reason] = ['achtung', 'Die letzten Noten werden schlechter'];

    return { subjectId, count: list.length, average, recentAverage, status, reason };
  });
}
