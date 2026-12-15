import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, exportAll, importAll, type Activity, type Goal, type Profile as P, type Sex, type TargetOverrides } from '../lib/db';
import { useTargets } from '../lib/hooks';
import { ACTIVITY, GOAL_LABEL, type Targets } from '../lib/targets';
import { fmtN } from '../lib/nutrients';
import { shortDate, todayISO } from '../lib/dates';
import { MODELS, setSettings, useSettings } from '../lib/settings';
import { NumInput, Segmented, Sheet, useToast } from '../components/ui';
import type { Backup } from '../lib/db';
import { Download, Eye, EyeOff, RotateCcw, Upload, X } from 'lucide-react';

const TARGET_ROWS: { key: keyof Targets; label: string; unit: string }[] = [
  { key: 'calories', label: 'Calories', unit: 'kcal' },
  { key: 'protein_g', label: 'Protein', unit: 'g' },
  { key: 'carbs_g', label: 'Carbs', unit: 'g' },
  { key: 'fat_g', label: 'Fat', unit: 'g' },
  { key: 'fiber_g', label: 'Fiber', unit: 'g' },
  { key: 'sugar_g', label: 'Sugar limit', unit: 'g' },
  { key: 'sodium_mg', label: 'Sodium limit', unit: 'mg' },
  { key: 'water_ml', label: 'Fluids', unit: 'ml' },
];

export function Profile() {
  const { profile, math, weightKg } = useTargets();
  const save = (p: Partial<P>) => db.profile.put({ ...profile, ...p });

  return (
    <div className="page">
      <div className="page-head">
        <h1>Profile</h1>
      </div>
      <div className="profile-grid">
        <div className="stack">
          <div className="card stack">
            <h2>Body & goal</h2>
            <div className="field-grid">
              <label className="field">
                Height (cm)
                <NumInput value={profile.heightCm} decimals={0} onChange={(v) => save({ heightCm: v })} />
              </label>
              <label className="field">
                Weight (kg)
                <NumInput value={profile.weightKg} onChange={(v) => save({ weightKg: v })} />
              </label>
              <label className="field">
                Age
                <NumInput value={profile.age} decimals={0} onChange={(v) => save({ age: v })} />
              </label>
              <label className="field">
                Sex
                <select value={profile.sex} onChange={(e) => save({ sex: e.target.value as Sex })}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
            </div>
            <label className="field">
              Activity level
              <select value={profile.activity} onChange={(e) => save({ activity: e.target.value as Activity })}>
                {(Object.keys(ACTIVITY) as Activity[]).map((a) => (
                  <option key={a} value={a}>
                    {ACTIVITY[a].label} (×{ACTIVITY[a].factor}) — {ACTIVITY[a].hint}
                  </option>
                ))}
              </select>
            </label>
            <div className="stack tight">
              <span className="muted small">Goal</span>
              <Segmented<Goal>
                label="Goal"
                accent
                value={profile.goal}
                onChange={(g) => save({ goal: g })}
                options={(['bulk', 'maintain', 'cut'] as Goal[]).map((g) => ({ value: g, label: GOAL_LABEL[g] }))}
              />
            </div>
            {profile.goal !== 'maintain' && (
              <label className="field">
                Target rate (kg / week, optional — e.g. {profile.goal === 'bulk' ? '0.25' : '0.5'})
                <NumInput
                  value={Math.abs(profile.rateKgPerWeek ?? 0)}
                  decimals={2}
                  onChange={(v) => save({ rateKgPerWeek: v ? (profile.goal === 'bulk' ? v : -v) : null })}
                />
              </label>
            )}
          </div>

          <div className="card stack">
            <h2>Notes for Claude</h2>
            <p className="muted small">Sent with every estimate. Brands, oils, scoop sizes, typical portions.</p>
            <textarea
              rows={5}
              placeholder={'I cook with olive oil.\nI use whey isolate, 25 g protein per 30 g scoop.\nMy rice portions are ~250 g cooked.'}
              defaultValue={profile.notes}
              key={profile.notes === '' ? 'empty' : 'set'}
              onBlur={(e) => save({ notes: e.target.value })}
            />
          </div>
        </div>

        <div className="stack">
          <div className="card stack">
            <h2>Daily targets</h2>
            <div className="math">
              <span>BMR (Mifflin-St Jeor){weightKg !== profile.weightKg ? `, latest weigh-in ${fmtN(weightKg, 1)} kg` : ''}</span>
              <b>{fmtN(math.bmr)} kcal</b>
              <span>× activity {math.activityFactor} = TDEE</span>
              <b>{fmtN(math.tdee)} kcal</b>
              <span>Goal: {math.goalReason}</span>
              <b>
                {math.goalAdjust >= 0 ? '+' : ''}
                {fmtN(math.goalAdjust)} kcal
              </b>
              <span className="total">Daily calories</span>
              <b>{fmtN(math.auto.calories)} kcal</b>
            </div>
            <p className="xs dim">
              Protein {math.proteinPerKg} g/kg · fat at least {math.fatPerKg} g/kg and 25% of calories · carbs fill the rest
            </p>
            <hr className="hr" />
            <span className="xs dim">Leave a field empty to use the calculated value. Your own values have a blue outline.</span>
            {TARGET_ROWS.map(({ key, label, unit }) => (
              <TargetRow
                key={`${key}-${profile.overrides?.[key as keyof TargetOverrides] ?? ''}`}
                label={label}
                unit={unit}
                auto={math.auto[key]}
                final={math.final[key]}
                override={profile.overrides?.[key as keyof TargetOverrides]}
                onChange={(v) => save({ overrides: { ...profile.overrides, [key]: v } })}
              />
            ))}
          </div>
        </div>

        <div className="stack">
          <WeightLog />
          <SettingsCard />
          <DataCard />
        </div>
      </div>
    </div>
  );
}

