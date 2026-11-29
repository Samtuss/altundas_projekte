import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { events, lessons, subjects } from '../src/db/schema.js';
import { syncFromUntis } from '../src/sync/sync.js';
import { exam, fakeSource, memoryDb, sampleExams, sampleLessons, TODAY } from './helpers.js';

describe('syncFromUntis', () => {
  it('legt Stunden, Fächer und Prüfungen an und erkennt Entfall/Vertretung', async () => {
    const db = memoryDb();
    const { stats, warnings } = await syncFromUntis(db, fakeSource({ lessons: sampleLessons(), exams: sampleExams() }), TODAY);

    expect(warnings).toEqual([]);
    expect(stats.lessons).toEqual({ upserted: 4, removed: 0 });
    expect(stats.exams).toEqual({ upserted: 2, removed: 0 });
    // GGP, E1, SYP1, LWS3 aus dem Stundenplan + WMC_1 nur aus den Prüfungen
    expect(db.select().from(subjects).all().map((s) => s.name).sort()).toEqual(['E1', 'GGP', 'LWS3', 'SYP1', 'WMC_1']);

    const byStart = Object.fromEntries(db.select().from(lessons).all().map((l) => [l.start, l]));
    expect(byStart['08:15'].status).toBe('normal');
    expect(byStart['15:35']).toMatchObject({ status: 'vertretung', teacher: 'PAZD', originalTeacher: 'PUTZ' });
    expect(byStart['16:25'].status).toBe('entfall');

    const sa = db.select().from(events).where(eq(events.untisType, 'SA')).get()!;
    expect(sa).toMatchObject({ type: 'schularbeit', title: 'SA E1', date: '2026-12-16', startTime: '11:00', source: 'untis' });
  });

  it('erzeugt beim zweiten Lauf keine Duplikate', async () => {
    const db = memoryDb();
    const src = fakeSource({ lessons: sampleLessons(), exams: sampleExams() });
    await syncFromUntis(db, src, TODAY);
    await syncFromUntis(db, src, TODAY);

    expect(db.select().from(lessons).all()).toHaveLength(4);
    expect(db.select().from(events).all()).toHaveLength(2);
    expect(db.select().from(subjects).all()).toHaveLength(5);
  });

  it('überschreibt und löscht nie manuelle Events', async () => {
    const db = memoryDb();
    const manual = db
      .insert(events)
      .values({ type: 'hue', date: '2026-12-16', title: 'Englisch-HÜ', source: 'manuell' })
      .returning()
      .get();

    // Untis liefert gar keine Prüfungen → der Sync räumt Untis-Events auf, aber nicht diese
    await syncFromUntis(db, fakeSource({ lessons: [], exams: [] }), TODAY);
    expect(db.select().from(events).where(eq(events.id, manual.id)).get()).toEqual(manual);
  });

  it('behält "erledigt", aktualisiert aber Daten aus Untis', async () => {
    const db = memoryDb();
    await syncFromUntis(db, fakeSource({ exams: sampleExams() }), TODAY);
    db.update(events).set({ done: true }).where(eq(events.untisType, 'Test')).run();

    const changed = sampleExams();
    changed[1].name = '2. Test (Kapitel 3–5)';
    await syncFromUntis(db, fakeSource({ exams: changed }), TODAY);

    const test = db.select().from(events).where(eq(events.untisType, 'Test')).get()!;
    expect(test).toMatchObject({ done: true, title: '2. Test (Kapitel 3–5)' });
  });

  it('entfernt abgesagte Prüfungen, behält aber vergangene', async () => {
    const db = memoryDb();
    const past = exam({ date: '2026-11-20', start: 815, subject: 'E1', type: 'Test' });
    // Erster Lauf "in der Vergangenheit", damit die alte Prüfung in der DB landet
    await syncFromUntis(db, fakeSource({ exams: [past, ...sampleExams()] }), '2026-11-15');

    // Jetzt ist die SA aus Untis verschwunden
    const { stats } = await syncFromUntis(db, fakeSource({ exams: [sampleExams()[1]] }), TODAY);

    expect(stats.exams).toEqual({ upserted: 1, removed: 1 });
    expect(db.select().from(events).all().map((e) => e.date).sort()).toEqual(['2026-11-20', '2026-12-18']);
  });

  it('entfernt Stunden, die Untis nicht mehr liefert, aber nur im abgefragten Zeitraum', async () => {
    const db = memoryDb();
    await syncFromUntis(db, fakeSource({ lessons: sampleLessons() }), TODAY);
    const { stats } = await syncFromUntis(db, fakeSource({ lessons: sampleLessons().slice(0, 2) }), TODAY);
    expect(stats.lessons).toEqual({ upserted: 2, removed: 2 });

    // Woche später synchronisieren → die alten Stunden liegen außerhalb und bleiben
    await syncFromUntis(db, fakeSource({ lessons: [] }), '2026-12-09');
    expect(db.select().from(lessons).all()).toHaveLength(2);
  });

  it('lässt bei fehlgeschlagener Prüfungs-Abfrage die vorhandenen Prüfungen in Ruhe', async () => {
    const db = memoryDb();
    await syncFromUntis(db, fakeSource({ exams: sampleExams() }), TODAY);
    const { stats, warnings } = await syncFromUntis(
      db,
      fakeSource({ lessons: sampleLessons(), exams: new Error('Keine Berechtigung') }),
      TODAY,
    );

    expect(warnings).toEqual(['Prüfungen: Keine Berechtigung']);
    expect(stats.exams).toBeNull();
    expect(stats.lessons?.upserted).toBe(4);
    expect(db.select().from(events).all()).toHaveLength(2);
  });

  it('wirft, wenn beide Abfragen fehlschlagen', async () => {
    const db = memoryDb();
    await expect(
      syncFromUntis(db, fakeSource({ lessons: new Error('weg'), exams: new Error('auch weg') }), TODAY),
    ).rejects.toThrow('Stundenplan: weg | Prüfungen: auch weg');
  });

  it('blendet Lernwerkstätten (LWS…) beim Anlegen automatisch aus', async () => {
    const db = memoryDb();
    await syncFromUntis(db, fakeSource({ lessons: sampleLessons() }), TODAY);
    const hidden = db.select().from(subjects).where(eq(subjects.hidden, true)).all();
    expect(hidden.map((s) => s.name)).toEqual(['LWS3']);
  });

  it('lässt deine Fach-Einstellungen beim Sync unverändert', async () => {
    const db = memoryDb();
    await syncFromUntis(db, fakeSource({ lessons: sampleLessons() }), TODAY);
    // z. B. LWS3 doch wieder einblenden
    db.update(subjects).set({ difficulty: 5, hidden: false, maxAbsences: 20 }).where(eq(subjects.name, 'LWS3')).run();

    await syncFromUntis(db, fakeSource({ lessons: sampleLessons() }), TODAY);
    expect(db.select().from(subjects).where(eq(subjects.name, 'LWS3')).get()).toMatchObject({
      difficulty: 5,
      hidden: false,
      maxAbsences: 20,
    });
  });
});
