import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MEALS, MEAL_LABEL, type Entry } from '../lib/db';
import { useEntries, useTargets } from '../lib/hooks';
import { sumNutrients, fmtN } from '../lib/nutrients';
import { addDays, prettyDate, todayISO } from '../lib/dates';
import { draftFromEntry, type Draft } from '../lib/actions';
import { Bar, Dial, Metric, Sheet } from '../components/ui';
import { ReviewCard } from '../components/ReviewCard';

export function DateSwitcher({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const isToday = date === todayISO();
  return (
    <div className="date-switch">
      <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
        <ChevronLeft size={18} strokeWidth={1.5} />
      </button>
      <button className="label" onClick={() => ref.current?.showPicker?.()} aria-label="Pick a date">
        {prettyDate(date)}
        <input ref={ref} type="date" value={date} tabIndex={-1} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </button>
      <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} aria-label="Next day">
        <ChevronRight size={18} strokeWidth={1.5} />
      </button>
      {!isToday && (
        <button className="btn sm ghost" onClick={() => setDate(todayISO())}>
          Back to today
        </button>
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
  const kcalLeft = t.calories - n.calories;
  const perMeal = MEALS.map((m) => ({
    meal: m,
    g: entries.filter((e) => e.meal === m).reduce((a, e) => a + e.nutrients.protein_g, 0),
  })).filter((x) => x.g > 0);

  return (
    <>
      <div className="card dial-card">
        <div className="dial">
          <Dial value={n.protein_g} target={t.protein_g} />
          <div className="dial-center">
            <span className="big">{fmtN(n.protein_g)}</span>
            <span className="of">of {fmtN(t.protein_g)} g</span>
          </div>
        </div>
        <div className="dial-side">
          <span className="label">Protein</span>
          <span className="remaining">
            {proteinLeft > 0 ? (
              <>
                {fmtN(proteinLeft)} g <span>to go</span>
              </>
            ) : (
              <>
                Target hit <span>+{fmtN(-proteinLeft)} g</span>
              </>
            )}
          </span>
          {perMeal.length > 0 && (
            <div className="meals">
              {perMeal.map((x) => (
                <div key={x.meal}>
                  {MEAL_LABEL[x.meal]}
                  <b>{fmtN(x.g)} g</b>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card stack loose">
        <div className="energy">
          <div className="head">
            <span className="muted small">Calories</span>
            <span className={`mono ${kcalLeft < 0 ? 'red' : 'dim'}`}>
              {kcalLeft < 0 ? `${fmtN(-kcalLeft)} kcal over` : `${fmtN(kcalLeft)} kcal left`}
            </span>
          </div>
          <span className={`fig ${kcalLeft < 0 ? 'red' : ''}`}>
            {fmtN(n.calories)}
            <small>/ {fmtN(t.calories)} kcal</small>
          </span>
          <Bar value={n.calories} target={t.calories} tone="hi" warnOver />
        </div>
        <div className="macro-pair">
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
    </>
  );
}

function Mini({ k, v, t, unit, limit, decimals = 0 }: { k: string; v: number; t: number; unit: string; limit?: boolean; decimals?: number }) {
  const over = limit && v > t;
  return (
    <div className="mini">
      <span className="k">{k}</span>
      <span className={`v ${over ? 'red' : ''}`}>
        {fmtN(v, decimals)}
        <small>
          {limit ? 'limit' : 'of'} {fmtN(t, decimals)} {unit}
        </small>
      </span>
      <Bar value={v} target={t} warnOver={limit} thin />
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
        <span className="mono dim">
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>
      {entries.length === 0 && <p className="empty">Nothing logged {date === todayISO() ? 'yet today' : 'on this day'}</p>}
      {MEALS.map((meal) => {
        const list = entries.filter((e) => e.meal === meal);
        if (!list.length) return null;
        const tot = sumNutrients(list.map((e) => e.nutrients));
        return (
          <div className="meal-group" key={meal}>
            <div className="meal-head">
              <h3>{MEAL_LABEL[meal]}</h3>
              <span className="mono dim">
                {fmtN(tot.calories)} kcal · {fmtN(tot.protein_g)} g protein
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
  const n = e.nutrients;
  const waterOnly = n.water_ml > 0 && n.calories === 0;
  return (
    <div className="entry" onClick={onClick} role="button" tabIndex={0} onKeyDown={(k) => k.key === 'Enter' && onClick()}>
      <div className="grow">
        <div className="name ellipsis">{e.name}</div>
        <div className="meta ellipsis">
          {e.time}
          {e.multiplier !== 1 ? ` · ${e.multiplier}×` : ''}
          {n.protein_g > 0 && ` · P ${fmtN(n.protein_g)} · C ${fmtN(n.carbs_g)} · F ${fmtN(n.fat_g)}`}
          {waterOnly && ` · ${fmtN(n.water_ml)} ml`}
        </div>
      </div>
      <div className="kcal">
        {fmtN(n.calories)}
        <small>kcal</small>
      </div>
    </div>
  );
}
