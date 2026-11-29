/**
 * API-Tests: app.inject() schickt eine Anfrage direkt an Fastify, ohne echten Netzwerk-Port.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { SyncService } from '../src/sync/service.js';
import { syncFromUntis } from '../src/sync/sync.js';
import { clockAt, fakeSource, memoryDb, sampleExams, sampleLessons, TODAY } from './helpers.js';

let app: ReturnType<typeof buildApp>;

beforeEach(async () => {
  const db = memoryDb();
  await syncFromUntis(db, fakeSource({ lessons: sampleLessons(), exams: sampleExams() }), TODAY);
  const clock = clockAt(`${TODAY}T10:00:00`);
  const sync = new SyncService(db, async () => ({ source: fakeSource({}), close: async () => {} }), { clock });
  app = buildApp({ db, sync, clock });
});

const subjectId = async (name: string) =>
  (await app.inject('/api/subjects')).json().find((s: { name: string }) => s.name === name).id as number;

describe('Events', () => {
  it('legt einen manuellen Termin an und listet ihn', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/events',
      payload: { type: 'hue', date: '2026-12-04', title: 'Englisch Essay', subjectId: await subjectId('E1') },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ source: 'manuell', done: false, subject: { name: 'E1' } });

    const list = (await app.inject('/api/events?type=hue')).json();
    expect(list.map((e: { title: string }) => e.title)).toEqual(['Englisch Essay']);
  });

  it('lehnt ungültige Eingaben mit 400 ab', async () => {
    const bad = [
      { type: 'hue', date: '4.12.2026', title: 'x' }, // falsches Datumsformat
      { type: 'party', date: '2026-12-04', title: 'x' }, // unbekannter Typ
      { type: 'hue', date: '2026-12-04', title: '  ' }, // leerer Titel
      { type: 'hue', date: '2026-12-04', title: 'x', source: 'untis' }, // unbekanntes Feld
      { type: 'hue', date: '2026-12-04', title: 'x', subjectId: 9999 }, // Fach gibt's nicht
    ];
    for (const payload of bad) {
      const res = await app.inject({ method: 'POST', url: '/api/events', payload });
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
    }
  });

  it('schützt Untis-Termine: nur "done" änderbar, nicht löschbar', async () => {
    const sa = (await app.inject('/api/events?type=schularbeit')).json()[0];

    const rename = await app.inject({ method: 'PATCH', url: `/api/events/${sa.id}`, payload: { title: 'Neu' } });
    expect(rename.statusCode).toBe(409);

    const done = await app.inject({ method: 'PATCH', url: `/api/events/${sa.id}`, payload: { done: true } });
    expect(done.json()).toMatchObject({ done: true, title: 'SA E1' });

    expect((await app.inject({ method: 'DELETE', url: `/api/events/${sa.id}` })).statusCode).toBe(409);
  });

  it('bearbeitet und löscht manuelle Termine', async () => {
    const { id } = (
      await app.inject({ method: 'POST', url: '/api/events', payload: { type: 'praesentation', date: '2026-12-10', title: 'Referat' } })
    ).json();

    const patched = await app.inject({ method: 'PATCH', url: `/api/events/${id}`, payload: { title: 'Referat Teil 2', startTime: '09:10' } });
    expect(patched.json()).toMatchObject({ title: 'Referat Teil 2', startTime: '09:10' });

    expect((await app.inject({ method: 'DELETE', url: `/api/events/${id}` })).statusCode).toBe(204);
    expect((await app.inject(`/api/events/${id}`)).statusCode).toBe(404);
  });

  it('blendet Termine ausgeblendeter Fächer aus', async () => {
    const wmc = await subjectId('WMC_1');
    await app.inject({ method: 'PATCH', url: `/api/subjects/${wmc}`, payload: { hidden: true } });

    expect((await app.inject('/api/events')).json()).toHaveLength(1);
    expect((await app.inject('/api/events?includeHidden=true')).json()).toHaveLength(2);
  });
});

describe('Fächer', () => {
  it('ändert Einstellungen und prüft Grenzen', async () => {
    const id = await subjectId('E1');
    const ok = await app.inject({ method: 'PATCH', url: `/api/subjects/${id}`, payload: { difficulty: 4, studyDays: 7, maxAbsences: 30 } });
    expect(ok.json()).toMatchObject({ difficulty: 4, studyDays: 7, maxAbsences: 30 });

    expect((await app.inject({ method: 'PATCH', url: `/api/subjects/${id}`, payload: { difficulty: 6 } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PATCH', url: `/api/subjects/${id}`, payload: { name: 'X' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PATCH', url: '/api/subjects/9999', payload: { difficulty: 2 } })).statusCode).toBe(404);
  });
});

describe('Stundenplan', () => {
  it('liefert die Woche Mo–Fr mit Status und blendet versteckte Fächer aus', async () => {
    const week = (await app.inject('/api/timetable?date=2026-12-04')).json();
    expect(week.weekStart).toBe('2026-11-30');
    expect(week.days.map((d: { date: string }) => d.date)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);

    // LWS3 (Lernwerkstatt) ist automatisch ausgeblendet
    const wed = week.days[2].lessons;
    expect(wed.map((l: { status: string }) => l.status)).toEqual(['normal', 'normal', 'vertretung']);

    const all = (await app.inject('/api/timetable?date=2026-12-02&includeHidden=true')).json();
    expect(all.days[2].lessons.map((l: { status: string }) => l.status)).toEqual(['normal', 'normal', 'vertretung', 'entfall']);
  });
});

describe('Abwesenheiten', () => {
  it('CRUD mit Validierung', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/absences',
      payload: { date: '2026-12-01', hours: 2, subjectId: await subjectId('GGP'), excused: true },
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json();

    expect((await app.inject({ method: 'POST', url: '/api/absences', payload: { date: '2026-12-01', hours: 0 } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PATCH', url: `/api/absences/${id}`, payload: { excused: false } })).json().excused).toBe(false);
    expect((await app.inject('/api/absences')).json()).toHaveLength(1);
    expect((await app.inject({ method: 'DELETE', url: `/api/absences/${id}` })).statusCode).toBe(204);
  });
});

describe('Lernplan', () => {
  it('berechnet Lernstart, Heute-Liste und Lernlast aus den DB-Daten', async () => {
    // Testdaten: SA E1 am 16.12. (7 Lerntage → ab 9.12.), Test WMC_1 am 18.12. (4 → ab 14.12.)
    const plan = (await app.inject('/api/plan?date=2026-12-09&days=3')).json();

    // Test eigentlich ab 14.12., aber am 14./15. überlappt er mit der SA (2,1 h > 2 h) → ab 13.12.
    expect(plan.items.map((i: { title: string; start: string; movedEarlierBy: number }) => [i.title, i.start, i.movedEarlierBy])).toEqual([
      ['SA E1', '2026-12-09', 0],
      ['2. Test', '2026-12-13', 1],
    ]);
    expect(plan.studyToday).toHaveLength(1);
    expect(plan.studyToday[0]).toMatchObject({ title: 'SA E1', startsToday: true, dayNumber: 1, totalDays: 7, daysLeft: 7 });
    expect(plan.studyToday[0].hint).toContain('7 Lerntage');
    expect(plan.load.map((d: { date: string }) => d.date)).toEqual(['2026-12-09', '2026-12-10', '2026-12-11']);

    // Einen Tag später ist der geplante Start vorbei → "spät dran", Start = heute
    const late = (await app.inject('/api/plan?date=2026-12-10')).json();
    expect(late.items[0]).toMatchObject({ start: '2026-12-10', late: true });
  });

  it('berücksichtigt Schwierigkeit, eigene Lerntage, "erledigt" und ausgeblendete Fächer', async () => {
    await app.inject({ method: 'PATCH', url: `/api/subjects/${await subjectId('E1')}`, payload: { difficulty: 5 } });
    const sa = (await app.inject('/api/events?type=schularbeit')).json()[0];
    const test = (await app.inject('/api/events?type=test')).json()[0];

    let plan = (await app.inject('/api/plan?date=2026-12-01')).json();
    expect(plan.items.find((i: { eventId: number }) => i.eventId === sa.id).studyDays).toBe(10); // 7 × 1.4

    // Eigene Lerntage bei einem Untis-Termin sind erlaubt
    const patched = await app.inject({ method: 'PATCH', url: `/api/events/${sa.id}`, payload: { studyDays: 3 } });
    expect(patched.statusCode).toBe(200);
    plan = (await app.inject('/api/plan?date=2026-12-01')).json();
    expect(plan.items.find((i: { eventId: number }) => i.eventId === sa.id)).toMatchObject({ studyDays: 3, studyDaysSource: 'event' });

    await app.inject({ method: 'PATCH', url: `/api/events/${test.id}`, payload: { done: true } });
    await app.inject({ method: 'PATCH', url: `/api/subjects/${await subjectId('E1')}`, payload: { hidden: true } });
    plan = (await app.inject('/api/plan?date=2026-12-01')).json();
    expect(plan.items).toHaveLength(0);
  });
});

describe('Sync-Endpunkt', () => {
  it('erlaubt einen Lauf und blockiert dann mit 429', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/sync' })).statusCode).toBe(200);
    const second = await app.inject({ method: 'POST', url: '/api/sync' });
    expect(second.statusCode).toBe(429);
    expect(second.json().nextAllowedAt).toBeTruthy();
  });
});

it('kaputtes JSON → 400', async () => {
  const res = await app.inject({ method: 'POST', url: '/api/events', headers: { 'content-type': 'application/json' }, payload: '{kaputt' });
  expect(res.statusCode).toBe(400);
});
