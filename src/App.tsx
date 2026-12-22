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
  ];
  const page =
    route === 'stats' && data.settings.features.stats ? (
      <Stats />
    ) : route === 'admin' ? (
      <Admin />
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
            className="btn btn-ghost"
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
            <span className="footer-link">{REPO_URL.replace(/^https?:\/\//, '')}</span>
          </>
        )}
      </footer>
      <CalloutBanner />
      <PromptHost />
      <Toasts />
    </div>
  );
}
