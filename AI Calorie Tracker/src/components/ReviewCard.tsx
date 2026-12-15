import { useState } from 'react';
import { CATEGORIES, CATEGORY_LABEL, MEALS, MEAL_LABEL, db, type Category, type Meal } from '../lib/db';
import { draftNutrients, logDraft, saveDraftToLibrary, updateEntryFromDraft, type Draft } from '../lib/actions';
import { MICRO_KEYS, NUTRIENT_META, fmtN, type NutrientKey } from '../lib/nutrients';
import { ChevronRight } from 'lucide-react';
import { ConfidenceMark, MultiplierPicker, NumInput, useToast } from './ui';
import { mealForTime } from '../lib/dates';

type Mode = 'new' | 'entry' | 'library';

const MAIN: { key: NutrientKey; label: string }[] = [
  { key: 'calories', label: 'kcal' },
  { key: 'protein_g', label: 'Protein g' },
  { key: 'carbs_g', label: 'Carbs g' },
  { key: 'fat_g', label: 'Fat g' },
];
const SECOND: NutrientKey[] = ['fiber_g', 'sugar_g', 'saturated_fat_g'];

export function ReviewCard({
  draft,
  setDraft,
  mode,
  costUsd,
  onDone,
  onCancel,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  mode: Mode;
  costUsd?: number;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const shown = draftNutrients(draft);
  const isLibrary = mode === 'library';

  const setVal = (k: NutrientKey, v: number) => {
    const m = draft.multiplier || 1;
    setDraft({ ...draft, base: { ...draft.base, [k]: v / m } });
  };
  const patch = (p: Partial<Draft>) => setDraft({ ...draft, ...p });

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
      onDone();
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(false);
    }
  }

  const doLog = (save: boolean) =>
    run(async () => {
      const id = await logDraft(draft, save);
      toast({
        text: save ? `Logged & saved “${draft.name}”` : `Logged “${draft.name}”`,
        action: { label: 'Undo', run: () => void db.entries.delete(id) },
      });
    });

  const doUpdateEntry = () => run(async () => { await updateEntryFromDraft(draft); toast({ text: 'Entry updated' }); });
  const doDeleteEntry = () =>
    run(async () => {
      const e = await db.entries.get(draft.entryId!);
      await db.entries.delete(draft.entryId!);
      toast({ text: 'Entry deleted', action: e ? { label: 'Undo', run: () => void db.entries.add(e) } : undefined });
    });
  const doSaveToLibrary = () =>
    run(async () => {
      await updateEntryFromDraft(draft);
      await saveDraftToLibrary(draft, false);
      toast({ text: `Saved “${draft.name}” to library` });
    });
  const doSaveLibrary = () => run(async () => { await saveDraftToLibrary(draft, true); toast({ text: 'Library item saved' }); });
  const doDeleteLibrary = () => {
    if (!confirm(`Delete “${draft.name}” from your library? Logged entries stay.`)) return;
    void run(async () => {
      await db.savedItems.delete(draft.savedItemId!);
      toast({ text: 'Deleted from library' });
    });
  };

  return (
    <div className="review">
      <div className="review-head">
        <div className="grow stack tight">
          <input className="name" value={draft.name} onChange={(e) => patch({ name: e.target.value })} aria-label="Name" />
          <span className="muted small">{draft.portion_description}</span>
        </div>
        <ConfidenceMark level={draft.confidence} />
      </div>

      {(draft.assumptions || draft.comment) && (
        <div className="stack tight">
          {draft.comment && <p className="note claude">{draft.comment}</p>}
          {draft.assumptions && <p className="note">Assumed {draft.assumptions.replace(/^assumed\s+/i, '')}</p>}
        </div>
      )}

      {!isLibrary && (
        <div className="spread" style={{ flexWrap: 'wrap' }}>
          <span className="muted small">Portion</span>
          <MultiplierPicker value={draft.multiplier} onChange={(m) => patch({ multiplier: m })} />
        </div>
      )}

      <div className="macro-edit">
        {MAIN.map(({ key, label }) => (
          <label key={key} className={key === 'protein_g' ? 'lead' : ''}>
            {label}
            <NumInput value={shown[key]} decimals={key === 'calories' ? 0 : 1} onChange={(v) => setVal(key, v)} />
          </label>
        ))}
      </div>

      <div className="micro-grid">
        {SECOND.map((k) => (
          <label key={k}>
            {NUTRIENT_META[k].label} ({NUTRIENT_META[k].unit})
            <NumInput value={shown[k]} onChange={(v) => setVal(k, v)} />
          </label>
        ))}
      </div>

      <details>
        <summary>
          <ChevronRight size={16} strokeWidth={1.5} />
          Micronutrients, caffeine and fluids
        </summary>
        <div className="micro-grid" style={{ marginTop: 10 }}>
          {MICRO_KEYS.map((k) => (
            <label key={k}>
              {NUTRIENT_META[k].label} ({NUTRIENT_META[k].unit})
              <NumInput value={shown[k]} onChange={(v) => setVal(k, v)} />
            </label>
          ))}
        </div>
      </details>

      {draft.items.length > 0 && (
        <details>
          <summary>
            <ChevronRight size={16} strokeWidth={1.5} />
            {draft.items.length} components
          </summary>
          <div className="items-list" style={{ marginTop: 6 }}>
            {draft.items.map((it, i) => (
              <div className="it" key={i}>
                <span className="grow">
                  {it.name} <span className="dim">{it.amount}</span>
                </span>
                <span className="mono muted">
                  {fmtN(it.calories * draft.multiplier)} kcal · P {fmtN(it.protein_g * draft.multiplier)}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}

      <div className="field-grid">
        <label className="field">
          Category
          <select value={draft.category} onChange={(e) => patch({ category: e.target.value as Category })}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c].replace(/s$/, '')}
              </option>
            ))}
          </select>
        </label>
        {draft.category === 'recipe' && (
          <label className="field">
            Batch yields (servings)
            <NumInput value={draft.recipeServings ?? 1} decimals={0} onChange={(v) => patch({ recipeServings: v || null })} />
          </label>
        )}
        {!isLibrary && (
          <>
            <label className="field">
              Meal
              <select value={draft.meal} onChange={(e) => patch({ meal: e.target.value as Meal })}>
                {MEALS.map((m) => (
                  <option key={m} value={m}>
                    {MEAL_LABEL[m]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Time
              <input type="time" value={draft.time} onChange={(e) => patch({ time: e.target.value, meal: mealForTime(e.target.value) })} />
            </label>
            <label className="field">
              Date
              <input type="date" value={draft.date} onChange={(e) => e.target.value && patch({ date: e.target.value })} />
            </label>
          </>
        )}
      </div>

      {draft.category === 'recipe' && (draft.recipeServings ?? 0) > 1 && (
        <p className="muted small">
          Values are per serving. Whole batch: {fmtN(draft.base.calories * (draft.recipeServings ?? 1))} kcal ·{' '}
          {fmtN(draft.base.protein_g * (draft.recipeServings ?? 1))} g protein.
        </p>
      )}

      <div className="actions">
        {mode === 'new' && (
          <>
            {onCancel && (
              <button className="btn ghost" onClick={onCancel} disabled={busy} style={{ flex: '0 0 auto' }}>
                Discard
              </button>
            )}
            <button className={`btn ${draft.savedItemId ? 'primary' : ''}`} onClick={() => doLog(false)} disabled={busy}>
              Log
            </button>
            {!draft.savedItemId && (
              <button className="btn primary" onClick={() => doLog(true)} disabled={busy}>
                Log &amp; Save
              </button>
            )}
          </>
        )}
        {mode === 'entry' && (
          <>
            <button className="btn danger" onClick={doDeleteEntry} disabled={busy} style={{ flex: '0 0 auto' }}>
              Delete
            </button>
            {!draft.savedItemId && (
              <button className="btn" onClick={doSaveToLibrary} disabled={busy}>
                Save to library
              </button>
            )}
            <button className="btn primary" onClick={doUpdateEntry} disabled={busy}>
              Save changes
            </button>
          </>
        )}
        {mode === 'library' && (
          <>
            {draft.savedItemId && (
              <button className="btn danger" onClick={doDeleteLibrary} disabled={busy} style={{ flex: '0 0 auto' }}>
                Delete
              </button>
            )}
            {onCancel && (
              <button className="btn" onClick={onCancel} disabled={busy}>
                Cancel
              </button>
            )}
            <button className="btn primary" onClick={doSaveLibrary} disabled={busy}>
              Save
            </button>
          </>
        )}
      </div>
      {costUsd !== undefined && <p className="mono dim">This estimate cost ${costUsd < 0.01 ? costUsd.toFixed(4) : costUsd.toFixed(3)}</p>}
    </div>
  );
}
