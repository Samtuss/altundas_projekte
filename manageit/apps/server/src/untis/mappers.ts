/**
 * Reine Funktionen, die Untis-Rohdaten in unser eigenes Format übersetzen.
 * "Rein" heißt: kein Netzwerk, keine DB → leicht zu testen.
 */
import type { Exam, Lesson } from 'webuntis';
import { untisDateToIso, untisTimeToHHMM } from '../lib/dates.js';
import type { EventType, LessonStatus } from '../db/schema.js';

export interface MappedSubject {
  untisId?: number;
  name: string;
  longName?: string;
}

export interface MappedLesson {
  untisId: number;
  subject: MappedSubject | null;
  date: string;
  start: string;
  end: string;
  status: LessonStatus;
  room: string | null;
  teacher: string | null;
  /** Bei Vertretung: wer eigentlich unterrichten würde */
  originalTeacher: string | null;
  info: string | null;
}

export function lessonStatus(l: Lesson): LessonStatus {
  if (l.code === 'cancelled') return 'entfall';
  // orgname/orgid = "ursprünglich". Ist es beim Lehrer gesetzt, wurde der Lehrer ersetzt.
  if (l.te?.some((t) => t.orgname || t.orgid)) return 'vertretung';
  if (l.code === 'irregular' || l.ro?.some((r) => r.orgname || r.orgid)) return 'geaendert';
  return 'normal';
}

const joinNames = (list: { name: string }[] | undefined) => (list?.length ? list.map((x) => x.name).join(', ') : null);

export function mapLesson(l: Lesson): MappedLesson {
  const su = l.su?.[0];
  const originals = l.te?.filter((t) => t.orgname).map((t) => t.orgname!) ?? [];
  const info = [l.substText, l.info, l.lstext].filter(Boolean).join(' · ');
  return {
    untisId: l.id,
    subject: su ? { untisId: su.id, name: su.name, longName: su.longname } : null,
    date: untisDateToIso(l.date),
    start: untisTimeToHHMM(l.startTime),
    end: untisTimeToHHMM(l.endTime),
    status: lessonStatus(l),
    room: joinNames(l.ro),
    // Doppelte Namen entfernen (Untis liefert z. B. "PAZD, PAZD", wenn PAZD eine Vertretung übernimmt)
    teacher: l.te?.length ? [...new Set(l.te.map((t) => t.name))].join(', ') : null,
    originalTeacher: originals.length ? originals.join(', ') : null,
    info: info || null,
  };
}

/**
 * Untis-Prüfungsart → unser Event-Typ. Die Kürzel legt jede Schule selbst fest;
 * diese hier kommen von deiner Schule. Unbekannte Kürzel landen bei "sonstiges".
 */
export const EXAM_TYPE_MAP: Record<string, EventType> = {
  sa: 'schularbeit',
  schularbeit: 'schularbeit',
  test: 'test',
  wdh: 'test', // Wiederholung → wie ein normaler Test
  'm. prüfung': 'test', // mündliche Prüfung
  'mündliche prüfung': 'test',
  präs: 'praesentation',
  praes: 'praesentation',
  präsentation: 'praesentation',
  referat: 'praesentation',
};

/**
 * Fächer, die beim ersten Auftauchen automatisch ausgeblendet werden, weil sie kein
 * Pflichtunterricht sind. LWS = Lernwerkstatt (freiwillige Nachhilfe).
 * Gilt nur beim Anlegen – blendest du so ein Fach wieder ein, bleibt es sichtbar.
 */
export const HIDDEN_BY_DEFAULT: RegExp[] = [/^LWS/i];

export const isHiddenByDefault = (subjectName: string) => HIDDEN_BY_DEFAULT.some((re) => re.test(subjectName));

export function mapExamType(untisType: string | undefined): EventType {
  return EXAM_TYPE_MAP[(untisType ?? '').trim().toLowerCase()] ?? 'sonstiges';
}

export interface MappedExam {
  /** Eindeutiger Schlüssel. Untis liefert bei Prüfungen id=0, darum bauen wir ihn selbst. */
  externalKey: string;
  subjectName: string | null;
  type: EventType;
  untisType: string | null;
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  description: string | null;
}

export function mapExam(e: Exam): MappedExam {
  const subject = e.subject?.trim() || null;
  const untisType = e.examType?.trim() || null;
  // Bei SAs heißt die Prüfung oft nur wie das Fach ("E1") → dann "SA E1" als Titel.
  const name = e.name?.trim();
  const title = name && name !== subject ? name : [untisType ?? 'Prüfung', subject].filter(Boolean).join(' ');
  const details = [
    e.text?.trim(),
    e.teachers?.length ? `Lehrer: ${e.teachers.join(', ')}` : '',
    e.rooms?.length ? `Raum: ${e.rooms.join(', ')}` : '',
  ].filter(Boolean);

  return {
    externalKey: ['exam', e.examDate, e.startTime, subject ?? '-', untisType ?? '-'].join(':'),
    subjectName: subject,
    type: mapExamType(untisType ?? undefined),
    untisType,
    date: untisDateToIso(e.examDate),
    startTime: untisTimeToHHMM(e.startTime),
    endTime: untisTimeToHHMM(e.endTime),
    title,
    description: details.length ? details.join('\n') : null,
  };
}
