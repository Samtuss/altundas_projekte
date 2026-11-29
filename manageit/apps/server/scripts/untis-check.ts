/**
 * ManageIT – Phase 1: Untis-Verbindungstest
 *
 * Loggt sich bei WebUntis ein und gibt aus:
 *   1. den heutigen Stundenplan
 *   2. Prüfungen der nächsten 30 Tage
 *   3. Hausübungen der nächsten 14 Tage
 *
 * Aufruf (im Ordner manageit):
 *   npm run untis:check            → lesbare Ausgabe
 *   npm run untis:check -- --raw   → zusätzlich die Rohdaten als JSON
 *   npm run untis:check -- --date=2026-12-01   → anderen Tag statt "heute" verwenden
 *
 * Die Zugangsdaten kommen aus manageit/.env. Login, Fehlerbehandlung und
 * Umrechnung der Daten liegen in src/untis/ und werden auch vom Server benutzt.
 */
import type { Exam, Lesson } from 'webuntis';
import { loadDotEnv } from '../src/config.js';
import { createClient, readUntisConfig, toUntisError, withSession, type UntisConfig } from '../src/untis/client.js';
import { mapExam, mapLesson } from '../src/untis/mappers.js';
import { addDays, fromIsoDate, toIsoDate, untisDateToIso } from '../src/lib/dates.js';

const RAW = process.argv.includes('--raw');

function fail(title: string, details: string): never {
  console.error(`\n❌ ${title}\n${details}\n`);
  process.exit(1);
}

function readConfig(): UntisConfig {
  loadDotEnv();
  const result = readUntisConfig();
  if (!result.ok) {
    fail(
      'Konfiguration unvollständig',
      `Folgende Werte fehlen in der .env:\n  - ${result.missing.join('\n  - ')}\n\n` +
        'Kopiere .env.example nach .env (im Ordner manageit) und fülle die Werte aus.',
    );
  }
  return result.config;
}

// ─── Ausgabe ─────────────────────────────────────────────────────────────────

const fmtDate = (iso: string) =>
  fromIsoDate(iso).toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

const STATUS_LABEL = { normal: '', entfall: '❌ ENTFALL', vertretung: '🔄 VERTRETUNG', geaendert: '✏️  GEÄNDERT' };

function section(title: string) {
  console.log(`\n━━━ ${title} ${'━'.repeat(Math.max(0, 60 - title.length))}`);
}

function printRaw(label: string, data: unknown) {
  if (!RAW) return;
  console.log(`\n  [raw] ${label}:`);
  console.log(JSON.stringify(data, null, 2).replace(/^/gm, '    '));
}

function printTimetable(lessons: Lesson[]) {
  if (lessons.length === 0) {
    console.log('  (keine Stunden – Wochenende, Ferien oder kein Stundenplan freigegeben)');
    return;
  }
  for (const l of lessons.map(mapLesson).sort((a, b) => a.start.localeCompare(b.start))) {
    const teacher = l.originalTeacher ? `${l.teacher} (statt ${l.originalTeacher})` : (l.teacher ?? '-');
    console.log(
      `  ${l.start}–${l.end}  ${(l.subject?.name ?? '?').padEnd(8)} Raum ${(l.room ?? '-').padEnd(10)} ${teacher.padEnd(12)} ${STATUS_LABEL[l.status]}`,
    );
    if (l.info) console.log(`                  ↳ ${l.info}`);
  }
}

function printExams(exams: Exam[]) {
  if (exams.length === 0) {
    console.log('  (keine Prüfungen eingetragen)');
    return;
  }
  const mapped = exams.map(mapExam).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  for (const e of mapped) {
    console.log(`  ${fmtDate(e.date)} ${e.startTime}  ${(e.subjectName ?? '?').padEnd(8)} [${e.untisType ?? 'Prüfung'} → ${e.type}] ${e.title}`);
  }
}

interface HomeworkData {
  homeworks: { id: number; lessonId: number; date: number; dueDate: number; text: string; remark: string; completed: boolean }[];
  lessons: { id: number; subject: string; lessonType: string }[];
}

