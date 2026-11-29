/**
 * Datenbankschema (Drizzle ORM + SQLite).
 *
 * Drizzle beschreibt Tabellen als TypeScript-Code. Daraus entstehen:
 *   - Typen (z. B. `typeof events.$inferSelect`) → Autovervollständigung & Typprüfung
 *   - SQL-Migrationen (npm run db:generate → Ordner drizzle/)
 *
 * Datumswerte sind Text: Tage als "YYYY-MM-DD", Uhrzeiten als "HH:MM",
 * Zeitstempel als ISO-String. So bleiben sie lesbar und sortierbar.
 */
import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const EVENT_TYPES = ['test', 'schularbeit', 'praesentation', 'hue', 'sonstiges'] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_SOURCES = ['untis', 'manuell'] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];

export const LESSON_STATUSES = ['normal', 'entfall', 'vertretung', 'geaendert'] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

/** Fächer. Werden beim Sync automatisch angelegt; Einstellungen setzt du selbst. */
export const subjects = sqliteTable('subjects', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /** Kurzname aus Untis, z. B. "E1". Eindeutig – darüber erkennt der Sync ein Fach wieder. */
  name: text('name').notNull().unique(),
  longName: text('long_name'),
  untisId: integer('untis_id'),
  /** 1 (leicht) bis 5 (schwer) */
  difficulty: integer('difficulty').notNull().default(3),
  /** Lerntage für dieses Fach. null = Standard je nach Event-Typ (Phase 3). */
  studyDays: integer('study_days'),
  /** Maximal erlaubte Fehlstunden. null = keine Grenze eingetragen. */
  maxAbsences: integer('max_absences'),
  /** Ausgeblendet (z. B. Lernwerkstätten, die du nicht besuchst) */
  hidden: integer('hidden', { mode: 'boolean' }).notNull().default(false),
});

/** Einzelne Unterrichtsstunden. Kommen nur aus Untis. */
export const lessons = sqliteTable(
  'lessons',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    untisId: integer('untis_id').notNull(),
    subjectId: integer('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    date: text('date').notNull(),
    start: text('start').notNull(),
    end: text('end').notNull(),
    status: text('status', { enum: LESSON_STATUSES }).notNull().default('normal'),
    room: text('room'),
    teacher: text('teacher'),
    originalTeacher: text('original_teacher'),
    info: text('info'),
    updatedAt: text('updated_at').notNull().default(now),
  },
  (t) => [
    // Darüber erkennt der Sync eine Stunde wieder → Upsert statt Duplikat
    uniqueIndex('lessons_untis_key').on(t.untisId, t.date, t.start),
    index('lessons_date_idx').on(t.date),
  ],
);

/** Termine: Tests, Schularbeiten, Präsentationen, HÜs … aus Untis oder manuell. */
export const events = sqliteTable(
  'events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    subjectId: integer('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    type: text('type', { enum: EVENT_TYPES }).notNull(),
    date: text('date').notNull(),
    startTime: text('start_time'),
    endTime: text('end_time'),
    title: text('title').notNull(),
    description: text('description'),
    source: text('source', { enum: EVENT_SOURCES }).notNull(),
    /**
     * Nur bei Untis-Events gesetzt, z. B. "exam:20261216:1100:E1:SA".
     * Manuelle Events haben hier NULL → der Sync kann sie nie treffen oder überschreiben.
     */
    externalKey: text('external_key').unique(),
    /** Original-Kürzel aus Untis (z. B. "SA", "WDH") */
    untisType: text('untis_type'),
    done: integer('done', { mode: 'boolean' }).notNull().default(false),
    /** Eigene Lerntage nur für diesen Termin. null = automatisch (Lernplan, Phase 3). Gehört dir – der Sync ändert es nie. */
    studyDays: integer('study_days'),
    createdAt: text('created_at').notNull().default(now),
    updatedAt: text('updated_at').notNull().default(now),
  },
  (t) => [index('events_date_idx').on(t.date)],
);

/** Abwesenheiten (Fehlstunden). Werden manuell eingetragen. */
export const absences = sqliteTable(
  'absences',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    date: text('date').notNull(),
    /** Anzahl der versäumten Unterrichtsstunden */
    hours: integer('hours').notNull(),
    subjectId: integer('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    excused: integer('excused', { mode: 'boolean' }).notNull().default(false),
    note: text('note'),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [index('absences_date_idx').on(t.date)],
);

/** Noten (1 = Sehr gut … 5 = Nicht genügend). Werden manuell eingetragen. */
export const grades = sqliteTable(
  'grades',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    subjectId: integer('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    grade: integer('grade').notNull(),
    /** Gewichtung, z. B. 2 für Schularbeit, 1 für Test, 0.5 für Mitarbeit */
    weight: real('weight').notNull().default(1),
    date: text('date').notNull(),
    /** Art, z. B. "Schularbeit", "Test", "Mitarbeit" */
    kind: text('kind'),
    note: text('note'),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [index('grades_subject_idx').on(t.subjectId)],
);

/** Einfache Schlüssel-Wert-Einstellungen (z. B. iCal-Token, Push-Schlüssel) */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/** Geräte, die Push-Benachrichtigungen bekommen wollen */
export const pushSubscriptions = sqliteTable('push_subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /** Adresse beim Push-Dienst des Browsers (Google, Apple, Mozilla …) */
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: text('created_at').notNull().default(now),
});

/** Protokoll der Sync-Läufe. Dient auch als Sperre: höchstens ein Untis-Abruf pro Stunde. */
export const syncRuns = sqliteTable('sync_runs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  startedAt: text('started_at').notNull(),
  finishedAt: text('finished_at'),
  status: text('status', { enum: ['running', 'ok', 'partial', 'error'] }).notNull(),
  /** Verständliche Meldung bzw. Warnungen (nie Zugangsdaten) */
  message: text('message'),
  /** JSON mit Zählern (wie viele Stunden/Events angelegt, entfernt …) */
  stats: text('stats'),
});

export type Subject = typeof subjects.$inferSelect;
export type LessonRow = typeof lessons.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type AbsenceRow = typeof absences.$inferSelect;
export type SyncRun = typeof syncRuns.$inferSelect;
export type GradeRow = typeof grades.$inferSelect;