function TargetRow({ label, unit, auto, final, override, onChange }: { label: string; unit: string; auto: number; final: number; override?: number; onChange: (v: number | undefined) => void }) {
  const [text, setText] = useState(override ? String(override) : '');
  const isOver = !!override;
  return (
    <div className="target-row">
      <div>
        <div className="small">{label}</div>
        <div className="auto">
          {isOver ? `calculated ${fmtN(auto)} ${unit}` : `${fmtN(final)} ${unit}`}
        </div>
      </div>
      <input
        inputMode="decimal"
        className={isOver ? 'overridden' : ''}
        aria-label={`${label} target`}
        placeholder={fmtN(final)}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = parseFloat(text.replace(',', '.'));
          onChange(Number.isFinite(v) && v > 0 ? v : undefined);
          if (!(Number.isFinite(v) && v > 0)) setText('');
        }}
      />
      {isOver ? (
        <button className="icon-btn sm" title="Reset to calculated" aria-label={`Reset ${label}`} onClick={() => { setText(''); onChange(undefined); }}>
          <RotateCcw size={14} strokeWidth={1.5} />
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

function WeightLog() {
  const toast = useToast();
  const weights = useLiveQuery(() => db.weights.orderBy('date').reverse().toArray(), []) ?? [];
  const [date, setDate] = useState(todayISO());
  const [kg, setKg] = useState(0);
  const todays = weights.find((w) => w.date === date);

  return (
    <div className="card stack">
      <div className="spread">
        <h2>Weigh-in</h2>
        {weights[0] && <span className="mono dim">latest {fmtN(weights[0].kg, 1)} kg · {shortDate(weights[0].date)}</span>}
      </div>
      <div className="row">
        <input type="date" aria-label="Weigh-in date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} style={{ flex: 1.2 }} />
        <NumInput value={kg || todays?.kg || 0} onChange={setKg} placeholder="kg" style={{ flex: 1 }} aria-label="Weight in kg" />
        <button
          className="btn primary"
          disabled={!kg}
          onClick={async () => {
            await db.weights.put({ date, kg });
            setKg(0);
            toast({ text: `Saved ${fmtN(kg, 1)} kg` });
          }}
        >
          Save
        </button>
      </div>
      <div className="weight-list">
        {weights.slice(0, 60).map((w) => (
          <div className="w" key={w.date}>
            <span className="muted">{shortDate(w.date)}</span>
            <span className="row">
              <span className="mono">{fmtN(w.kg, 1)} kg</span>
              <button className="icon-btn sm" aria-label={`Delete weigh-in ${shortDate(w.date)}`} onClick={() => db.weights.delete(w.date)}>
                <X size={14} strokeWidth={1.5} />
              </button>
            </span>
          </div>
        ))}
        {weights.length === 0 && <p className="empty">No weigh-ins yet</p>}
      </div>
    </div>
  );
}

function SettingsCard() {
  const s = useSettings();
  const [show, setShow] = useState(false);
  const known = MODELS.some((m) => m.id === s.model);
  return (
    <div className="card stack" id="settings">
      <h2>Settings</h2>
      <label className="field">
        Anthropic API key
        <div className="row">
          <input
            type={show ? 'text' : 'password'}
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-…"
            value={s.apiKey}
            onChange={(e) => setSettings({ apiKey: e.target.value.trim() })}
          />
          <button className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide key' : 'Show key'}>
            {show ? <EyeOff size={18} strokeWidth={1.5} /> : <Eye size={18} strokeWidth={1.5} />}
          </button>
        </div>
      </label>
      <p className="xs dim">
        Stored only in this browser (localStorage) on this device and sent only to api.anthropic.com. Anyone with access to this
        device/browser profile can read it — use a key with a spending limit.
      </p>
      <label className="field">
        Model
        <select value={known ? s.model : 'custom'} onChange={(e) => setSettings({ model: e.target.value === 'custom' ? '' : e.target.value })}>
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label} — {m.note}
            </option>
          ))}
          <option value="custom">Custom model ID…</option>
        </select>
      </label>
      {!known && (
        <input placeholder="e.g. claude-sonnet-5-5" value={s.model} onChange={(e) => setSettings({ model: e.target.value.trim() })} />
      )}
    </div>
  );
}

