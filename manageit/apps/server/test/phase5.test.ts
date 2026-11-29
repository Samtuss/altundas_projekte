import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { escapeText, foldLine } from '../src/ical.js';
import { EveningNotifier, type Sender } from '../src/push/push.js';
import { composeEveningSummary } from '../src/push/summary.js';
import { SyncService } from '../src/sync/service.js';
import { syncFromUntis } from '../src/sync/sync.js';
import { clockAt, exam, fakeSource, lesson, memoryDb, sampleExams, sampleLessons, TODAY } from './helpers.js';

type App = ReturnType<typeof buildApp>;
let app: App;
let db: ReturnType<typeof memoryDb>;
let sent: { endpoint: string; payload: string }[];
let failWith: number | null;
const fakeSend: Sender = async (sub, payload) => {
  if (failWith) throw Object.assign(new Error('push failed'), { statusCode: failWith });
  sent.push({ endpoint: sub.endpoint, payload });
};

async function setup(opts: { password?: string } = {}) {
  db = memoryDb();
  sent = [];
  failWith = null;
  // Stunden heute + morgen, Prüfungen wie in Untis
  const tomorrow = '2026-12-03';
  await syncFromUntis(
    db,
    fakeSource({
      lessons: [...sampleLessons(), lesson({ id: 10, date: tomorrow, start: 815, end: 905, su: 'E1' }), lesson({ id: 11, date: tomorrow, start: 910, end: 1000, su: 'GGP', code: 'cancelled' })],
      exams: [...sampleExams(), exam({ date: tomorrow, start: 815, subject: 'E1', type: 'Test', name: 'Vokabeltest' })],
    }),
    TODAY,
  );
  const clock = clockAt(`${TODAY}T10:00:00`);
  app = buildApp({
    db,
    sync: new SyncService(db, null),
    clock,
    auth: { password: opts.password },
    push: { send: fakeSend, config: { subject: 'mailto:test@example.com', notifyTime: '19:00' } },
  });
}

const subjectId = async (name: string) => (await app.inject('/api/subjects')).json().find((s: { name: string }) => s.name === name).id as number;
const post = (url: string, payload: unknown) => app.inject({ method: 'POST', url, payload: payload as object });

describe('Noten', () => {
  beforeEach(() => setup());

  it('legt Noten an, prüft Eingaben und berechnet den Schnitt pro Fach', async () => {
    const e1 = await subjectId('E1');
    const ggp = await subjectId('GGP');
    expect((await post('/api/grades', { subjectId: e1, grade: 2, weight: 2, date: '2026-10-01', kind: 'Schularbeit' })).statusCode).toBe(201);
    await post('/api/grades', { subjectId: e1, grade: 5, date: '2026-11-01' });
    await post('/api/grades', { subjectId: ggp, grade: 5, date: '2026-10-01' });
    await post('/api/grades', { subjectId: ggp, grade: 5, date: '2026-11-01' });

    expect((await post('/api/grades', { subjectId: e1, grade: 6, date: '2026-11-01' })).statusCode).toBe(400);
    expect((await post('/api/grades', { subjectId: 9999, grade: 2, date: '2026-11-01' })).statusCode).toBe(400);

    const summary = (await app.inject('/api/grades/summary')).json();
    expect(summary.map((s: { subject: { name: string }; status: string; average: number }) => [s.subject.name, s.status, s.average])).toEqual([
      ['GGP', 'kritisch', 5],
      ['E1', 'gut', 3],
    ]);

    const list = (await app.inject(`/api/grades?subjectId=${e1}`)).json();
    expect(list).toHaveLength(2);
    expect((await app.inject({ method: 'DELETE', url: `/api/grades/${list[0].id}` })).statusCode).toBe(204);
  });
});

