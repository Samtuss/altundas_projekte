/**
 * Kleiner Client für das Backend. Alle Aufrufe gehen an /api auf derselben Adresse
 * (im Entwicklungsmodus leitet Vite sie an Port 3001 weiter).
 */
import { goto } from '$app/navigation';
import type {
  Absence,
  AbsencePlanner,
  AbsenceSummary,
  AuthStatus,
  GradeRow,
  GradeSummary,
  PushStatus,
  EventInput,
  EventType,
  Plan,
  SchoolEvent,
  Subject,
  SyncStatus,
  Timetable,
} from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public issues: { path: string; message: string }[] = [],
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'Server nicht erreichbar. Bist du online und läuft das Backend?');
  }

  if (res.status === 401 && !path.startsWith('/api/auth')) {
    await goto('/login');
    throw new ApiError(401, 'Bitte melde dich an.');
  }
  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Keine JSON-Antwort = die Antwort kam nicht von unserem Backend (z. B. Proxy-Fehler im Dev-Modus)
    const fallback = data === null && res.status >= 500 ? 'Backend nicht erreichbar. Läuft der Server?' : `Fehler ${res.status}`;
    throw new ApiError(res.status, data?.error ?? fallback, data?.issues);
  }
  return data as T;
}

const qs = (params: Record<string, string | number | boolean | undefined>) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][];
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : '';
};

export const api = {
  timetable: (date?: string) => request<Timetable>('GET', `/api/timetable${qs({ date })}`),

  events: (p: { from?: string; to?: string; type?: EventType; done?: boolean } = {}) =>
    request<SchoolEvent[]>('GET', `/api/events${qs(p)}`),
  createEvent: (input: EventInput) => request<SchoolEvent>('POST', '/api/events', input),
  updateEvent: (id: number, patch: Partial<EventInput>) => request<SchoolEvent>('PATCH', `/api/events/${id}`, patch),
  deleteEvent: (id: number) => request<void>('DELETE', `/api/events/${id}`),

  subjects: () => request<Subject[]>('GET', '/api/subjects'),
  updateSubject: (id: number, patch: Partial<Pick<Subject, 'difficulty' | 'studyDays' | 'maxAbsences' | 'hidden'>>) =>
    request<Subject>('PATCH', `/api/subjects/${id}`, patch),

  plan: (days = 7) => request<Plan>('GET', `/api/plan${qs({ days })}`),

  syncStatus: () => request<SyncStatus>('GET', '/api/sync/status'),
  sync: () => request<unknown>('POST', '/api/sync'),

  grades: (subjectId?: number) => request<GradeRow[]>('GET', `/api/grades${qs({ subjectId })}`),
  gradeSummary: () => request<GradeSummary[]>('GET', '/api/grades/summary'),
  createGrade: (g: { subjectId: number; grade: number; weight: number; date: string; kind?: string | null }) =>
    request<GradeRow>('POST', '/api/grades', g),
  deleteGrade: (id: number) => request<void>('DELETE', `/api/grades/${id}`),

  absences: () => request<Absence[]>('GET', '/api/absences'),
  absenceSummary: () => request<AbsenceSummary>('GET', '/api/absences/summary'),
  absenceDay: (date: string, excused: boolean) =>
    request<{ created: number; hours: number }>('POST', '/api/absences/day', { date, excused }),
  createAbsence: (a: { date: string; hours: number; subjectId: number | null; excused: boolean }) =>
    request<Absence>('POST', '/api/absences', a),
  updateAbsence: (id: number, patch: { excused: boolean }) => request<Absence>('PATCH', `/api/absences/${id}`, patch),
  deleteAbsence: (id: number) => request<void>('DELETE', `/api/absences/${id}`),
  absencePlanner: (days = 21) => request<AbsencePlanner>('GET', `/api/absences/planner${qs({ days })}`),

  calendar: () => request<{ path: string }>('GET', '/api/calendar'),
  rotateCalendar: () => request<{ path: string }>('POST', '/api/calendar/rotate'),

  pushStatus: () => request<PushStatus>('GET', '/api/push/status'),
  pushSubscribe: (sub: PushSubscriptionJSON) => request<void>('POST', '/api/push/subscribe', sub),
  pushUnsubscribe: (endpoint: string) => request<void>('POST', '/api/push/unsubscribe', { endpoint }),
  pushTest: () => request<{ sent: number; total: number; removed: number }>('POST', '/api/push/test'),

  authStatus: () => request<AuthStatus>('GET', '/api/auth/status'),
  login: (password: string) => request<AuthStatus>('POST', '/api/auth/login', { password }),
  logout: () => request<void>('POST', '/api/auth/logout'),
};

/** Fehlermeldung für die Anzeige */
export const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Unbekannter Fehler');
