import { useEffect, useState } from 'react';
import { useMediaQuery } from './lib/hooks';
import { todayISO } from './lib/dates';
import { ToastProvider } from './components/ui';
import { DateSwitcher, DayLog, Summary } from './views/Today';
import { AddPanel } from './views/AddPanel';
import { Library } from './views/Library';
import { Stats } from './views/Stats';
import { Profile } from './views/Profile';

type Tab = 'today' | 'add' | 'library' | 'stats' | 'profile';
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'add', label: 'Add' },
  { id: 'library', label: 'Library' },
  { id: 'stats', label: 'Stats' },
  { id: 'profile', label: 'Profile' },
];

function readHash(): Tab {
  const h = location.hash.replace('#', '') as Tab;
  return TABS.some((t) => t.id === h) ? h : 'today';
}

export default function App() {
  const [tab, setTabState] = useState<Tab>(readHash);
  const [date, setDate] = useState(todayISO());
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
  const goSettings = () => {
    setTab('profile');
    setTimeout(() => document.getElementById('settings')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  return (
    <ToastProvider>
      <div className="app">
        <nav className="rail" aria-label="Main">
          <div className="brand">
            Calorie Tracker <span>· AI</span>
          </div>
          {TABS.filter((t) => t.id !== 'add').map((t) => (
            <button key={t.id} className={effective === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>

        <main className="main">
          {effective === 'today' &&
            (desktop ? (
              <div className="page">
                <div className="page-head">
                  <DateSwitcher date={date} setDate={setDate} />
                </div>
                <div className="today-grid">
                  <div className="stack">
                    <Summary date={date} />
                    <DayLog date={date} />
                  </div>
                  <div className="side">
                    <div className="card">
                      <div className="card-title">
                        <h2>Add food</h2>
                        <span className="dim xs">Ctrl + Enter to estimate</span>
                      </div>
                      <AddPanel date={date} onGoSettings={goSettings} />
                    </div>
                    <Library date={date} compact />
                  </div>
                </div>
              </div>
            ) : (
              <div className="page">
                <div className="page-head">
                  <DateSwitcher date={date} setDate={setDate} />
                </div>
                <Summary date={date} />
                <DayLog date={date} />
              </div>
            ))}
          {effective === 'add' && <AddPanel date={date} docked onGoSettings={goSettings} />}
          {effective === 'library' && (
            <div className="page">
              <Library date={date} />
            </div>
          )}
          {effective === 'stats' && <Stats />}
          {effective === 'profile' && <Profile />}
        </main>

        <nav className="tabbar" aria-label="Main">
          {TABS.map((t) =>
            t.id === 'add' ? (
              <button key={t.id} className={`tab add-tab ${tab === 'add' ? 'active' : ''}`} onClick={() => setTab('add')} aria-label="Add food">
                <span className="plus">+</span>
              </button>
            ) : (
              <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
                <span>{t.label}</span>
                <span className="dot" />
              </button>
            ),
          )}
        </nav>
      </div>
    </ToastProvider>
  );
}
