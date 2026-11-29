/**
 * iCalendar (.ics) erzeugen – das Format, das Google, Apple und Outlook abonnieren können.
 * Regeln aus RFC 5545:
 *  - Zeilen enden mit CRLF (\r\n)
 *  - Zeilen länger als 75 Byte werden "gefaltet": Umbruch + ein Leerzeichen am Anfang der Folgezeile
 *  - In Texten werden \ ; , und Zeilenumbrüche maskiert
 */

export interface IcsEvent {
  id: number;
  type: string;
  typeLabel: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  title: string;
  description: string | null;
  subjectName: string | null;
  done: boolean;
}

export interface IcsStudyStart {
  eventId: number;
  title: string;
  start: string;
  studyDays: number;
  hoursPerDay: number;
}

const TZ = 'Europe/Vienna';

/** Zeitzonen-Definition für Wien (MEZ/MESZ), damit jeder Kalender die Uhrzeiten richtig versteht */
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TZ}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

export const escapeText = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Faltet eine Zeile auf max. 75 Byte (UTF-8), ohne ein Zeichen zu zerschneiden */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    const limit = parts.length === 0 ? 75 : 74; // Folgezeilen beginnen mit einem Leerzeichen
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

const dateValue = (iso: string) => iso.replaceAll('-', '');
const dateTimeValue = (iso: string, hhmm: string) => `${dateValue(iso)}T${hhmm.replace(':', '')}00`;
const utcStamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function nextDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function plus50min(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.min(h * 60 + m + 50, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function buildIcs(events: IcsEvent[], studyStarts: IcsStudyStart[], now = new Date()): string {
  const stamp = utcStamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ManageIT//Schulplaner//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:ManageIT',
    `X-WR-TIMEZONE:${TZ}`,
    // Kalender-Apps sollen stündlich nachsehen (Google ignoriert das leider oft)
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...VTIMEZONE,
  ];

  for (const e of events) {
    const summary = `${e.done ? '✓ ' : ''}${e.subjectName && !e.title.includes(e.subjectName) ? `${e.subjectName}: ` : ''}${e.title}`;
    const description = [`${e.typeLabel}${e.subjectName ? ` · ${e.subjectName}` : ''}`, e.description].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', `UID:event-${e.id}@manageit`, `DTSTAMP:${stamp}`);
    if (e.startTime) {
      lines.push(`DTSTART;TZID=${TZ}:${dateTimeValue(e.date, e.startTime)}`);
      lines.push(`DTEND;TZID=${TZ}:${dateTimeValue(e.date, e.endTime ?? plus50min(e.startTime))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${dateValue(e.date)}`, `DTEND;VALUE=DATE:${dateValue(nextDay(e.date))}`);
    }
    lines.push(
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(description)}`,
      `CATEGORIES:${escapeText(e.typeLabel)}`,
      'TRANSP:OPAQUE',
      'END:VEVENT',
    );
  }

  for (const s of studyStarts) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:study-${s.eventId}@manageit`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dateValue(s.start)}`,
      `DTEND;VALUE=DATE:${dateValue(nextDay(s.start))}`,
      `SUMMARY:${escapeText(`📚 Lernstart: ${s.title}`)}`,
      `DESCRIPTION:${escapeText(`${s.studyDays} Lerntage, ca. ${s.hoursPerDay} h pro Tag`)}`,
      'CATEGORIES:Lernen',
      'TRANSP:TRANSPARENT', // blockiert keine Zeit im Kalender
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
