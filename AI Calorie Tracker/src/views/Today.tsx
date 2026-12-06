import { useRef, useState } from 'react';
import { MEALS, MEAL_LABEL, type Entry } from '../lib/db';
import { useEntries, useTargets } from '../lib/hooks';
import { sumNutrients, fmtN } from '../lib/nutrients';
import { addDays, prettyDate, todayISO } from '../lib/dates';
import { draftFromEntry, type Draft } from '../lib/actions';
import { Bar, Metric, Ring, Sheet } from '../components/ui';
import { ReviewCard } from '../components/ReviewCard';

export function DateSwitcher({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const isToday = date === todayISO();
  return (
    <div className="date-switch">
      <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">‹</button>
      <button
        className="btn ghost label"
        style={{ color: 'var(--text)', fontSize: 17, fontWeight: 600, padding: '0 6px', position: 'relative' }}
        onClick={() => ref.current?.showPicker?.()}
      >
        {prettyDate(date)}
        <input ref={ref} type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </button>
      <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} aria-label="Next day">›</button>
      {!isToday && (
        <button className="btn sm ghost" onClick={() => setDate(todayISO())}>Today</button>
      )}
    </div>
  );
}

export function Summary({ date }: { date: string }) {
  const entries = useEntries(date);
  const { math } = useTargets();
  const t = math.final;
  const n = sumNutrients(entries.map((e) => e.nutrients));
  const proteinLeft = t.protein_g - n.protein_g;
  const kcalOver = n.calories > t.calories;

  return (
    <div className="stack">
      <div className="card hero">
        <div className="ring-wrap">
          <Ring value={n.protein_g} target={t.protein_g} />
          <div className="ring-center">
            <span className="big tnum">{fmtN(n.protein_g)}</span>
            <span className="of tnum">/ {fmtN(t.protein_g)} g</span>
          </div>
        </div>
        <div className="hero-side">
          <span className="hero-label">Protein</span>
          <span className="hero-remaining tnum">
            {proteinLeft > 0 ? (
              <>
                {fmtN(proteinLeft)} g <span className="muted" style={{ fontSize: 15, fontWeight: 400 }}>to go</span>
              </>
            ) : (
              <>Target hit <span className="muted" style={{ fontSize: 15, fontWeight: 400 }}>+{fmtN(-proteinLeft)} g</span></>
            )}
          </span>
          <span className="muted small tnum">{t.protein_g > 0 ? Math.round((n.protein_g / t.protein_g) * 100) : 0}% of target</span>
        </div>
      </div>

      <div className="card stack">
        <div className="metric">
          <div className="top">
            <span className="muted small">Calories</span>
            <span className="tnum">
              <span className={`val ${kcalOver ? 'red' : ''}`} style={{ fontSize: 18 }}>{fmtN(n.calories)}</span>
              <span className="dim small"> / {fmtN(t.calories)} kcal</span>
            </span>
          </div>
          <Bar value={n.calories} target={t.calories} over={kcalOver} />
          <span className={`sub tnum ${kcalOver ? 'red' : ''}`}>
            {kcalOver ? `${fmtN(n.calories - t.calories)} kcal over target` : `${fmtN(t.calories - n.calories)} kcal remaining`}
          </span>
        </div>
        <div className="field-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          <Metric label="Carbs" value={n.carbs_g} target={t.carbs_g} unit="g" />
          <Metric label="Fat" value={n.fat_g} target={t.fat_g} unit="g" />
        </div>
        <div className="secondary-row">
          <Mini k="Fiber" v={n.fiber_g} t={t.fiber_g} unit="g" />
          <Mini k="Sugar" v={n.sugar_g} t={t.sugar_g} unit="g" limit />
          <Mini k="Fluids" v={n.water_ml / 1000} t={t.water_ml / 1000} unit="L" decimals={1} />
          <Mini k="Sodium" v={n.sodium_mg} t={t.sodium_mg} unit="mg" limit />
        </div>
      </div>
    </div>
  );
}

function Mini({ k, v, t, unit, limit, decimals = 0 }: { k: string; v: number; t: number; unit: string; limit?: boolean; decimals?: number }) {
  const over = limit && v > t;
  return (
    <div className="mini">
      <span className="k">{k}</span>
      <span className={`v tnum ${over ? 'red' : ''}`}>
        {fmtN(v, decimals)} <small>/ {fmtN(t, decimals)} {unit}</small>
      </span>
      <Bar value={v} target={t} over={!!over} thin />
    </div>
  );
}

export function DayLog({ date }: { date: string }) {
  const entries = useEntries(date);
  const [editing, setEditing] = useState<Draft | null>(null);

  return (
    <div className="card">
      <div className="card-title">
        <h2>Log</h2>
        <span className="muted small tnum">{entries.length} {entries.length === 1 ? 'entry' : 'entries'}</span>
      </div>
      {entries.length === 0 && <p className="empty">Nothing logged {date === todayISO() ? 'yet today' : 'on this day'}.</p>}
      {MEALS.map((meal) => {
        const list = entries.filter((e) => e.meal === meal);
        if (!list.length) return null;
        const tot = sumNutrients(list.map((e) => e.nutrients));
        return (
          <div className="meal-group" key={meal}>
            <div className="meal-head">
              <h3>{MEAL_LABEL[meal]}</h3>
              <span className="muted xs tnum">
                {fmtN(tot.calories)} kcal · {fmtN(tot.protein_g)} g P
              </span>
            </div>
            {list.map((e) => (
              <EntryRow key={e.id} e={e} onClick={() => setEditing(draftFromEntry(e))} />
            ))}
          </div>
        );
      })}
      {editing && (
        <Sheet onClose={() => setEditing(null)}>
          <ReviewCard draft={editing} setDraft={setEditing} mode="entry" onDone={() => setEditing(null)} />
        </Sheet>
      )}
    </div>
  );
}

function EntryRow({ e, onClick }: { e: Entry; onClick: () => void }) {
  return (
    <div className="entry" onClick={onClick} role="button" tabIndex={0} onKeyDown={(k) => k.key === 'Enter' && onClick()}>
      <div className="grow">
        <div className="ellipsis">{e.name}</div>
        <div className="meta tnum ellipsis">
          {e.time}
          {e.multiplier !== 1 ? ` · ${e.multiplier}×` : ''}
          {e.nutrients.protein_g > 0 && ` · ${fmtN(e.nutrients.protein_g)} P · ${fmtN(e.nutrients.carbs_g)} C · ${fmtN(e.nutrients.fat_g)} F`}
          {e.nutrients.water_ml > 0 && e.nutrients.calories === 0 && ` · ${fmtN(e.nutrients.water_ml)} ml`}
        </div>
      </div>
      <div className="kcal tnum">
        <b>{fmtN(e.nutrients.calories)}</b>
        <span className="dim xs">kcal</span>
      </div>
    </div>
  );
}
