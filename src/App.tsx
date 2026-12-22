import { useEffect, useState } from 'react';
import { Icon, Logo } from './components/Icon';
import { CalloutBanner } from './components/CalloutBanner';
import { closeClub } from './components/closeClub';
import { MADE_BY, REPO_URL } from './config';
import { PromptHost } from './components/prompts';
import { Toasts } from './components/Toast';
import { useData, useNow, useRoute, type Route } from './hooks/hooks';
import { Admin } from './pages/Admin';
import { Board } from './pages/Board';
import { Stats } from './pages/Stats';
import { currentTournament, Tournament } from './pages/Tournament';
import { Help } from './pages/Help';
import { useStore } from './store/store';

export default function App() {
  const hydrated = useStore((s) => s.hydrated);
  const data = useData();
  const [route, go] = useRoute();
  const now = useNow(10000);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);

  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  if (!hydrated) return <div className="loading">Loading OpenCourt…</div>;

  const tabs: { route: Route; label: string; show: boolean }[] = [
    { route: 'board', label: 'Courts', show: true },
    { route: 'stats', label: data.settings.features.results ? 'Rankings' : 'Stats', show: data.settings.features.stats },
    { route: 'tournament', label: 'Tournament', show: !!currentTournament(data) },
    { route: 'admin', label: 'Admin', show: true },
    { route: 'help', label: 'How to use', show: true },
  ];
  const page =
    route === 'stats' && data.settings.features.stats ? (
      <Stats />
    ) : route === 'admin' ? (
      <Admin />
    ) : route === 'help' ? (
      <Help />
    ) : route === 'tournament' ? (
      <Tournament />
    ) : (
      <Board />
    );

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo /> OpenCourt
        </div>
        <nav className="tabs">
          {tabs
            .filter((t) => t.show)
            .map((t) => (
              <button key={t.route} className={route === t.route ? 'active' : ''} onClick={() => go(t.route)}>
                {t.label}
              </button>
            ))}
        </nav>
        <div className="topbar-right">
          {data.currentSessionId ? (
            <button className="btn btn-ghost topbar-close" onClick={closeClub}>
              Close club
            </button>
          ) : (
            <span className="night-status">Club closed</span>
          )}
          <span className="clock">{new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          <button
            className="btn btn-ghost hide-phone"
            onClick={() => (fullscreen ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
          >
            <Icon name={fullscreen ? 'shrink' : 'expand'} /> {fullscreen ? 'Exit full screen' : 'Full screen'}
          </button>
        </div>
      </header>
      <main className="content">{page}</main>
      <footer className="footer">
        OpenCourt · made by {MADE_BY}
        {REPO_URL && (
          <>
            {' · '}
            <span className="footer-link" title={REPO_URL}>
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden fill="currentColor">
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
              </svg>
              GitHub
            </span>
          </>
        )}
      </footer>
      <CalloutBanner />
      <PromptHost />
      <Toasts />
    </div>
  );
}
