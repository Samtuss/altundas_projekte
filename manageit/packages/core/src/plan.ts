/**
 * Lernplan-Logik von ManageIT.
 *
 * Idee in drei Schritten:
 *  1. Für jeden Termin: Wie viele Lerntage brauche ich? (studyDaysFor)
 *     → geplanter Start = Termin − Lerntage
 *  2. Den Aufwand (Stunden) gleichmäßig auf diese Tage verteilen.
 *     Wird ein Tag zu voll (> maxHoursPerDay), fängt der spätere Termin früher an.
 *  3. Daraus ergeben sich: Lernlast pro Tag (weekLoad) und
 *     die Liste "Heute anfangen mit …" (studyToday).
 *
 * Alle Funktionen sind "rein": gleiche Eingabe → gleiche Ausgabe, keine Seiteneffekte.
 */
import { addDays, daysBetween, diffDays, maxDate } from './dates.js';
import { DEFAULT_SETTINGS, difficultyFactor, type EventType, type PlanSettings } from './settings.js';

export interface PlanEvent {
  id: number;
  type: EventType;
  /** Tag des Termins, "YYYY-MM-DD" */
  date: string;
  title: string;
  subjectId: number | null;
  done: boolean;
  /** Eigene Lerntage nur für diesen Termin (null = automatisch) */
  studyDays?: number | null;
}

export interface PlanSubject {
  id: number;
  name: string;
  /** 1 (leicht) – 5 (schwer) */
  difficulty: number;
  /** Eigene Lerntage für Tests/Schularbeiten in diesem Fach (null = automatisch) */
  studyDays: number | null;
}

/** Wie die Lerntage zustande kamen – damit die App es erklären kann */
export type StudyDaysSource = 'event' | 'subject' | 'default';

export interface PlannedItem {
  eventId: number;
  title: string;
  type: EventType;
  date: string;
  subjectId: number | null;
  subjectName: string | null;
  difficulty: number;
  studyDays: number;
  studyDaysSource: StudyDaysSource;
  /** Gesamtaufwand in Stunden */
  effortHours: number;
  /** Start laut Formel: Termin − Lerntage */
  plannedStart: string;
  /** Tatsächlich empfohlener Start (früher, wenn sonst Tage überladen wären; nie vor heute) */
  start: string;
  /** Um so viele Tage wurde der Start wegen voller Tage vorverlegt */
  movedEarlierBy: number;
  /** Geplanter Start liegt schon in der Vergangenheit → du bist spät dran */
  late: boolean;
  /** Lernstunden pro Tag zwischen start und Termin */
  hoursPerDay: number;
}

export interface DayLoad {
  date: string;
  hours: number;
  overloaded: boolean;
  items: { eventId: number; title: string; hours: number }[];
}

export interface StudyPlan {
  today: string;
  items: PlannedItem[];
  /** Lernstunden pro Tag (nur Tage mit Last) */
  load: Map<string, DayLoad>;
  settings: PlanSettings;
}

const PRUEFUNG: EventType[] = ['test', 'schularbeit'];
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Lerntage für einen Termin. Reihenfolge:
 *  1. eigene Lerntage beim Termin
 *  2. eigene Lerntage beim Fach (nur für Tests und Schularbeiten)
 *  3. Standard je Typ × Schwierigkeitsfaktor (mindestens 1 Tag)
 */
export function studyDaysFor(
  event: Pick<PlanEvent, 'type' | 'studyDays'>,
  subject: Pick<PlanSubject, 'difficulty' | 'studyDays'> | null | undefined,
  settings: PlanSettings = DEFAULT_SETTINGS,
): { days: number; source: StudyDaysSource } {
  if (event.studyDays != null) return { days: Math.max(0, event.studyDays), source: 'event' };
  if (subject?.studyDays != null && PRUEFUNG.includes(event.type)) return { days: Math.max(0, subject.studyDays), source: 'subject' };
  const factor = difficultyFactor(subject?.difficulty ?? 3);
  return { days: Math.max(1, Math.round(settings.defaultStudyDays[event.type] * factor)), source: 'default' };
}

/** Aufwand in Stunden: Standard je Typ × Schwierigkeitsfaktor */
export function effortFor(type: EventType, difficulty: number, settings: PlanSettings = DEFAULT_SETTINGS): number {
  return round1(settings.effortHours[type] * difficultyFactor(difficulty));
}

/**
 * Erstellt den Lernplan für alle offenen, zukünftigen Termine.
 *
 * Verteilung: Termine werden nach Datum abgearbeitet (der nächste zuerst – der hat am
 * wenigsten Spielraum). Würde ein Termin einen Tag über maxHoursPerDay bringen, wird sein
 * Start Tag für Tag vorverlegt (höchstens maxExtraDays, nie vor heute). Mehr Tage =
 * weniger Stunden pro Tag.
 */
