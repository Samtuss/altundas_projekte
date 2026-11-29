import { defineConfig } from 'drizzle-kit';

// Konfiguration für drizzle-kit (erzeugt SQL-Migrationen aus src/db/schema.ts)
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
