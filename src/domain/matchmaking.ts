import { playerStrength } from './elo';
import { currentPicker, laterCandidates, pickCandidates, playersNeeded, repeatScore } from './queue';
import { genderBalancedSplits, possibleSplits, type GenderFn } from './teams';
import type { AppState, Id, Mode } from './types';

export interface Suggestion {
  teamA: Id[];
  teamB: Id[];
}

function genderOfState(state: AppState): GenderFn {
  const members = new Map(state.members.map((m) => [m.id, m]));
  return (id) => members.get(id)?.gender;
}

/** All ways to choose k items from a list, keeping list order. */
export function combinations<T>(items: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [first, ...rest] = items;
  return [...combinations(rest, k - 1).map((c) => [first, ...c]), ...combinations(rest, k)];
}

/**
 * Whether a group of players makes a gender-balanced game: all male, all female,
 * or (doubles) two of each. Players with no gender set can't be judged, so a
 * group including one always counts as balanced.
 */
export function isGenderBalanced(players: Id[], genderOf: GenderFn): boolean {
  const genders = players.map(genderOf);
  if (genders.some((g) => g === undefined)) return true;
  const females = genders.filter((g) => g === 'female').length;
  return females === 0 || females === players.length || (players.length === 4 && females === 2);
}

export type RandomResult = { ok: true; game: Suggestion } | { ok: false; reason: string };

/**
 * Random mode: the front of the queue plus random players from the pick window,
 * in random pairs. With gender balance on, only all-male, all-female or mixed v
 * mixed games are made: if the window has none, players further back are tried
 * (unless the window is strict). `random` returns a number in [0, 1).
 */
export function randomGame(state: AppState, mode: Mode, random: () => number = Math.random): RandomResult {
  const picker = currentPicker(state);
  const need = playersNeeded(mode) - 1;
  const window = pickCandidates(state, picker);
  if (!picker || window.length + laterCandidates(state, picker).length < need) {
    return { ok: false, reason: 'Not enough players waiting.' };
  }
  const genderOf = genderOfState(state);
  const balance = state.settings.genderBalance;
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];

  const groups = (pool: Id[]) => {
    const all = combinations(pool, need);
    return balance ? all.filter((c) => isGenderBalanced([picker, ...c], genderOf)) : all;
  };
  let options = groups(window);
  if (!options.length && !state.settings.pickWindowStrict) options = groups([...window, ...laterCandidates(state, picker)]);
  if (!options.length) {
    const name = state.members.find((m) => m.id === picker)?.name ?? 'The first player';
    return { ok: false, reason: `No gender-balanced game is possible with ${name} right now. Tap “Choose players myself” to pick this game.` };
  }

  // Prefer groups that haven't played together tonight: draw from the freshest options.
  const scores = options.map((c) => repeatScore(state, [picker, ...c]));
  const freshest = Math.min(...scores);
  const players = [picker, ...pick(options.filter((_, i) => scores[i] === freshest))];
  const splits = possibleSplits(players, playerStrength(state));
  const s = pick(balance ? genderBalancedSplits(splits, genderOf) : splits);
  return { ok: true, game: { teamA: s.teamA, teamB: s.teamB } };
}

/**
 * Balanced (seeded) mode: every possible game from the front of the queue plus
 * the pick window, best first. "Best" means the most even teams, then players
 * of a similar level, then players who have waited longest.
 */
export function balancedGames(state: AppState, mode: Mode): Suggestion[] {
  const picker = currentPicker(state);
  const pool = pickCandidates(state, picker);
  const need = playersNeeded(mode) - 1;
  if (!picker) return [];
  const strengthOf = playerStrength(state);
  const genderOf = genderOfState(state);
  const known = [picker, ...pool].map(strengthOf).filter((s): s is number => s != null);
  const fallback = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 3;
  const skill = (id: Id) => strengthOf(id) ?? fallback;
  const position = new Map(pool.map((id, i) => [id, i]));

  return combinations(pool, need)
    .map((chosen) => {
      const players = [picker, ...chosen];
      // With gender balance on: sides alike in gender first, then the most even in strength.
      const all = possibleSplits(players, strengthOf);
      const options = state.settings.genderBalance ? genderBalancedSplits(all, genderOf) : all;
      const split = options.reduce((b, sp) => (sp.skillGap < b.skillGap - 1e-9 ? sp : b), options[0]);
      const levels = players.map(skill);
      const spread = Math.max(...levels) - Math.min(...levels);
      const waiting = chosen.reduce((sum, id) => sum + position.get(id)!, 0);
      // Gender-balanced groups come first; uneven ones are still offered, after them.
      const uneven = state.settings.genderBalance && !isGenderBalanced(players, genderOf) ? 1000 : 0;
      // Groups that have already played together tonight rank lower. Two shared players outweigh a small
      // difference in skill; three or all four push the group near the bottom.
      const repeat = repeatScore(state, players);
      const repeatPenalty = repeat >= 4 ? 120 : repeat === 3 ? 60 : repeat === 2 ? 20 : 0;
      return { split, score: uneven + repeatPenalty + split.skillGap * 10 + spread * 3 + waiting * 0.01 };
    })
    .sort((a, b) => a.score - b.score)
    .map(({ split }) => ({ teamA: split.teamA, teamB: split.teamB }));
}
