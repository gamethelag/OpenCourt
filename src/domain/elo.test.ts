import { describe, expect, it } from 'vitest';
import { initialState } from './defaults';
import { computeRatings, expectedScore, playerStrength, ratingToSkill } from './elo';
import { balancedGames } from './matchmaking';
import { reduce, type Action } from './reducer';
import type { AppState } from './types';

let t = 0;
function setup(n: number, skills: (number | undefined)[] = []): AppState {
  let s = reduce(initialState(), { type: 'START_SESSION', id: 'n', at: 0 });
  s = reduce(s, { type: 'UPDATE_SETTINGS', patch: { allowSingles: true } });
  for (let i = 1; i <= n; i++) {
    s = reduce(s, { type: 'ADD_MEMBER', id: `p${i}`, name: `P${i}`, skill: skills[i - 1], at: 0 });
    s = reduce(s, { type: 'CHECK_IN', memberId: `p${i}`, at: i });
  }
  return s;
}
function play(s: AppState, id: string, a: string[], b: string[], winner: 'A' | 'B'): AppState {
  const actions: Action[] = [
    { type: 'CREATE_GAME', id, mode: a.length === 2 ? 'doubles' : 'singles', teamA: a, teamB: b, override: true, at: ++t },
    { type: 'RECORD_RESULT', gameId: id, winner, at: ++t },
  ];
  return actions.reduce(reduce, s);
}

describe('Elo', () => {
  it('expected score is 50% between equals and favours the stronger side', () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
    expect(expectedScore(1200, 1000)).toBeGreaterThan(0.7);
  });

  it('starts from the skill level', () => {
    const s = setup(2, [5, 1]);
    expect(playerStrength(s)('p1')).toBe(5);
    expect(playerStrength(s)('p2')).toBe(1);
  });

  it('moves ratings by 16 for a win between equals, and partners move together', () => {
    let s = setup(4);
    s = play(s, 'g', ['p1', 'p2'], ['p3', 'p4'], 'A');
    const r = computeRatings(s);
    expect(r.get('p1')).toEqual({ rating: 1016, games: 1 });
    expect(r.get('p2')!.rating).toBe(1016);
    expect(r.get('p3')!.rating).toBe(984);
  });

  it('an upset moves ratings more than an expected win', () => {
    let s = setup(2, [5, 1]);
    s = play(s, 'g', ['p2'], ['p1'], 'A'); // the weaker player wins
    expect(computeRatings(s).get('p2')!.rating - 800).toBeGreaterThan(28);
  });

  it('ignores games whose pairs were never logged', () => {
    let s = setup(4);
    s = reduce(s, { type: 'UPDATE_SETTINGS', patch: { features: { results: false, points: false, ratings: true, stats: true } } });
    s = reduce(s, { type: 'CREATE_GAME', id: 'g', mode: 'doubles', teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], teamsPending: true, at: 1 });
    s = reduce(s, { type: 'RECORD_RESULT', gameId: 'g', at: 2 });
    expect(computeRatings(s).size).toBe(0);
  });

  it('turns a rating into a suggested skill level', () => {
    expect(ratingToSkill(1000)).toBe(3);
    expect(ratingToSkill(1160)).toBe(5);
    expect(ratingToSkill(600)).toBe(1);
  });

  it('balanced games use ratings once they are earned', () => {
    // Nobody has skill set, but p2 and p3 have won a lot against p4 and p5.
    let s = setup(9);
    for (let i = 0; i < 6; i++) {
      s = play(s, `w${i}`, ['p2', 'p3'], ['p4', 'p5'], 'A');
    }
    // Everyone is back in the queue; balanced mode should not pair p2 with p3.
    const games = balancedGames(s, 'doubles');
    for (const g of games.slice(0, 3)) {
      const together = [g.teamA, g.teamB].some((team) => team.includes('p2') && team.includes('p3'));
      expect(together).toBe(false);
    }
  });
});
