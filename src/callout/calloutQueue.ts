import { create } from 'zustand';
import type { AppState, Game, Id } from '../domain/types';
import { playChime } from './chime';
import { speak } from './speech';

export interface Callout {
  key: number;
  gameId: Id;
  courtId?: Id;
  courtName: string;
  teamA: string[];
  teamB: string[];
  /** Pairs to be decided on court: just list the players. */
  pending: boolean;
  text: string;
}

/** The banner currently on screen. */
export const useCallout = create<{ current?: Callout; dismiss: () => void }>((set) => ({
  current: undefined,
  dismiss: () => {
    set({ current: undefined });
    wake?.();
  },
}));

/** Checks a call-out still applies when its turn comes (the game may have moved or ended). */
let stillValid: (c: Callout) => boolean = () => true;
export function setCalloutValidator(fn: (c: Callout) => boolean) {
  stillValid = fn;
}

const queue: { callout: Callout; chime: boolean; voice: boolean; seconds: number }[] = [];
let running = false;
let key = 0;
let wake: (() => void) | undefined;

function joinNames(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
}

export function describeGame(state: AppState, game: Game): Callout {
  const name = (id: Id) => state.members.find((m) => m.id === id)?.name ?? 'Unknown';
  const showCourts = state.settings.showCourts;
  const courtName = showCourts ? (state.courts.find((c) => c.id === game.courtId)?.name ?? 'Court') : 'You’re on';
  const teamA = game.teamA.map(name);
  const teamB = game.teamB.map(name);
  const pending = !!game.teamsPending;
  return {
    key: ++key,
    gameId: game.id,
    courtId: game.courtId,
    courtName,
    teamA,
    teamB,
    pending,
    text: (showCourts ? `${courtName}. ` : 'Next game, please take the next free court. ') +
      (pending ? `${joinNames([...teamA, ...teamB])}.` : `${joinNames(teamA)}, versus ${joinNames(teamB)}.`),
  };
}

/** Queues a call-out for a game that has just gone on court. */
export function announceGame(state: AppState, game: Game) {
  const { chime, voice, bannerSeconds } = state.settings.callout;
  queue.push({ callout: describeGame(state, game), chime, voice, seconds: bannerSeconds });
  void run();
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      wake = undefined;
      resolve();
    }
    wake = done;
  });

async function run() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const item = queue.shift()!;
      if (!stillValid(item.callout)) continue;
      const started = Date.now();
      useCallout.setState({ current: item.callout });
      if (item.chime) await playChime().catch(() => {});
      if (item.voice) await speak(item.callout.text);
      // Keep the banner up for the rest of its time, unless someone dismisses it.
      const left = item.seconds * 1000 - (Date.now() - started);
      if (left > 0 && useCallout.getState().current?.key === item.callout.key) await wait(left);
      if (useCallout.getState().current?.key === item.callout.key) useCallout.setState({ current: undefined });
    }
  } finally {
    running = false;
  }
}