function printHomework(data: HomeworkData, from: string, to: string) {
  const subjectOf = new Map(data.lessons?.map((l) => [l.id, l.subject]) ?? []);
  const relevant = data.homeworks
    .map((h) => ({ ...h, due: untisDateToIso(h.dueDate) }))
    .filter((h) => h.due >= from && h.due <= to)
    .sort((a, b) => a.due.localeCompare(b.due));

  if (relevant.length === 0) {
    console.log('  (keine Hausübungen eingetragen)');
    return;
  }
  for (const h of relevant) {
    console.log(`  ${h.completed ? '✅' : '⬜'} fällig ${fmtDate(h.due)}  ${(subjectOf.get(h.lessonId) ?? '?').padEnd(8)} ${h.text}`);
    if (h.remark) console.log(`                  ↳ ${h.remark}`);
  }
}

// ─── Hauptprogramm ───────────────────────────────────────────────────────────

async function main() {
  const cfg = readConfig();
  const dateArg = process.argv.find((a) => a.startsWith('--date='))?.slice(7);
  if (dateArg && !/^\d{4}-\d{2}-\d{2}$/.test(dateArg)) fail('Ungültiges Datum', 'Format: --date=JJJJ-MM-TT');
  const today = dateArg ?? toIsoDate(new Date());

  console.log(`ManageIT · Untis-Check`);
  console.log(`Server: ${cfg.server} · Schule: ${cfg.school} · Benutzer: ${cfg.username}`);
  console.log(`Login per ${cfg.secret ? 'Secret' : 'Passwort'} ...`);

  const untis = createClient(cfg);
  try {
    await untis.login();
  } catch (err) {
    const e = toUntisError(err, cfg);
    fail('Login fehlgeschlagen', `${e.message}\n(Technisch: ${e.technical})`);
  }
  console.log('✅ Login erfolgreich');

  // Jede Abfrage läuft für sich: Wenn z. B. Prüfungen gesperrt sind,
  // sehen wir trotzdem Stundenplan und HÜs.
  let problems = 0;
  async function step(title: string, fn: () => Promise<void>) {
    section(title);
    try {
      await withSession(untis, fn, () => console.warn('  ⚠ Session abgelaufen, logge neu ein ...'));
    } catch (err) {
      problems++;
      const e = toUntisError(err, cfg);
      console.log(`  ⚠ ${e.kind === 'unknown' ? 'Abfrage fehlgeschlagen.' : e.message}`);
      console.log(`    (Technisch: ${e.technical})`);
    }
  }

  await step(`Stundenplan ${fmtDate(today)}`, async () => {
    const lessons = await untis.getOwnTimetableFor(fromIsoDate(today));
    printTimetable(lessons);
    printRaw('Stundenplan', lessons);
  });

  const examEnd = addDays(today, 30);
  await step(`Prüfungen bis ${fmtDate(examEnd)}`, async () => {
    const exams = await untis.getExamsForRange(fromIsoDate(today), fromIsoDate(examEnd));
    printExams(exams);
    printRaw('Prüfungen', exams);
  });

  const hwEnd = addDays(today, 14);
  await step(`Hausübungen fällig bis ${fmtDate(hwEnd)}`, async () => {
    // Untis filtert nach dem Tag, an dem die HÜ *aufgegeben* wurde. Darum holen wir
    // auch die letzten 14 Tage und filtern danach selbst nach dem Fälligkeitsdatum.
    // Die Bibliothek liefert hier (anders als ihr Typ behauptet) { homeworks, lessons, ... }.
    const data = (await untis.getHomeWorksFor(fromIsoDate(addDays(today, -14)), fromIsoDate(hwEnd))) as unknown as HomeworkData;
    printHomework(data, today, hwEnd);
    printRaw('Hausübungen', data);
  });

  await untis.logout().catch(() => {});
  console.log(`\n${problems === 0 ? '✅ Fertig.' : `⚠ Fertig mit ${problems} Problem(en).`}`);
  if (!RAW) console.log('Tipp: Mit "npm run untis:check -- --raw" siehst du die Rohdaten, die Untis liefert.');
}

main().catch((err) => {
  // Letztes Sicherheitsnetz: nie das Error-Objekt ausgeben (könnte Zugangsdaten enthalten).
  fail('Unerwarteter Fehler', String((err as Error)?.message ?? 'unbekannt').slice(0, 300));
});
