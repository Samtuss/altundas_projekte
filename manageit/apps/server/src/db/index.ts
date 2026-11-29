import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../drizzle', import.meta.url));

/**
 * Öffnet die SQLite-Datenbank und bringt das Schema auf den neuesten Stand
 * (führt alle noch nicht angewendeten Migrationen aus drizzle/ aus).
 * Mit path ":memory:" entsteht eine Datenbank nur im Arbeitsspeicher (für Tests).
 */
export function createDb(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path);
  sqlite.pragma('journal_mode = WAL'); // schneller + robuster bei gleichzeitigem Lesen/Schreiben
  sqlite.pragma('foreign_keys = ON'); // SQLite prüft Fremdschlüssel nur mit diesem Schalter
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  return db;
}

export type Db = ReturnType<typeof createDb>;
export { schema };
