/**
 * Text der abendlichen Benachrichtigung – reine Funktion, gut testbar.
 * Inhalt: was morgen ansteht (Prüfungen, fällige HÜs), was entfällt/vertreten wird,
 * und womit du lernen solltest.
 */

export interface SummaryLesson {
  start: string;
  end: string;
  subject: string | null;
  status: 'normal' | 'entfall' | 'vertretung' | 'geaendert';
  teacher: string | null;
}

export interface SummaryEvent {
  type: 'test' | 'schularbeit' | 'praesentation' | 'hue' | 'sonstiges';
  title: string;
  subject: string | null;
}

export interface SummaryStudy {
  title: string;
  daysLeft: number;
}

export interface EveningInput {
  /** z. B. "Mo., 30.11." */
  dayLabel: string;
  lessons: SummaryLesson[];
  events: SummaryEvent[];
  study: SummaryStudy[];
}

export interface PushMessage {
  title: string;
  body: string;
  url: string;
}

const EVENT_ICON: Record<SummaryEvent['type'], string> = {
  schularbeit: '📝 SA',
  test: '📝 Test',
  praesentation: '🎤 Präsentation',
  hue: '📒 HÜ fällig',
  sonstiges: '📌',
};

/** null = morgen ist nichts los (kein Unterricht, keine Termine) → keine Benachrichtigung */
export function composeEveningSummary(input: EveningInput): PushMessage | null {
  const attended = input.lessons.filter((l) => l.status !== 'entfall');
  if (input.lessons.length === 0 && input.events.length === 0) return null;

  const lines: string[] = [];

  // Prüfungen und fällige HÜs zuerst – das Wichtigste
  for (const e of input.events) {
    const name = e.subject && !e.title.includes(e.subject) ? `${e.subject}: ${e.title}` : e.title;
    lines.push(`${EVENT_ICON[e.type]}: ${name}`);
  }

  if (attended.length > 0) {
    lines.push(`🏫 ${attended.length} Stunden, ${attended[0].start}–${attended[attended.length - 1].end}`);
  } else if (input.lessons.length > 0) {
    lines.push('🎉 Alle Stunden entfallen!');
  }

  const cancelled = input.lessons.filter((l) => l.status === 'entfall');
  if (cancelled.length && attended.length) lines.push(`❌ Entfall: ${cancelled.map((l) => `${l.subject ?? '?'} ${l.start}`).join(', ')}`);

  const subs = input.lessons.filter((l) => l.status === 'vertretung');
  if (subs.length) lines.push(`🔄 Vertretung: ${subs.map((l) => `${l.subject ?? '?'} ${l.start}${l.teacher ? ` (${l.teacher})` : ''}`).join(', ')}`);

  if (input.study.length) {
    const top = input.study.slice(0, 2).map((s) => `${s.title} (${s.daysLeft === 1 ? 'übermorgen' : `in ${s.daysLeft} Tagen`})`);
    lines.push(`📚 Lernen: ${top.join(', ')}${input.study.length > 2 ? ` +${input.study.length - 2}` : ''}`);
  }

  const hasExam = input.events.some((e) => e.type === 'test' || e.type === 'schularbeit');
  return {
    title: `${hasExam ? '⚠️ ' : ''}Morgen, ${input.dayLabel}`,
    body: lines.join('\n'),
    url: '/',
  };
}
