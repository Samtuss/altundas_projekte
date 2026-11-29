import { describe, expect, it } from 'vitest';
import {
  addDays,
  buildStudyPlan,
  DEFAULT_SETTINGS,
  diffDays,
  difficultyFactor,
  effortFor,
  explainItem,
  studyDaysFor,
  studyToday,
  weekLoad,
  type PlanEvent,
  type PlanSubject,
} from '../src/index.js';

const TODAY = '2026-12-01'; // Dienstag

const subjects: PlanSubject[] = [
  { id: 1, name: 'E1', difficulty: 3, studyDays: null },
  { id: 2, name: 'AM', difficulty: 5, studyDays: null },
  { id: 3, name: 'GGP', difficulty: 1, studyDays: null },
  { id: 4, name: 'POS1', difficulty: 3, studyDays: 10 }, // eigene Lerntage
];

let nextId = 1;
const ev = (p: Partial<PlanEvent> & Pick<PlanEvent, 'type' | 'date'>): PlanEvent => ({
  id: nextId++,
  title: `${p.type} ${p.date}`,
  subjectId: 1,
  done: false,
  ...p,
});

describe('Datums-Helfer', () => {
  it('rechnet über Monats- und Jahresgrenzen und die Zeitumstellung korrekt', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(diffDays('2027-03-27', '2027-03-29')).toBe(2); // Sommerzeit am 28.3.
    expect(diffDays('2026-12-10', '2026-12-01')).toBe(-9);
  });
});

describe('studyDaysFor', () => {
  it('nutzt Standard je Typ × Schwierigkeit', () => {
    expect(difficultyFactor(1)).toBeCloseTo(0.6);
    expect(difficultyFactor(5)).toBeCloseTo(1.4);
    expect(studyDaysFor({ type: 'test' }, subjects[0]).days).toBe(4); // 4 × 1.0
    expect(studyDaysFor({ type: 'test' }, subjects[1]).days).toBe(6); // 4 × 1.4 = 5.6
    expect(studyDaysFor({ type: 'test' }, subjects[2]).days).toBe(2); // 4 × 0.6 = 2.4
    expect(studyDaysFor({ type: 'schularbeit' }, subjects[0]).days).toBe(7);
    expect(studyDaysFor({ type: 'hue' }, subjects[2]).days).toBe(1); // nie unter 1
    expect(studyDaysFor({ type: 'test' }, null)).toEqual({ days: 4, source: 'default' }); // ohne Fach: Schwierigkeit 3
  });

  it('eigene Lerntage beim Fach gelten nur für Tests und Schularbeiten', () => {
    expect(studyDaysFor({ type: 'test' }, subjects[3])).toEqual({ days: 10, source: 'subject' });
    expect(studyDaysFor({ type: 'schularbeit' }, subjects[3])).toEqual({ days: 10, source: 'subject' });
    expect(studyDaysFor({ type: 'praesentation' }, subjects[3])).toEqual({ days: 5, source: 'default' });
  });

  it('eigene Lerntage beim Termin haben Vorrang, auch 0', () => {
    expect(studyDaysFor({ type: 'test', studyDays: 2 }, subjects[3])).toEqual({ days: 2, source: 'event' });
    expect(studyDaysFor({ type: 'schularbeit', studyDays: 0 }, subjects[0])).toEqual({ days: 0, source: 'event' });
  });
});

