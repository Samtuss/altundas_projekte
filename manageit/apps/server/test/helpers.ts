/**
 * Testdaten, nachgebaut nach den echten Untis-Antworten deiner Schule (Phase-1-Ausgabe).
 */
import type { Exam, Lesson } from 'webuntis';
import { createDb } from '../src/db/index.js';
import type { UntisSource } from '../src/untis/source.js';

export const TODAY = '2026-12-02'; // Mittwoch
export const clockAt = (iso: string) => () => new Date(iso);

const toUntis = (iso: string) => Number(iso.replaceAll('-', ''));

export function lesson(p: {
  id: number;
  date?: string;
  start: number;
  end: number;
  su: string;
  te?: { name: string; orgname?: string }[];
  ro?: string;
  code?: 'cancelled' | 'irregular';
}): Lesson {
  return {
    id: p.id,
    date: toUntis(p.date ?? TODAY),
    startTime: p.start,
    endTime: p.end,
    kl: [{ id: 1, name: '4BHIF', longname: 'Informatik' }],
    te: (p.te ?? [{ name: 'GROE' }]).map((t, i) => ({ id: 100 + i, name: t.name, longname: t.name, orgname: t.orgname, orgid: t.orgname ? 999 : undefined })),
    su: [{ id: p.su.length, name: p.su, longname: `${p.su} lang` }],
    ro: [{ id: 73, name: p.ro ?? 'D102', longname: p.ro ?? 'D102' }],
    lsnumber: 1,
    activityType: 'Unterricht',
    code: p.code,
  };
}

export function exam(p: { date: string; start: number; subject: string; type: string; name?: string }): Exam {
  return {
    id: 0, // so liefert es Untis wirklich
    examType: p.type,
    name: p.name ?? p.subject,
    studentClass: ['4BHIF'],
    assignedStudents: [],
    examDate: toUntis(p.date),
    startTime: p.start,
    endTime: p.start + 145,
    subject: p.subject,
    teachers: ['GROE'],
    rooms: ['D305'],
    text: '',
  };
}

export const sampleLessons = (): Lesson[] => [
  lesson({ id: 1, start: 815, end: 905, su: 'GGP' }),
  lesson({ id: 2, start: 1100, end: 1150, su: 'E1' }),
  lesson({ id: 3, start: 1535, end: 1625, su: 'SYP1', te: [{ name: 'PAZD' }, { name: 'PAZD', orgname: 'PUTZ' }] }),
  lesson({ id: 4, start: 1625, end: 1715, su: 'LWS3', ro: 'D004', code: 'cancelled' }),
];

export const sampleExams = (): Exam[] => [
  exam({ date: '2026-12-16', start: 1100, subject: 'E1', type: 'SA' }),
  exam({ date: '2026-12-18', start: 815, subject: 'WMC_1', type: 'Test', name: '2. Test' }),
];

/** Fake-Untis: liefert, was im Objekt steht; ein Error-Wert wird geworfen. */
export function fakeSource(data: { lessons?: Lesson[] | Error; exams?: Exam[] | Error }): UntisSource {
  const give = async <T>(v: T[] | Error | undefined): Promise<T[]> => {
    if (v instanceof Error) throw v;
    return v ?? [];
  };
  return { fetchTimetable: () => give(data.lessons), fetchExams: () => give(data.exams) };
}

export const memoryDb = () => createDb(':memory:');
