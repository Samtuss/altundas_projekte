/**
 * "UntisSource" ist die Schnittstelle, über die der Sync Daten bekommt.
 * Im echten Betrieb steckt WebUntis dahinter, in den Tests eine Fake-Quelle.
 * So lässt sich der Sync testen, ohne Untis anzufragen.
 */
import type { Exam, Lesson } from 'webuntis';
import { createClient, toUntisError, withSession, type UntisConfig } from './client.js';

export interface UntisSource {
  fetchTimetable(from: Date, to: Date): Promise<Lesson[]>;
  fetchExams(from: Date, to: Date): Promise<Exam[]>;
}

export interface OpenedSource {
  source: UntisSource;
  close(): Promise<void>;
}

/** Loggt sich bei Untis ein. Alle Fehler kommen als bereinigter UntisError heraus (ohne Passwort). */
export async function openUntisSource(cfg: UntisConfig, log?: (msg: string) => void): Promise<OpenedSource> {
  const untis = createClient(cfg);
  try {
    await untis.login();
  } catch (err) {
    throw toUntisError(err, cfg);
  }

  const call = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await withSession(untis, fn, () => log?.('Untis-Session abgelaufen, logge neu ein'));
    } catch (err) {
      throw toUntisError(err, cfg);
    }
  };

  return {
    source: {
      fetchTimetable: (from, to) => call(() => untis.getOwnTimetableForRange(from, to)),
      fetchExams: (from, to) => call(() => untis.getExamsForRange(from, to)),
    },
    close: async () => {
      await untis.logout().catch(() => {});
    },
  };
}
