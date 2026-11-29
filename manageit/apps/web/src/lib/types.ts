/** Typen der Backend-Antworten (siehe apps/server/src/routes). */

export type EventType = 'test' | 'schularbeit' | 'praesentation' | 'hue' | 'sonstiges';
export type LessonStatus = 'normal' | 'entfall' | 'vertretung' | 'geaendert';

export interface SubjectRef {
  id: number;
  name: string;
  longName: string | null;
}

export interface Subject extends SubjectRef {
  untisId: number | null;
  difficulty: number;
  studyDays: number | null;
  maxAbsences: number | null;
  hidden: boolean;
}

export interface Lesson {
  id: number;
  date: string;
  start: string;
  end: string;
  status: LessonStatus;
  room: string | null;
  teacher: string | null;
  originalTeacher: string | null;
  info: string | null;
  subject: SubjectRef | null;
}

export interface Timetable {
  weekStart: string;
  weekEnd: string;
  days: { date: string; lessons: Lesson[] }[];
}

export interface SchoolEvent {
  id: number;
  subjectId: number | null;
  type: EventType;
  date: string;
  startTime: string | null;
  endTime: string | null;
  title: string;
  description: string | null;
  source: 'untis' | 'manuell';
  untisType: string | null;
  done: boolean;
  studyDays: number | null;
  subject: SubjectRef | null;
}

export interface EventInput {
  type: EventType;
  date: string;
  title: string;
  startTime?: string | null;
  endTime?: string | null;
  description?: string | null;
  subjectId?: number | null;
  done?: boolean;
  studyDays?: number | null;
}

export interface PlanItem {
  eventId: number;
  title: string;
  type: EventType;
  date: string;
  subjectName: string | null;
  studyDays: number;
  effortHours: number;
  plannedStart: string;
  start: string;
  movedEarlierBy: number;
  late: boolean;
  hoursPerDay: number;
  hint: string;
}

export interface TodayItem extends PlanItem {
  daysLeft: number;
  dayNumber: number;
  totalDays: number;
  startsToday: boolean;
}

export interface DayLoad {
  date: string;
  hours: number;
  overloaded: boolean;
  items: { eventId: number; title: string; hours: number }[];
}

export interface Plan {
  today: string;
  settings: { maxHoursPerDay: number };
  studyToday: TodayItem[];
  load: DayLoad[];
  items: PlanItem[];
}

export interface SyncStatus {
  configured: boolean;
  running: boolean;
  lastRun: { status: 'running' | 'ok' | 'partial' | 'error'; startedAt: string; finishedAt: string | null; message: string | null } | null;
  lastSuccessAt: string | null;
  nextAllowedAt: string | null;
}

export interface GradeRow {
  id: number;
  subjectId: number;
  grade: number;
  weight: number;
  date: string;
  kind: string | null;
  note: string | null;
  subject: SubjectRef;
}

export interface GradeSummary {
  subjectId: number;
  subject: SubjectRef | null;
  count: number;
  average: number;
  recentAverage: number;
  status: 'gut' | 'achtung' | 'kritisch';
  reason: string | null;
}

export interface Absence {
  id: number;
  date: string;
  hours: number;
  subjectId: number | null;
  excused: boolean;
  note: string | null;
  subject: SubjectRef | null;
}

export interface AbsenceSummary {
  totalHours: number;
  unexcusedHours: number;
  subjects: {
    subjectId: number;
    subject: SubjectRef;
    hours: number;
    unexcused: number;
    limit: number | null;
    percent: number | null;
    remaining: number | null;
    status: 'ok' | 'achtung' | 'limit';
  }[];
}

export interface DayAssessment {
  date: string;
  lessons: number;
  cancelled: number;
  cost: number | null;
  rating: 'gut' | 'mittel' | 'schlecht' | 'ausgeschlossen';
  excludedBecause: string | null;
  reasons: string[];
}

export interface AbsencePlanner {
  today: string;
  horizonDays: number;
  best: DayAssessment[];
  days: DayAssessment[];
}

export interface PushStatus {
  publicKey: string;
  devices: number;
  notifyTime: string;
  lastSentDate: string | null;
}

export interface AuthStatus {
  required: boolean;
  loggedIn: boolean;
}
