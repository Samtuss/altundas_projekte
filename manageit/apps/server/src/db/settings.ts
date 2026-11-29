/** Lesen/Schreiben der Tabelle `settings` (Schlüssel → Text). */
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from './index.js';
import { settings } from './schema.js';

export function getSetting(db: Db, key: string): string | undefined {
  return db.select().from(settings).where(eq(settings.key, key)).get()?.value;
}

export function setSetting(db: Db, key: string, value: string): void {
  db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run();
}

/** Liefert den Wert oder erzeugt ihn einmalig (z. B. zufällige Tokens) */
export function getOrCreateSetting(db: Db, key: string, create: () => string): string {
  const existing = getSetting(db, key);
  if (existing) return existing;
  const value = create();
  setSetting(db, key, value);
  return value;
}

/** Zufälliger, URL-tauglicher Token (256 Bit) */
export const randomToken = () => randomBytes(32).toString('base64url');
