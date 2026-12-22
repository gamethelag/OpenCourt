import { useEffect, useState, useSyncExternalStore } from 'react';
import { useStore } from '../store/store';

/** The current time, refreshed every `ms` milliseconds (for "on court for 12 min"). */
export function useNow(ms = 15000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Phone-sized screens, upright or on their side. Same query as phone.css. */
const PHONE_QUERY = '(max-width: 760px), (max-width: 960px) and (max-height: 500px)';
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const q = window.matchMedia(PHONE_QUERY);
      q.addEventListener('change', onChange);
      return () => q.removeEventListener('change', onChange);
    },
    () => window.matchMedia(PHONE_QUERY).matches,
  );
}

export const useData = () => useStore((s) => s.data);

export type Route = 'board' | 'stats' | 'admin' | 'tournament' | 'help';

/** Which page is showing, kept in the URL hash so the back button works. */
export function useRoute(): [Route, (r: Route) => void] {
  const read = (): Route => {
    const h = window.location.hash.slice(1);
    return h === 'stats' || h === 'admin' || h === 'tournament' || h === 'help' ? h : 'board';
  };
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const onHash = () => setRoute(read());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return [route, (r) => (window.location.hash = r)];
}

export function minutesSince(t: number | undefined, now: number): string {
  if (!t) return '';
  const m = Math.max(0, Math.floor((now - t) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
