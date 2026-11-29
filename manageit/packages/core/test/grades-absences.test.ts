import { describe, expect, it } from 'vitest';
import {
  absenceSummaries,
  assessAbsenceDays,
  bestAbsenceDays,
  gradeSummaries,
  weightedAverage,
  type LimitSubject,
  type PlannerEvent,
  type PlannerLesson,
} from '../src/index.js';

describe('Noten', () => {
  it('rechnet den gewichteten Schnitt', () => {
    expect(weightedAverage([{ grade: 2, weight: 2 }, { grade: 4, weight: 1 }])).toBe(2.67);
    expect(weightedAverage([])).toBe(0);
  });

  it('erkennt gute, wackelige und kritische Fächer', () => {
    const g = (subjectId: number, grade: number, date: string, weight = 1) => ({ subjectId, grade, weight, date });
    const sums = gradeSummaries([
      g(1, 2, '2026-10-01'), g(1, 1, '2026-11-01'), // gut
      g(2, 1, '2026-09-01', 3), g(2, 4, '2026-10-01'), g(2, 4, '2026-10-15'), g(2, 4, '2026-11-01'), // Schnitt 2,5, aber Abwärtstrend
      g(3, 4, '2026-10-01', 2), g(3, 5, '2026-11-01'), // 4,33 → achtung
      g(4, 5, '2026-10-01'), g(4, 4, '2026-10-15'), g(4, 5, '2026-11-01'), // 4,67 → kritisch
      g(5, 2, '2026-09-01', 3), g(5, 5, '2026-10-01'), g(5, 5, '2026-11-01'), // Schnitt 3,2, aber zwei 5er zuletzt
    ]);
    const by = Object.fromEntries(sums.map((s) => [s.subjectId, s]));

    expect(by[1]).toMatchObject({ status: 'gut', average: 1.5 });
    expect(by[2]).toMatchObject({ status: 'achtung', average: 2.5, recentAverage: 4, reason: 'Die letzten Noten werden schlechter' });
    expect(by[3]).toMatchObject({ status: 'achtung', average: 4.33 });
    expect(by[4]).toMatchObject({ status: 'kritisch', average: 4.67 });
    expect(by[5]).toMatchObject({ status: 'kritisch', reason: 'Die letzten beiden Noten waren 5er' });
  });
});

const subjects: LimitSubject[] = [
  { id: 1, name: 'AM', difficulty: 5, maxAbsences: 20 },
  { id: 2, name: 'E1', difficulty: 3, maxAbsences: 20 },
  { id: 3, name: 'GGP', difficulty: 1, maxAbsences: 10 },
  { id: 4, name: 'BSPK', difficulty: 2, maxAbsences: null },
];

describe('Fehlstunden-Übersicht', () => {
  it('summiert pro Fach und warnt ab 75 % bzw. am Limit', () => {
    const a = (subjectId: number, hours: number, excused = true) => ({ date: '2026-11-10', hours, subjectId, excused });
    const sums = absenceSummaries([a(1, 4), a(1, 2, false), a(2, 15), a(3, 10), a(4, 30)], subjects);
    const by = Object.fromEntries(sums.map((s) => [s.subjectId, s]));

    expect(by[1]).toMatchObject({ hours: 6, unexcused: 2, percent: 30, remaining: 14, status: 'ok' });
    expect(by[2]).toMatchObject({ hours: 15, percent: 75, status: 'achtung' });
    expect(by[3]).toMatchObject({ hours: 10, remaining: 0, status: 'limit' });
    expect(by[4]).toMatchObject({ hours: 30, limit: null, percent: null, status: 'ok' });
  });
});