function DataCard() {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const counts = useLiveQuery(async () => ({ e: await db.entries.count(), s: await db.savedItems.count(), w: await db.weights.count() }), []);

  async function doExport() {
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `calorie-tracker-backup-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const [pending, setPending] = useState<{ name: string; data: Backup } | null>(null);

  async function readImport(f: File | undefined) {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text()) as Backup;
      if (data?.app !== 'ai-calorie-tracker') throw new Error('This file is not an AI Calorie Tracker backup.');
      setPending({ name: f.name, data });
    } catch (e) {
      toast({ text: `Could not read the file. ${e instanceof Error ? e.message : ''}`, error: true });
    }
  }

  async function doImport(mode: 'replace' | 'merge') {
    if (!pending) return;
    try {
      await importAll(pending.data, mode);
      toast({ text: mode === 'replace' ? 'Backup restored' : 'Backup merged' });
      setPending(null);
    } catch (e) {
      toast({ text: `Import failed. ${e instanceof Error ? e.message : ''}`, error: true });
    }
  }

  return (
    <div className="card stack">
      <h2>Data</h2>
      <p className="muted small">
        All data stays on this device (IndexedDB): {counts?.e ?? 0} entries, {counts?.s ?? 0} saved items, {counts?.w ?? 0} weigh-ins. Export to back
        up or move between phone and desktop.
      </p>
      <div className="row">
        <button className="btn grow" onClick={doExport}>
          <Download size={16} strokeWidth={1.5} />
          Export JSON
        </button>
        <button className="btn grow" onClick={() => fileRef.current?.click()}>
          <Upload size={16} strokeWidth={1.5} />
          Import JSON
        </button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { void readImport(e.target.files?.[0]); e.target.value = ''; }} />
      {pending && (
        <Sheet onClose={() => setPending(null)} title="Import backup">
          <div className="stack loose">
            <div className="stack tight sheet-title">
              <h2>Import backup</h2>
              <p className="mono dim">
                {pending.name} · {pending.data.entries?.length ?? 0} entries · {pending.data.savedItems?.length ?? 0} saved items ·{' '}
                {pending.data.weights?.length ?? 0} weigh-ins
              </p>
            </div>
            <div className="stack">
              <button className="btn lg block" onClick={() => void doImport('merge')}>
                Merge with this device
              </button>
              <p className="xs dim" style={{ marginTop: -4 }}>Adds entries and items that are not here yet. Nothing is deleted.</p>
              <button className="btn lg block danger" onClick={() => void doImport('replace')}>
                Replace all data on this device
              </button>
              <p className="xs dim" style={{ marginTop: -4 }}>Deletes this device's log, library and weigh-ins first. Export first if unsure.</p>
            </div>
            <button className="btn ghost block" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