export function buildStudyPlan(
  events: PlanEvent[],
  subjects: PlanSubject[],
  today: string,
  settings: PlanSettings = DEFAULT_SETTINGS,
): StudyPlan {
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const load = new Map<string, DayLoad>();
  const hoursOn = (day: string) => load.get(day)?.hours ?? 0;

  // Passt ein Termin mit diesem Start, ohne einen Tag zu überladen?
  const fits = (start: string, date: string, effort: number) => {
    const days = daysBetween(start, date);
    const perDay = effort / days.length;
    return days.every((d) => hoursOn(d) + perDay <= settings.maxHoursPerDay + 1e-9);
  };

  const upcoming = events
    .filter((e) => !e.done && e.date > today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

  const items: PlannedItem[] = [];
  for (const e of upcoming) {
    const subject = e.subjectId != null ? subjectById.get(e.subjectId) : undefined;
    const difficulty = subject?.difficulty ?? 3;
    const { days, source } = studyDaysFor(e, subject, settings);
    const effort = effortFor(e.type, difficulty, settings);
    const plannedStart = addDays(e.date, -days);
    const late = plannedStart < today;

    let start = maxDate(plannedStart, today);
    let moved = 0;
    if (days > 0) {
      while (!fits(start, e.date, effort) && moved < settings.maxExtraDays && start > today) {
        start = addDays(start, -1);
        moved++;
      }
    }

    // Last eintragen (bei 0 Lerntagen gibt es nichts zu verteilen)
    const window = days > 0 ? daysBetween(start, e.date) : [];
    const perDay = window.length ? effort / window.length : 0;
    for (const d of window) {
      const entry = load.get(d) ?? { date: d, hours: 0, overloaded: false, items: [] };
      entry.hours += perDay; // ungerundet – gerundet wird erst bei der Ausgabe
      entry.items.push({ eventId: e.id, title: e.title, hours: round1(perDay) });
      entry.overloaded = entry.hours > settings.maxHoursPerDay + 1e-9;
      load.set(d, entry);
    }

    items.push({
      eventId: e.id,
      title: e.title,
      type: e.type,
      date: e.date,
      subjectId: e.subjectId,
      subjectName: subject?.name ?? null,
      difficulty,
      studyDays: days,
      studyDaysSource: source,
      effortHours: effort,
      plannedStart,
      start: days > 0 ? start : e.date,
      movedEarlierBy: moved,
      late,
      hoursPerDay: round1(perDay),
    });
  }

  return { today, items, load, settings };
}

/** Lernlast für `days` Tage ab `from` (auch Tage ohne Last, mit 0 Stunden) */
export function weekLoad(plan: StudyPlan, from: string, days = 7): DayLoad[] {
  return Array.from({ length: days }, (_, i) => addDays(from, i)).map((date) => {
    const entry = plan.load.get(date);
    return entry ? { ...entry, hours: round1(entry.hours), items: [...entry.items] } : { date, hours: 0, overloaded: false, items: [] };
  });
}

export interface TodayItem extends PlannedItem {
  /** Tage bis zum Termin (morgen = 1) */
  daysLeft: number;
  /** Lerntag x von y */
  dayNumber: number;
  totalDays: number;
  /** Erster Lerntag heute? → "Heute anfangen mit …" */
  startsToday: boolean;
}

/**
 * "Heute lernen": alle Termine, deren Lernzeitraum heute läuft.
 * Sortiert nach Dringlichkeit: weniger Tage übrig zuerst, dann mehr Stunden pro Tag.
 */
export function studyToday(plan: StudyPlan): TodayItem[] {
  const { today } = plan;
  return plan.items
    .filter((i) => i.studyDays > 0 && i.start <= today && today < i.date)
    .map((i) => ({
      ...i,
      daysLeft: diffDays(today, i.date),
      dayNumber: diffDays(i.start, today) + 1,
      totalDays: diffDays(i.start, i.date),
      startsToday: i.start === today,
    }))
    .sort((a, b) => a.daysLeft - b.daysLeft || b.hoursPerDay - a.hoursPerDay);
}

/** Kurze, verständliche Erklärung zu einem Plan-Eintrag (für die App) */
export function explainItem(i: PlannedItem): string {
  const fmt = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
  if (i.studyDays === 0) return 'Keine Lernzeit eingeplant.';
  const parts = [`${i.studyDays} Lerntage, ca. ${i.hoursPerDay} h pro Tag`];
  if (i.late) parts.push(`eigentlich ab ${fmt(i.plannedStart)} – du bist spät dran, fang sofort an`);
  else if (i.movedEarlierBy > 0) parts.push(`${i.movedEarlierBy} Tag(e) früher starten (ab ${fmt(i.start)}), weil sich sonst zu viel staut`);
  return parts.join(' · ');
}