describe('Fehlstunden', () => {
  beforeEach(() => setup());

  it('trägt einen ganzen Fehltag pro Fach ein (ohne Entfall und ausgeblendete Fächer)', async () => {
    // Heute: GGP, E1, SYP1 (Vertretung) normal; LWS3 entfällt und ist ausgeblendet
    const res = await post('/api/absences/day', { date: TODAY, excused: true });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ created: 3, hours: 3 });

    expect((await post('/api/absences/day', { date: '2026-12-05' })).statusCode).toBe(400); // Samstag

    await app.inject({ method: 'PATCH', url: `/api/subjects/${await subjectId('E1')}`, payload: { maxAbsences: 4 } });
    await post('/api/absences', { date: '2026-11-20', hours: 2, subjectId: await subjectId('E1') });
    const summary = (await app.inject('/api/absences/summary')).json();
    expect(summary.totalHours).toBe(5);
    expect(summary.unexcusedHours).toBe(2);
    expect(summary.subjects[0]).toMatchObject({ subject: { name: 'E1' }, hours: 3, limit: 4, percent: 75, status: 'achtung' });
  });

  it('Planer: schließt Prüfungstage und Limit-Überschreitungen aus', async () => {
    await app.inject({ method: 'PATCH', url: `/api/subjects/${await subjectId('E1')}`, payload: { maxAbsences: 0 } });
    const plan = (await app.inject('/api/absences/planner?days=7')).json();
    const tomorrow = plan.days.find((d: { date: string }) => d.date === '2026-12-03');
    expect(tomorrow).toMatchObject({ rating: 'ausgeschlossen', cost: null });
    expect(plan.best).toEqual([]);
  });
});

describe('iCal-Export', () => {
  beforeEach(() => setup({ password: 'sehr-geheimes-passwort' }));

  it('liefert den Kalender über den geheimen Link ohne Login, alles andere bleibt geschützt', async () => {
    expect((await app.inject('/api/calendar')).statusCode).toBe(401);

    const cookie = (await post('/api/auth/login', { password: 'sehr-geheimes-passwort' })).cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const { path } = (await app.inject({ url: '/api/calendar', headers: { cookie } })).json();
    expect(path).toMatch(/^\/api\/calendar\/[A-Za-z0-9_-]{40,}\/manageit\.ics$/);

    const ics = await app.inject(path); // ohne Cookie
    expect(ics.statusCode).toBe(200);
    expect(ics.headers['content-type']).toContain('text/calendar');
    expect(ics.body).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics.body).toContain('SUMMARY:SA E1');
    expect(ics.body).toContain('DTSTART;TZID=Europe/Vienna:20261216T110000');
    expect(ics.body).toContain('SUMMARY:📚 Lernstart: SA E1');
    expect(ics.body.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect((await app.inject(`${path}?lernen=0`)).body).not.toContain('Lernstart');

    // Falscher Token → 404, neuer Link macht den alten ungültig
    expect((await app.inject(path.replace(/calendar\/./, 'calendar/X'))).statusCode).toBe(404);
    const rotated = (await app.inject({ method: 'POST', url: '/api/calendar/rotate', headers: { cookie } })).json();
    expect(rotated.path).not.toBe(path);
    expect((await app.inject(path)).statusCode).toBe(404);
    expect((await app.inject(rotated.path)).statusCode).toBe(200);
  });

  it('maskiert Sonderzeichen und faltet lange Zeilen UTF-8-sicher', () => {
    expect(escapeText('a,b;c\\d\nneu')).toBe('a\\,b\\;c\\\\d\\nneu');
    const folded = foldLine(`SUMMARY:${'ä'.repeat(60)}`);
    const parts = folded.split('\r\n');
    expect(parts.length).toBe(2);
    expect(parts[1].startsWith(' ')).toBe(true);
    expect(parts.every((p) => Buffer.byteLength(p) <= 75)).toBe(true);
    expect(parts.join('').replace(' ', '')).toBe(`SUMMARY:${'ä'.repeat(60)}`);
  });
});

