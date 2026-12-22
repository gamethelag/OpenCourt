import { tournamentCourtIds } from './tournament';
import type { AppState, Game, Id, Mode } from './types';

/** The format new games use: doubles, unless an admin has allowed singles and made them the default. */
export function defaultMode(state: AppState): Mode {
  return state.settings.allowSingles ? state.settings.mode : 'doubles';
}

export function playersNeeded(mode: Mode): number {
  return mode === 'doubles' ? 4 : 2;
}

export function isCheckedIn(state: AppState, id: Id): boolean {
  return id in state.presence.checkedInAt;
}

export function isResting(state: AppState, id: Id): boolean {
  return state.presence.resting.includes(id);
}

/** Games that are on court or waiting for one. */
export function activeGames(state: AppState): Game[] {
  return state.games.filter((g) => g.status === 'playing' || g.status === 'waiting');
}

/** The active game a player is in, if any. */
export function activeGameOf(state: AppState, id: Id): Game | undefined {
  return activeGames(state).find((g) => g.teamA.includes(id) || g.teamB.includes(id));
}

/** Idle players who can be picked right now (in the queue and not resting), in queue order. */
export function availableQueue(state: AppState): Id[] {
  return state.presence.queue.filter((id) => !isResting(state, id));
}

/** The person whose turn it is to pick: the first non-resting player in the queue. */
export function currentPicker(state: AppState): Id | undefined {
  return availableQueue(state)[0];
}

/**
 * Who the picker may choose from: the next N available players in the queue,
 * or every available player when the window is switched off.
 */
export function pickCandidates(state: AppState, picker: Id | undefined = currentPicker(state)): Id[] {
  const rest = availableQueue(state).filter((id) => id !== picker);
  const { pickWindowEnabled, pickWindowSize } = state.settings;
  return pickWindowEnabled ? rest.slice(0, pickWindowSize) : rest;
}

/** Available players beyond the pick window, in queue order (empty if the window is off). */
export function laterCandidates(state: AppState, picker: Id | undefined = currentPicker(state)): Id[] {
  const { pickWindowEnabled, pickWindowSize } = state.settings;
  if (!pickWindowEnabled) return [];
  return availableQueue(state).filter((id) => id !== picker).slice(pickWindowSize);
}

export function hasFreeCourt(state: AppState): boolean {
  const busy = new Set(state.games.filter((g) => g.status === 'playing').map((g) => g.courtId));
  const tournament = tournamentCourtIds(state);
  return state.courts.some((c) => c.enabled && !c.reservation && !tournament.has(c.id) && !busy.has(c.id));
}

/**
 * Why a new game can't be made right now (courts full and pre-picking is off,
 * or Next up is at its limit), or undefined if it can.
 */
export function pickBlockedReason(state: AppState): string | undefined {
  if (hasFreeCourt(state)) return undefined;
  const { enabled, maxWaiting } = state.settings.prePick;
  if (!enabled) return 'Wait for a court to come free.';
  const waiting = state.games.filter((g) => g.status === 'waiting').length;
  if (waiting >= maxWaiting) return `Next up is full (${maxWaiting} game${maxWaiting === 1 ? '' : 's'}).`;
  return undefined;
}

/** Waiting games in the order they will go on court. */
export function waitingGames(state: AppState): Game[] {
  return state.games.filter((g) => g.status === 'waiting');
}

export function gamesTonight(state: AppState, id: Id): number {
  if (!state.currentSessionId) return 0;
  return state.games.filter(
    (g) =>
      g.sessionId === state.currentSessionId &&
      g.status === 'finished' &&
      (g.teamA.includes(id) || g.teamB.includes(id)),
  ).length;
}

export interface Overlap {
  game: Game;
  /** The players in both the new group and that game. */
  shared: Id[];
}

/** Tonight's games (not cancelled), newest first: the repeat check covers the whole club night. */
function tonightsGames(state: AppState): Game[] {
  return state.games
    .filter((g) => g.sessionId === state.currentSessionId && g.status !== 'cancelled')
    .sort((a, b) => (b.startedAt ?? b.createdAt) - (a.startedAt ?? a.createdAt));
}

/**
 * The game tonight sharing the most players with this group (at least two), if any:
 * used to nudge people towards new combinations. Ties go to the most recent game.
 */
export function recentOverlap(state: AppState, players: Id[]): Overlap | undefined {
  let best: Overlap | undefined;
  for (const g of tonightsGames(state)) {
    const shared = players.filter((p) => g.teamA.includes(p) || g.teamB.includes(p));
    if (shared.length >= 2 && (!best || shared.length > best.shared.length)) best = { game: g, shared };
  }
  return best;
}

/** How many games `other` has shared with `id` tonight, and when the last one started (undefined if none). */
export function recentlyWith(state: AppState, id: Id, other: Id): { count: number; last: number } | undefined {
  const shared = tonightsGames(state).filter((x) => {
    const p = [...x.teamA, ...x.teamB];
    return p.includes(id) && p.includes(other);
  });
  return shared.length ? { count: shared.length, last: shared[0].startedAt ?? shared[0].createdAt } : undefined;
}

/** How many times two players have been partners (same side) tonight. Pairs decided on court count once logged. */
export function partneredCount(state: AppState, a: Id, b: Id): number {
  return tonightsGames(state).filter(
    (g) => !g.teamsPending && [g.teamA, g.teamB].some((team) => team.includes(a) && team.includes(b)),
  ).length;
}

/** Partner pairs in a split who have already partnered tonight, most frequent first. */
export function repeatPartners(state: AppState, split: { teamA: Id[]; teamB: Id[] }): { pair: [Id, Id]; count: number }[] {
  return [split.teamA, split.teamB]
    .filter((team) => team.length === 2)
    .map((team) => ({ pair: [team[0], team[1]] as [Id, Id], count: partneredCount(state, team[0], team[1]) }))
    .filter((x) => x.count > 0)
    .sort((x, y) => y.count - x.count);
}

/** The largest number of these players found together in one game tonight (0 if fewer than two). */
export function repeatScore(state: AppState, players: Id[]): number {
  return recentOverlap(state, players)?.shared.length ?? 0;
}

/** Whether auto-pick is switched on at this moment. */
export function autoPickActive(state: AppState, now: number): boolean {
  const a = state.settings.autoPick;
  return !!a && !!state.currentSessionId && (a.until === undefined || a.until > now);
}

/**
 * How many games auto-pick should make right now: enough to fill every free
 * pegboard court, plus one ready in Next up when pre-picking is on.
 */
export function autoPickWanted(state: AppState, now: number): number {
  if (!autoPickActive(state, now)) return 0;
  const busy = new Set(state.games.filter((g) => g.status === 'playing').map((g) => g.courtId));
  const tournament = tournamentCourtIds(state);
  const free = state.courts.filter((c) => c.enabled && !c.reservation && !tournament.has(c.id) && !busy.has(c.id)).length;
  const waiting = state.games.filter((g) => g.status === 'waiting').length;
  const ready = state.settings.prePick.enabled ? 1 : 0;
  return Math.max(0, free + ready - waiting);
}