describe('buildStudyPlan', () => {
  it('Lernstart = Termin − Lerntage', () => {
    const plan = buildStudyPlan([ev({ type: 'test', date: '2026-12-10' })], subjects, TODAY);
    expect(plan.items[0]).toMatchObject({ plannedStart: '2026-12-06', start: '2026-12-06', late: false, movedEarlierBy: 0, hoursPerDay: 1 });
  });

  it('ignoriert erledigte und vergangene Termine', () => {
    const plan = buildStudyPlan(
      [ev({ type: 'test', date: '2026-12-10', done: true }), ev({ type: 'test', date: TODAY }), ev({ type: 'test', date: '2026-11-20' })],
      subjects,
      TODAY,
    );
    expect(plan.items).toHaveLength(0);
  });

  it('markiert "spät dran", wenn der Start schon vorbei ist, und verdichtet auf die restlichen Tage', () => {
    const plan = buildStudyPlan([ev({ type: 'test', date: '2026-12-03' })], subjects, TODAY);
    expect(plan.items[0]).toMatchObject({ plannedStart: '2026-11-29', start: TODAY, late: true, hoursPerDay: 2 }); // 4 h auf 2 Tage
  });

  it('verlegt den Start nach vorne, wenn sich an Tagen zu viel staut', () => {
    // Test am 15.12. (4 h auf 4 Tage = 1 h/Tag, 11.–14.12.)
    // SA am 16.12. (8 h auf 7 Tage ≈ 1,14 h/Tag, 9.–15.12.) → 11.–14.12. hätten 2,14 h > 2 h
    const test = ev({ type: 'test', date: '2026-12-15' });
    const sa = ev({ type: 'schularbeit', date: '2026-12-16' });
    const plan = buildStudyPlan([sa, test], subjects, TODAY);

    const saItem = plan.items.find((i) => i.eventId === sa.id)!;
    expect(saItem).toMatchObject({ plannedStart: '2026-12-09', start: '2026-12-08', movedEarlierBy: 1, hoursPerDay: 1 });
    expect(weekLoad(plan, '2026-12-08', 8).every((d) => !d.overloaded)).toBe(true);
    expect(explainItem(saItem)).toContain('1 Tag(e) früher starten (ab 08.12.)');
  });

  it('verlegt höchstens maxExtraDays und nie vor heute – bleibt dann überladen', () => {
    // Drei schwere Schularbeiten fast gleichzeitig, kaum Platz nach vorne
    const events = [
      ev({ type: 'schularbeit', date: '2026-12-04', subjectId: 2 }),
      ev({ type: 'schularbeit', date: '2026-12-05', subjectId: 2 }),
      ev({ type: 'schularbeit', date: '2026-12-06', subjectId: 2 }),
    ];
    const plan = buildStudyPlan(events, subjects, TODAY);
    expect(plan.items.every((i) => i.start >= TODAY)).toBe(true);
    expect(weekLoad(plan, TODAY, 3).some((d) => d.overloaded)).toBe(true);

    const capped = buildStudyPlan(
      [ev({ type: 'test', date: '2026-12-20' }), ev({ type: 'test', date: '2026-12-20' }), ev({ type: 'test', date: '2026-12-20' })],
      subjects,
      TODAY,
      { ...DEFAULT_SETTINGS, maxExtraDays: 2 },
    );
    expect(Math.max(...capped.items.map((i) => i.movedEarlierBy))).toBeLessThanOrEqual(2);
  });

  it('plant bei 0 Lerntagen keine Last ein', () => {
    const plan = buildStudyPlan([ev({ type: 'test', date: '2026-12-10', studyDays: 0 })], subjects, TODAY);
    expect(plan.load.size).toBe(0);
    expect(studyToday(plan)).toHaveLength(0);
    expect(explainItem(plan.items[0])).toBe('Keine Lernzeit eingeplant.');
  });

  it('Aufwand steigt mit der Schwierigkeit', () => {
    expect(effortFor('test', 1)).toBe(2.4);
    expect(effortFor('test', 5)).toBe(5.6);
  });
});

describe('weekLoad', () => {
  it('liefert jeden Tag, auch leere, mit Summe und Einträgen', () => {
    const a = ev({ type: 'test', date: '2026-12-05' }); // 1.–4.12., 1 h/Tag
    const b = ev({ type: 'hue', date: '2026-12-03' }); // 2.12., 1 h
    const week = weekLoad(buildStudyPlan([a, b], subjects, TODAY), TODAY, 7);

    expect(week.map((d) => d.hours)).toEqual([1, 2, 1, 1, 0, 0, 0]);
    expect(week[1].items.map((i) => i.eventId).sort()).toEqual([a.id, b.id].sort());
    expect(week.some((d) => d.overloaded)).toBe(false);
  });
});

describe('studyToday', () => {
  it('listet laufende Lernzeiträume, dringendste zuerst', () => {
    const later = ev({ type: 'schularbeit', date: '2026-12-07', title: 'SA E1' }); // läuft schon (Start 30.11. → heute)
    const soon = ev({ type: 'hue', date: '2026-12-02', title: 'HÜ morgen' }); // Start heute
    const future = ev({ type: 'test', date: '2026-12-20', title: 'Test später' }); // Start erst 16.12.
    const list = studyToday(buildStudyPlan([later, soon, future], subjects, TODAY));

    expect(list.map((i) => i.title)).toEqual(['HÜ morgen', 'SA E1']);
    expect(list[0]).toMatchObject({ daysLeft: 1, startsToday: true, dayNumber: 1, totalDays: 1 });
    expect(list[1]).toMatchObject({ daysLeft: 6, late: true, startsToday: true });
  });

  it('zählt den Lerntag mit (Tag x von y)', () => {
    const e = ev({ type: 'test', date: '2026-12-04' });
    const plan = buildStudyPlan([e], subjects, '2026-11-30'); // Start 30.11.
    const day2 = studyToday({ ...plan, today: '2026-12-01' });
    expect(day2[0]).toMatchObject({ dayNumber: 2, totalDays: 4, startsToday: false });
  });
});
