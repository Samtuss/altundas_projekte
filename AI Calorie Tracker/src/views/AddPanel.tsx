import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type SavedItem } from '../lib/db';
import { ClaudeError, estimateNutrition, fileToImage } from '../lib/claude';
import { draftFromEstimate, draftFromSaved, quickWater, type Draft } from '../lib/actions';
import { findLibraryMatch } from '../lib/match';
import { useEntries, useTargets } from '../lib/hooks';
import { sumNutrients, fmtN } from '../lib/nutrients';
import { prettyDate, todayISO } from '../lib/dates';
import { useSettings } from '../lib/settings';
import { ReviewCard } from '../components/ReviewCard';
import { useToast } from '../components/ui';

const TEXT_KEY = 'act.pendingText';
const HINT_KEY = 'act.pendingHint';

export function AddPanel({ date, docked, onGoSettings }: { date: string; docked?: boolean; onGoSettings: () => void }) {
  const toast = useToast();
  const { apiKey } = useSettings();
  const { profile, math } = useTargets();
  const dayEntries = useEntries(date);
  const saved = useLiveQuery(() => db.savedItems.toArray(), []) ?? [];

  const [text, setText] = useState(() => localStorage.getItem(TEXT_KEY) ?? '');
  const [hint, setHint] = useState(() => localStorage.getItem(HINT_KEY) ?? '');
  const [showHint, setShowHint] = useState(() => !!localStorage.getItem(HINT_KEY));
  const [image, setImage] = useState<{ dataUrl: string; base64: string; mediaType: 'image/jpeg' } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ClaudeError | null>(null);
  const [question, setQuestion] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cost, setCost] = useState<number | undefined>();
  const [dismissedMatch, setDismissedMatch] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  // Keep what was typed, so an error / reload / tab switch never loses it.
  useEffect(() => localStorage.setItem(TEXT_KEY, text), [text]);
  useEffect(() => localStorage.setItem(HINT_KEY, hint), [hint]);

  const match = useMemo(() => (text.trim().length >= 3 ? findLibraryMatch(text, saved) : null), [text, saved]);
  const showMatch = match && !draft && !loading && dismissedMatch !== match.item.id;

  const quick = useMemo(
    () =>
      [...saved]
        .sort((a, b) => b.favorite - a.favorite || b.lastUsedAt - a.lastUsedAt || b.useCount - a.useCount)
        .slice(0, 8),
    [saved],
  );

  function reset() {
    setText('');
    setHint('');
    setImage(null);
    setQuestion(null);
    setAnswer('');
    setDraft(null);
    setError(null);
    setCost(undefined);
    setDismissedMatch(null);
    localStorage.removeItem(TEXT_KEY);
    localStorage.removeItem(HINT_KEY);
  }

  async function estimate(clarAnswer?: string) {
    if (!text.trim() && !image) return;
    setLoading(true);
    setError(null);
    try {
      const res = await estimateNutrition({
        description: text,
        portionHint: hint,
        image: image ? { mediaType: image.mediaType, base64: image.base64 } : undefined,
        clarification: question && clarAnswer ? { question, answer: clarAnswer } : undefined,
        profile,
        targets: math.final,
        eatenToday: sumNutrients(dayEntries.map((e) => e.nutrients)),
      });
      setCost((c) => (c ?? 0) + res.costUsd);
      if (res.kind === 'question') {
        setQuestion(res.question);
      } else {
        setQuestion(null);
        setDraft(draftFromEstimate(res.estimate, [text, hint, clarAnswer].filter(Boolean).join(' · '), date));
      }
    } catch (e) {
      setError(e instanceof ClaudeError ? e : new ClaudeError('other', String(e)));
    } finally {
      setLoading(false);
    }
  }

  async function onPickFile(f: File | undefined) {
    if (!f) return;
    try {
      setImage(await fileToImage(f));
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Could not load image', error: true });
    }
  }

  const useSaved = (s: SavedItem) => {
    setDraft(draftFromSaved(s, date));
    setCost(undefined);
  };

  const composer = (
    <div className="composer">
      {date !== todayISO() && <p className="small muted">Logging to <b style={{ color: 'var(--text)' }}>{prettyDate(date)}</b></p>}
      {!apiKey && (
        <div className="notice info small">
          Add your Anthropic API key to get estimates.{' '}
          <button className="btn sm ghost" style={{ color: 'var(--accent-hi)', padding: 0, minHeight: 0 }} onClick={onGoSettings}>
            Open settings →
          </button>
        </div>
      )}
      <textarea
        placeholder="What did you eat? e.g. 2 scrambled eggs with butter, a slice of sourdough and a black coffee"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void estimate();
        }}
        disabled={loading}
        aria-label="What did you eat?"
      />
      {showHint && (
        <input placeholder="Portion / quantity hint (optional), e.g. 350 g cooked rice" value={hint} onChange={(e) => setHint(e.target.value)} disabled={loading} />
      )}
      <div className="tools">
        {image && (
          <div className="thumb">
            <img src={image.dataUrl} alt="Food" />
            <button onClick={() => setImage(null)} aria-label="Remove photo">×</button>
          </div>
        )}
        <button className="btn sm" onClick={() => camRef.current?.click()} disabled={loading}>Camera</button>
        <button className="btn sm" onClick={() => fileRef.current?.click()} disabled={loading}>Photo</button>
        {!showHint && <button className="btn sm ghost" onClick={() => setShowHint(true)}>+ Portion hint</button>}
        <div className="grow" />
        <button className="btn primary" onClick={() => void estimate()} disabled={loading || (!text.trim() && !image)} style={{ minWidth: 120 }}>
          {loading ? <span className="spinner" /> : 'Estimate'}
        </button>
      </div>
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void onPickFile(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { void onPickFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );

  const results = (
    <>
      {showMatch && match && (
        <div className="notice info match">
          <span className="grow">
            Use saved: <b>{match.item.name}</b>?{' '}
            <span className="muted small tnum">
              {fmtN(match.item.nutrients.calories)} kcal · {fmtN(match.item.nutrients.protein_g)} g P · no API call
            </span>
          </span>
          <div className="row">
            <button className="btn sm ghost" onClick={() => setDismissedMatch(match.item.id!)}>No</button>
            <button className="btn sm primary" onClick={() => useSaved(match.item)}>Use</button>
          </div>
        </div>
      )}

      {error && (
        <div className="notice error stack tight">
          <span>{error.message}</span>
          {error.kind === 'no_key' || error.kind === 'auth' ? (
            <button className="btn sm" onClick={onGoSettings} style={{ alignSelf: 'flex-start' }}>Open settings</button>
          ) : (
            <button className="btn sm" onClick={() => void estimate()} style={{ alignSelf: 'flex-start' }}>Try again</button>
          )}
        </div>
      )}

      {question && !draft && (
        <div className="card stack">
          <span className="muted small">Claude asks</span>
          <p>{question}</p>
          <div className="row">
            <input
              className="grow"
              value={answer}
              placeholder="Your answer"
              autoFocus
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && answer.trim() && void estimate(answer)}
            />
            <button className="btn primary" disabled={loading || !answer.trim()} onClick={() => void estimate(answer)}>
              {loading ? <span className="spinner" /> : 'Send'}
            </button>
          </div>
        </div>
      )}

      {draft && (
        <div className="card">
          <ReviewCard draft={draft} setDraft={setDraft} mode="new" costUsd={cost} onDone={reset} onCancel={() => { setDraft(null); setCost(undefined); }} />
        </div>
      )}

      {!draft && !question && !loading && (
        <div className="stack tight">
          {quick.length > 0 && (
            <>
              <span className="muted xs">Quick re-log</span>
              <div className="chips">
                {quick.map((s) => (
                  <button key={s.id} className="chip" onClick={() => useSaved(s)}>
                    {s.favorite ? '★ ' : ''}
                    {s.name}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="chips" style={{ marginTop: 4 }}>
            {[250, 500].map((ml) => (
              <button
                key={ml}
                className="chip"
                onClick={async () => {
                  const id = await quickWater(ml, date);
                  toast({ text: `+${ml} ml water`, action: { label: 'Undo', run: () => void db.entries.delete(id) } });
                }}
              >
                + Water {ml} ml
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );

  if (docked) {
    // Mobile "Add" tab: results above, composer docked near the thumb.
    return (
      <div className="add-mobile">
        <div className="scroll">{results}</div>
        {!draft && <div className="dock">{composer}</div>}
      </div>
    );
  }
  return (
    <div className="stack">
      {composer}
      {results}
    </div>
  );
}
