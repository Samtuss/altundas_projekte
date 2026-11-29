/**
 * /api/plan – Lernplan (Phase 3)
 *
 * GET /api/plan?date=2026-12-02&days=7
 *   date: "heute" für die Berechnung (Standard: echtes Heute) – praktisch zum Ausprobieren
 *   days: wie viele Tage die Lernlast-Übersicht zeigt (Standard 7)
 *
 * Die Rechnung selbst steckt in @manageit/core, das Laden der Daten in plan-data.ts.
 */
import { explainItem, studyToday, weekLoad, type PlannedItem } from '@manageit/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.js';
import { toIsoDate } from '../lib/dates.js';
import { computeStudyPlan } from '../plan-data.js';
import { isoDate } from './common.js';

const query = z.object({
  date: isoDate.optional(),
  days: z.coerce.number().int().min(1).max(31).optional(),
});

export function planRoutes(app: FastifyInstance, db: Db, clock: () => Date) {
  app.get('/api/plan', async (req) => {
    const q = query.parse(req.query);
    const today = q.date ?? toIsoDate(clock());
    const plan = computeStudyPlan(db, today);

    const withHint = <T extends PlannedItem>(i: T) => ({ ...i, hint: explainItem(i) });
    return {
      today,
      settings: plan.settings,
      /** "Heute lernen" – dringendste zuerst */
      studyToday: studyToday(plan).map(withHint),
      /** Lernlast pro Tag */
      load: weekLoad(plan, today, q.days ?? 7),
      /** Alle geplanten Termine mit Lernstart */
      items: plan.items.map(withHint),
    };
  });
}