describe('Abwesenheits-Planer', () => {
  const TODAY = '2026-12-01';
  const L = (date: string, subjectId: number, n = 1, status: PlannerLesson['status'] = 'normal') =>
    Array.from({ length: n }, () => ({ date, subjectId, status }));
  const exam = (date: string, subjectId: number, type: PlannerEvent['type'] = 'test'): PlannerEvent => ({
    date,
    subjectId,
    type,
    title: `${type} ${subjectId}`,
    done: false,
  });

  it('schließt Tage aus, die ein Fach über das Limit bringen würden (harte Regel)', () => {
    const lessons = [...L('2026-12-02', 3, 2), ...L('2026-12-03', 2, 2)];
    const used = new Map([[3, 9]]); // GGP: 9 von 10
    const days = assessAbsenceDays(lessons, [], subjects, used, TODAY);

    expect(days[0]).toMatchObject({ date: '2026-12-02', rating: 'ausgeschlossen', cost: null });
    expect(days[0].excludedBecause).toContain('GGP käme über das Limit (9 + 2 > 10');
    expect(bestAbsenceDays(days).map((d) => d.date)).toEqual(['2026-12-03']);
  });

  it('genau bis zum Limit ist erlaubt, nur darüber nicht', () => {
    const days = assessAbsenceDays(L('2026-12-02', 3, 1), [], subjects, new Map([[3, 9]]), TODAY);
    expect(days[0].rating).not.toBe('ausgeschlossen');
  });

  it('schließt Tage mit Prüfung aus', () => {
    const days = assessAbsenceDays(L('2026-12-02', 2, 2), [exam('2026-12-02', 2)], subjects, new Map(), TODAY);
    expect(days[0]).toMatchObject({ rating: 'ausgeschlossen', excludedBecause: 'An dem Tag ist „test 2“' });
  });

  it('bevorzugt leichte Fächer, Entfälle und Tage weit weg von Prüfungen', () => {
    const lessons = [
      ...L('2026-12-02', 1, 4), // 4 × AM (schwer)
      ...L('2026-12-03', 3, 4), // 4 × GGP (leicht)
      ...L('2026-12-04', 4, 2),
      ...L('2026-12-04', 2, 3, 'entfall'), // 2 × BSPK + 3 Entfall
      ...L('2026-12-07', 2, 4), // E1, aber Test am Tag danach
    ];
    const days = assessAbsenceDays(lessons, [exam('2026-12-08', 2)], subjects, new Map(), TODAY);
    const by = Object.fromEntries(days.map((d) => [d.date, d]));

    expect(by['2026-12-03'].cost!).toBeLessThan(by['2026-12-02'].cost!);
    expect(by['2026-12-02'].reasons[0]).toBe('Schwere Fächer: AM');
    expect(by['2026-12-04']).toMatchObject({ lessons: 2, cancelled: 3, rating: 'gut' });
    expect(by['2026-12-04'].reasons).toContain('3 Stunde(n) entfallen ohnehin');
    expect(by['2026-12-07'].reasons[0]).toContain('am nächsten Tag – du verpasst Stoff');
    expect(by['2026-12-07'].cost!).toBeGreaterThan(by['2026-12-03'].cost!);

    expect(bestAbsenceDays(days, 2).map((d) => d.date)).toEqual(['2026-12-04', '2026-12-03']);
  });

  it('Schularbeit wiegt schwerer als Test, nahe Prüfungen schwerer als ferne', () => {
    const lessons = [...L('2026-12-02', 2, 2), ...L('2026-12-09', 2, 2)];
    const cost = (events: PlannerEvent[], date: string) =>
      assessAbsenceDays(lessons, events, subjects, new Map(), TODAY).find((d) => d.date === date)!.cost!;

    expect(cost([exam('2026-12-03', 2, 'schularbeit')], '2026-12-02')).toBeGreaterThan(cost([exam('2026-12-03', 2, 'test')], '2026-12-02'));
    expect(cost([exam('2026-12-03', 2)], '2026-12-02')).toBeGreaterThan(cost([exam('2026-12-08', 2)], '2026-12-02'));
  });

  it('erledigte Prüfungen, vergangene Tage und Tage hinter dem Horizont zählen nicht', () => {
    const lessons = [...L('2026-11-30', 2), ...L('2026-12-02', 2), ...L('2027-02-01', 2)];
    const doneExam = { ...exam('2026-12-02', 2), done: true };
    const days = assessAbsenceDays(lessons, [doneExam], subjects, new Map(), TODAY);
    expect(days.map((d) => d.date)).toEqual(['2026-12-02']);
    expect(days[0].rating).not.toBe('ausgeschlossen');
  });

  it('Fehlstunden-Druck erhöht die Kosten, bevor das Limit erreicht ist', () => {
    const lessons = L('2026-12-02', 2, 3);
    const relaxed = assessAbsenceDays(lessons, [], subjects, new Map([[2, 0]]), TODAY)[0];
    const tight = assessAbsenceDays(lessons, [], subjects, new Map([[2, 15]]), TODAY)[0];
    expect(tight.cost!).toBeGreaterThan(relaxed.cost!);
    expect(tight.reasons).toContain('E1: danach 18 von 20 Fehlstunden');
  });
});
