import { del, get, set } from 'idb-keyval';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { announceGame, setCalloutValidator } from '../callout/calloutQueue';
import { initialState } from '../domain/defaults';
import { reduce, type Action } from '../domain/reducer';
import { DomainError, type AppState } from '../domain/types';
import { normaliseState } from './backup';

/** Saves to IndexedDB, the browser's built-in storage on this device. */
const idbStorage: StateStorage = {
  getItem: async (name) => (await get<string>(name)) ?? null,
  setItem: (name, value) => set(name, value),
  removeItem: (name) => del(name),
};

interface Store {
  data: AppState;
  hydrated: boolean;
  /** The last rule the user broke, shown as a toast. */
  error?: { message: string; at: number };
  /** Applies an action. Returns false (and sets `error`) if it broke a rule. */
  dispatch: (action: Action) => boolean;
  replaceAll: (data: AppState) => void;
  clearError: () => void;
}

export const useStore = create<Store>()(
  persist(
    (setState, getState) => ({
      data: initialState(),
      hydrated: false,
      error: undefined,
      dispatch: (action) => {
        const before = getState().data;
        let after: AppState;
        try {
          after = reduce(before, action);
        } catch (e) {
          if (e instanceof DomainError) {
            setState({ error: { message: e.message, at: Date.now() } });
            return false;
          }
          throw e;
        }
        setState({ data: after, error: undefined });
        // Call out every game that has just gone onto a court.
        const wasPlaying = new Set(before.games.filter((g) => g.status === 'playing').map((g) => g.id + g.courtId));
        for (const g of after.games) {
          if (g.status === 'playing' && !wasPlaying.has(g.id + g.courtId)) announceGame(after, g);
        }
        return true;
      },
      replaceAll: (data) => setState({ data }),
      clearError: () => setState({ error: undefined }),
    }),
    {
      name: 'opencourt',
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ data: s.data }),
      merge: (persisted, current) => {
        const p = persisted as { data?: unknown } | undefined;
        if (!p?.data) return current;
        try {
          return { ...current, data: normaliseState(p.data) };
        } catch {
          return current;
        }
      },
      onRehydrateStorage: () => () => useStore.setState({ hydrated: true }),
    },
  ),
);

// Skip call-outs for games that have since moved court, finished or been cancelled.
setCalloutValidator((c) =>
  useStore.getState().data.games.some((g) => g.id === c.gameId && g.status === 'playing' && g.courtId === c.courtId),
);

// Reservations end by themselves: check every 30 seconds.
setInterval(() => {
  const { data, hydrated } = useStore.getState();
  const t = Date.now();
  if (hydrated && data.courts.some((c) => c.reservation?.until !== undefined && c.reservation.until <= t)) {
    useStore.getState().dispatch({ type: 'RELEASE_COURT', at: t });
  }
}, 30000);

export const dispatch = (action: Action) => useStore.getState().dispatch(action);
export const getData = () => useStore.getState().data;
export const showError = (message: string) => useStore.setState({ error: { message, at: Date.now() } });
