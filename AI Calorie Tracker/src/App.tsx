import { useEffect, useState } from 'react';
import { BookMarked, ChartLine, Gauge, Plus, UserRound, type LucideIcon } from 'lucide-react';
import { useMediaQuery } from './lib/hooks';
import { todayISO } from './lib/dates';
import type { Meal } from './lib/db';
import { ToastProvider } from './components/ui';
import { DateSwitcher, DayLog, Summary } from './views/Today';
import { AddPanel } from './views/AddPanel';
import { Library } from './views/Library';
import { Stats } from './views/Stats';
import { Profile } from './views/Profile';

type Tab = 'today' | 'add' | 'library' | 'stats' | 'profile';
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'today', label: 'Today', icon: Gauge },
  { id: 'add', label: 'Add', icon: Plus },
  { id: 'library', label: 'Library', icon: BookMarked },
  { id: 'stats', label: 'Stats', icon: ChartLine },
  { id: 'profile', label: 'Profile', icon: UserRound },
];
const ICON = { size: 18, strokeWidth: 1.5 } as const;

function readHash(): Tab {
  const h = location.hash.replace('#', '') as Tab;
  return TABS.some((t) => t.id === h) ? h : 'today';
}

/** Flat mark: a scale dial with a needle. */
function BrandMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
      <circle cx="10" cy="10" r="8.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 10 L13.6 5.6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M10 1.75v2.1M18.25 10h-2.1M1.75 10h2.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const [tab, setTabState] = useState<Tab>(readHash);
  const [date, setDate] = useState(todayISO());
  const [addMeal, setAddMeal] = useState<Meal | undefined>();
  const desktop = useMediaQuery('(min-width: 900px)');

  useEffect(() => {
    const on = () => setTabState(readHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // Roll over to the new day if the app stays open past midnight.
  useEffect(() => {
    let last = todayISO();
    const id = window.setInterval(() => {
      const now = todayISO();
      if (now !== last) {
        setDate((d) => (d === last ? now : d));
        last = now;
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const setTab = (t: Tab) => {
    if (location.hash !== `#${t}`) history.replaceState(null, '', `#${t}`);
    setTabState(t);
    window.scrollTo({ top: 0 });
  };

  // On desktop "Add" lives on the Today screen.
  const effective: Tab = desktop && tab === 'add' ? 'today' : tab;
  const startAdd = (meal?: Meal) => {
    setAddMeal(meal);
    if (desktop) {
      const el = document.getElementById('food-input') as HTMLTextAreaElement | null;
      el?.focus();
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } else {
      setTab('add');
    }
  };
  const goSettings = () => {
    setTab('profile');
    setTimeout(() => document.getElementById('settings')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  return (
    <ToastProvider>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>
        Skip to content
      </a>
      <div className="app">
        <nav className="rail" aria-label="Main">
          <div className="brand">
            <BrandMark />
            Calorie Tracker
          </div>
          {TABS.filter((t) => t.id !== 'add').map((t) => (
            <button key={t.id} className={effective === t.id ? 'active' : ''} onClick={() => setTab(t.id)} aria-current={effective === t.id ? 'page' : undefined}>
              <t.icon {...ICON} />
              {t.label}
            </button>
          ))}
        </nav>

        <main className="main" id="main" tabIndex={-1} style={{ outline: 'none' }}>
          {effective === 'today' &&
            (desktop ? (
              <div className="page" key="today">
                <div className="page-head">
                  <DateSwitcher date={date} setDate={setDate} />
                </div>
                <div className="today-grid">
                  <div className="stack">
                    <Summary date={date} />
                    <DayLog date={date} onAdd={startAdd} />
                  </div>
                  <div className="side">
                    <div className="card">
                      <div className="card-title">
                        <h2>Add food</h2>
                        <span className="keys" title="Shift + Enter for a new line">
                          <kbd>Enter</kbd> to estimate
                        </span>
                      </div>
                      <AddPanel date={date} meal={addMeal} onMealChange={setAddMeal} onGoSettings={goSettings} />
                    </div>
                    <Library date={date} compact />
                  </div>
                </div>
              </div>
            ) : (
              <div className="page" key="today-m">
                <div className="mobile-top">
                  <DateSwitcher date={date} setDate={setDate} />
                </div>
                <Summary date={date} />
                <DayLog date={date} onAdd={startAdd} />
              </div>
            ))}
          {effective === 'add' && <AddPanel date={date} meal={addMeal} onMealChange={setAddMeal} docked onGoSettings={goSettings} />}
          {effective === 'library' && (
            <div className="page" key="library">
              <Library date={date} />
            </div>
          )}
          {effective === 'stats' && <Stats />}
          {effective === 'profile' && <Profile />}
        </main>

        <nav className="tabbar" aria-label="Main">
          {TABS.map((t) =>
            t.id === 'add' ? (
              <button key={t.id} className={`tab ${tab === 'add' ? 'active' : ''}`} onClick={() => setTab('add')} aria-label="Add food">
                <span className="tab-add">
                  <Plus size={22} strokeWidth={1.75} />
                </span>
              </button>
            ) : (
              <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
                <t.icon size={20} strokeWidth={1.5} />
                <span>{t.label}</span>
              </button>
            ),
          )}
        </nav>
      </div>
    </ToastProvider>
  );
}
