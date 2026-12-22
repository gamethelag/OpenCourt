import type { AppState, Id, Member } from './types';

// Elo ratings, worked out from the game history every time (never stored), so
// corrections to old results, or changes to skill levels, flow through.
//
// - New players start from their skill level: 1000 ± 100 per level away from 3.
// - Doubles: a team rates as the average of its players; both partners gain or
//   lose the same amount.
// - Only finished games with a recorded winner and known pairs count.

export const BASE_RATING = 1000;
export const K_FACTOR = 32;
/** Games needed before a rating is treated as settled. */
export const SETTLED_GAMES = 5;

export interface Rating {
  rating: number;
  games: number;
}

export function initialRating(member?: Member): number {
  return BASE_RATING + ((member?.skill ?? 3) - 3) * 100;
}

/** Chance that a team rated `a` beats a team rated `b`. */
export function expectedScore(a: number, b: number): number {
  return 1 / (1 + 10 ** ((b - a) / 400));
}

export function computeRatings(state: AppState): Map<Id, Rating> {
  const members = new Map(state.members.map((m) => [m.id, m]));
  const ratings = new Map<Id, Rating>();
  const get = (id: Id) => ratings.get(id) ?? ratings.set(id, { rating: initialRating(members.get(id)), games: 0 }).get(id)!;
  const average = (team: Id[]) => team.reduce((sum, p) => sum + get(p).rating, 0) / team.length;

  const games = state.games
    .filter((g) => g.status === 'finished' && g.winner && !g.teamsPending)
    .sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0));

  for (const g of games) {
    const expectedA = expectedScore(average(g.teamA), average(g.teamB));
    const change = K_FACTOR * ((g.winner === 'A' ? 1 : 0) - expectedA);
    for (const p of g.teamA) Object.assign(get(p), { rating: get(p).rating + change, games: get(p).games + 1 });
    for (const p of g.teamB) Object.assign(get(p), { rating: get(p).rating - change, games: get(p).games + 1 });
  }
  return ratings;
}

/** The skill level (1–5) a rating corresponds to. */
export function ratingToSkill(rating: number): number {
  return Math.min(5, Math.max(1, Math.round(3 + (rating - BASE_RATING) / 100)));
}

/** A player's current rating, rounded for display (their starting rating if they haven't played). */
export function ratingOf(ratings: Map<Id, Rating>, member: Member): number {
  return Math.round(ratings.get(member.id)?.rating ?? initialRating(member));
}

export type StrengthFn = (id: Id) => number | undefined;

/**
 * How strong each player is, on the skill scale (3 = average), for balancing games.
 * With ratings switched on this comes from Elo; otherwise from the skill levels set by hand.
 */
export function playerStrength(state: AppState): StrengthFn {
  const members = new Map(state.members.map((m) => [m.id, m]));
  if (state.settings.features.ratings && state.settings.features.results) {
    const ratings = computeRatings(state);
    return (id) => {
      const m = members.get(id);
      if (!m) return undefined;
      return 3 + ((ratings.get(id)?.rating ?? initialRating(m)) - BASE_RATING) / 100;
    };
  }
  return (id) => members.get(id)?.skill;
}