describe('Push', () => {
  beforeEach(() => setup());
  const sub = (n: number) => ({ endpoint: `https://push.example.com/${n}`, keys: { p256dh: 'BPpublickeyxxxxxx', auth: 'authsecretxx' } });

  it('meldet Geräte an (nur https) und sendet eine Testnachricht', async () => {
    expect((await post('/api/push/subscribe', sub(1))).statusCode).toBe(201);
    expect((await post('/api/push/subscribe', sub(1))).statusCode).toBe(201); // doppelt → kein Duplikat
    expect((await post('/api/push/subscribe', { ...sub(2), endpoint: 'http://evil.local/x' })).statusCode).toBe(400);

    const status = (await app.inject('/api/push/status')).json();
    expect(status).toMatchObject({ devices: 1, notifyTime: '19:00' });
    expect(status.publicKey.length).toBeGreaterThan(40);

    const res = (await post('/api/push/test', {})).json();
    expect(res).toMatchObject({ sent: 1, total: 1 });
    const msg = JSON.parse(sent[0].payload);
    expect(msg.title).toContain('Test: ⚠️ Morgen');
    expect(msg.body).toContain('📝 Test: E1: Vokabeltest');
  });

  it('entfernt abgelaufene Geräte (410)', async () => {
    await post('/api/push/subscribe', sub(1));
    failWith = 410;
    expect((await post('/api/push/test', {})).json()).toMatchObject({ sent: 0, removed: 1 });
    expect((await app.inject('/api/push/status')).json().devices).toBe(0);
  });

  it('Abend-Benachrichtigung: erst ab der Uhrzeit, höchstens einmal pro Tag', async () => {
    await post('/api/push/subscribe', sub(1));
    let now = new Date(`${TODAY}T18:59:00`);
    const notifier = new EveningNotifier(db, fakeSend, { subject: 'mailto:x@example.com', notifyTime: '19:00' }, { clock: () => now });

    expect(await notifier.tick()).toBe(false);
    now = new Date(`${TODAY}T19:00:00`);
    expect(await notifier.tick()).toBe(true);
    expect(await notifier.tick()).toBe(false);
    expect(sent).toHaveLength(1);
    expect(notifier.lastSentDate()).toBe(TODAY);
  });
});

describe('composeEveningSummary', () => {
  const L = (start: string, subject: string, status: 'normal' | 'entfall' | 'vertretung' = 'normal', teacher: string | null = null) => ({
    start,
    end: `${start.slice(0, 2)}:50`,
    subject,
    status,
    teacher,
  });

  it('fasst morgen zusammen: Prüfungen, Stunden, Entfall, Vertretung, Lernen', () => {
    const msg = composeEveningSummary({
      dayLabel: 'Mo., 30.11.',
      lessons: [L('08:00', 'RISL'), L('09:00', 'AM', 'entfall'), L('10:00', 'SYP1', 'vertretung', 'PAZD'), L('11:00', 'D')],
      events: [{ type: 'schularbeit', title: 'SA E1', subject: 'E1' }, { type: 'hue', title: 'Bsp. 3', subject: 'AM' }],
      study: [{ title: 'WDH E1', daysLeft: 2 }, { title: '2. Test', daysLeft: 3 }, { title: 'Test X', daysLeft: 5 }],
    })!;
    expect(msg.title).toBe('⚠️ Morgen, Mo., 30.11.');
    expect(msg.body.split('\n')).toEqual([
      '📝 SA: SA E1',
      '📒 HÜ fällig: AM: Bsp. 3',
      '🏫 3 Stunden, 08:00–11:50',
      '❌ Entfall: AM 09:00',
      '🔄 Vertretung: SYP1 10:00 (PAZD)',
      '📚 Lernen: WDH E1 (in 2 Tagen), 2. Test (in 3 Tagen) +1',
    ]);
  });

  it('meldet nichts, wenn morgen nichts los ist, und feiert komplette Entfälle', () => {
    expect(composeEveningSummary({ dayLabel: 'Sa.', lessons: [], events: [], study: [] })).toBeNull();
    const msg = composeEveningSummary({ dayLabel: 'Fr.', lessons: [L('08:00', 'AM', 'entfall')], events: [], study: [] })!;
    expect(msg.body).toBe('🎉 Alle Stunden entfallen!');
  });
});
