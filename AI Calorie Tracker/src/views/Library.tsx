import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CATEGORIES, CATEGORY_LABEL, db, type Category, type SavedItem } from '../lib/db';
import { draftFromSaved, logDraft, type Draft } from '../lib/actions';
import { tokens } from '../lib/match';
import { emptyNutrients, fmtN } from '../lib/nutrients';
import { nowTime, mealForTime } from '../lib/dates';
import { MultiplierPicker, Sheet, useToast } from '../components/ui';
import { ReviewCard } from '../components/ReviewCard';

type Filter = 'all' | 'favorites' | 'recent' | Category;

export function Library({ date, compact }: { date: string; compact?: boolean }) {
  const toast = useToast();
  const items = useLiveQuery(() => db.savedItems.toArray(), []);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>(compact ? 'recent' : 'all');
  const [relog, setRelog] = useState<{ item: SavedItem; mult: number } | null>(null);
  const [review, setReview] = useState<{ draft: Draft; mode: 'new' | 'library' } | null>(null);

  const list = useMemo(() => {
    let l = items ?? [];
    if (filter === 'favorites') l = l.filter((i) => i.favorite);
    else if (filter === 'recent') l = l.filter((i) => i.lastUsedAt > 0);
    else if (filter !== 'all') l = l.filter((i) => i.category === filter);
    const qt = tokens(q);
    if (q.trim()) {
      const ql = q.toLowerCase();
      l = l.filter((i) => {
        const hay = `${i.name} ${i.description}`.toLowerCase();
        return hay.includes(ql) || qt.every((t) => hay.includes(t));
      });
    }
    return [...l].sort((a, b) =>
      filter === 'recent' ? b.lastUsedAt - a.lastUsedAt : b.favorite - a.favorite || b.useCount - a.useCount || a.name.localeCompare(b.name),
    );
  }, [items, q, filter]);

  async function quickLog(item: SavedItem, mult: number) {
    const id = await logDraft(draftFromSaved(item, date, mult), false);
    toast({ text: `Logged ${mult !== 1 ? `${mult}× ` : ''}“${item.name}”`, action: { label: 'Undo', run: () => void db.entries.delete(id) } });
    setRelog(null);
  }

  function newItem() {
    const time = nowTime();
    setReview({
      mode: 'library',
      draft: {
        name: 'New item',
        category: 'food',
        description: '',
        portion_description: '1 serving',
        items: [],
        base: emptyNutrients(),
        multiplier: 1,
        confidence: 'high',
        assumptions: '',
        comment: '',
        recipeServings: null,
        date,
        time,
        meal: mealForTime(time),
      },
    });
  }

  const filters: { v: Filter; label: string }[] = [
    { v: 'all', label: 'All' },
    { v: 'favorites', label: '★ Pinned' },
    { v: 'recent', label: 'Recent' },
    ...CATEGORIES.map((c) => ({ v: c as Filter, label: CATEGORY_LABEL[c] })),
  ];

  return (
    <div className={compact ? 'card stack' : 'stack'}>
      <div className="spread">
        {compact ? <h2>Library</h2> : <h1>Library</h1>}
        <button className="btn sm" onClick={newItem}>+ New item</button>
      </div>
      <input type="search" placeholder="Search saved foods, drinks, meals…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">
        {filters.map((f) => (
          <button key={f.v} className={`chip ${filter === f.v ? 'on' : ''}`} onClick={() => setFilter(f.v)}>
            {f.label}
          </button>
        ))}
      </div>

      <div className="lib-list">
        {items && list.length === 0 && (
          <p className="empty">
            {items.length === 0 ? 'Nothing saved yet. Use “Log & Save” after an estimate, or add an item by hand.' : 'No matches.'}
          </p>
        )}
        {list.map((item) => (
          <div key={item.id}>
            <div className="lib-item">
              <button
                className={`star ${item.favorite ? 'on' : ''}`}
                aria-label={item.favorite ? 'Unpin' : 'Pin'}
                onClick={() => db.savedItems.update(item.id!, { favorite: item.favorite ? 0 : 1 })}
              >
                {item.favorite ? '★' : '☆'}
              </button>
              <div className="grow" onClick={() => setReview({ draft: draftFromSaved(item, date), mode: 'library' })} role="button" tabIndex={0}>
                <div className="ellipsis">{item.name}</div>
                <div className="muted xs tnum ellipsis">
                  {CATEGORY_LABEL[item.category].replace(/s$/, '')} · {fmtN(item.nutrients.calories)} kcal · {fmtN(item.nutrients.protein_g)} P ·{' '}
                  {fmtN(item.nutrients.carbs_g)} C · {fmtN(item.nutrients.fat_g)} F
                  {item.category === 'recipe' && item.recipeServings ? ` · per serving (batch ${item.recipeServings})` : ''}
                </div>
              </div>
              <button className="btn sm" onClick={() => setRelog(relog?.item.id === item.id ? null : { item, mult: 1 })}>
                Log
              </button>
            </div>
            {relog && relog.item.id === item.id && (
              <div className="row wrap" style={{ padding: '10px 0 14px', borderBottom: '1px solid var(--border)', justifyContent: 'space-between' }}>
                <MultiplierPicker value={relog.mult} onChange={(m) => setRelog({ ...relog, mult: m })} />
                <div className="row">
                  <span className="muted small tnum">{fmtN(item.nutrients.calories * relog.mult)} kcal</span>
                  <button className="btn sm ghost" onClick={() => setReview({ draft: draftFromSaved(item, date, relog.mult), mode: 'new' })}>
                    Review
                  </button>
                  <button className="btn sm primary" onClick={() => void quickLog(item, relog.mult)}>
                    Log now
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {review && (
        <Sheet onClose={() => setReview(null)}>
          <ReviewCard
            draft={review.draft}
            setDraft={(d) => setReview({ ...review, draft: d })}
            mode={review.mode}
            onDone={() => {
              setReview(null);
              setRelog(null);
            }}
            onCancel={() => setReview(null)}
          />
        </Sheet>
      )}
    </div>
  );
}
