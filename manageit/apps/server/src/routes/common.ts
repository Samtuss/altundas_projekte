/**
 * Gemeinsame Bausteine für alle Routen: Validierungs-Schemas (zod) und HTTP-Fehler.
 *
 * zod prüft Eingaben zur Laufzeit. Beispiel: schema.parse(request.body) wirft einen
 * ZodError, wenn etwas nicht passt. Der Error-Handler in app.ts macht daraus HTTP 400.
 */
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { subjects } from '../db/schema.js';
import { ISO_DATE_RE, TIME_RE } from '../lib/dates.js';

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

export const isoDate = z.string().regex(ISO_DATE_RE, 'Datum im Format JJJJ-MM-TT');
export const time = z.string().regex(TIME_RE, 'Uhrzeit im Format HH:MM');
export const idParams = z.object({ id: z.coerce.number().int().positive() });
/** Query-Parameter kommen immer als Text: "true"/"false" → boolean */
export const boolQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

/** Prüft, ob ein Fach existiert (sonst 400 statt kryptischem Datenbankfehler). */
export function assertSubjectExists(db: Db, subjectId: number | null | undefined) {
  if (subjectId == null) return;
  const found = db.select({ id: subjects.id }).from(subjects).where(eq(subjects.id, subjectId)).get();
  if (!found) throw new HttpError(400, `Fach mit id ${subjectId} gibt es nicht`);
}

/** Spalten, die wir bei Antworten zum Fach mitschicken */
export const subjectRef = { id: subjects.id, name: subjects.name, longName: subjects.longName };
