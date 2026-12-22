import { balancedGames, randomGame } from '../domain/matchmaking';
import { autoPickWanted, defaultMode } from '../domain/queue';
import { createGame } from './actions';
import { useStore } from './store';

let running = false;

/**
 * Auto-pick: while it's on, makes games (Random or Balanced) until every free
 * court is filled, plus one waiting in Next up when pre-picking is on. Runs
 * after every change and every few seconds; switches itself off when its time is up.
 */
export function runAutoPick(now = Date.now()) {
  if (running) return;
  running = true;
  try {
    const store = useStore.getState();
    const a = store.data.settings.autoPick;
    if (!store.hydrated || !a) return;
    if (a.until !== undefined && a.until <= now) {
      store.dispatch({ type: 'UPDATE_SETTINGS', patch: { autoPick: undefined } });
      return;
    }
    for (let i = 0; i < 12 && autoPickWanted(useStore.getState().data, now) > 0; i++) {
      const data = useStore.getState().data;
      const mode = defaultMode(data);
      let teams: { teamA: string[]; teamB: string[] } | undefined;
      if (a.method === 'balanced') {
        const best = balancedGames(data, mode)[0];
        if (best) teams = { teamA: best.teamA, teamB: best.teamB };
      } else {
        const r = randomGame(data, mode);
        if (r.ok) teams = r.game;
      }
      if (!teams) return; // not enough people waiting yet
      const ok = createGame(mode, teams.teamA, teams.teamB, { teamsPending: mode === 'doubles' && data.settings.pairsOnCourt });
      if (!ok) return;
    }
  } finally {
    running = false;
  }
}

/** Starts auto-pick watching the store (after any change, and every 5 seconds for its time limit). */
export function startAutoPick() {
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      runAutoPick();
    }, 50);
  };
  useStore.subscribe(later);
  setInterval(later, 5000);
}
