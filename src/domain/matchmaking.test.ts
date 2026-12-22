import { describe, expect, it } from 'vitest';
import { initialState } from './defaults';
import { balancedGames, combinations, randomGame } from './matchmaking';
import { reduce, type Action } from './reducer';
import type { AppState } from './types';

function night(skills: (number | undefined)[], genders: ('male' | 'female')[] = []): AppState {
  let s = reduce(initialState(), { type: 'START_SESSION', id: 'n', at: 0 });
  skills.forEach((skill, i) => {
    const id = `p${i + 1}`;
    s = [
      { type: 'ADD_MEMBER', id, name: id, skill, gender: genders[i], at: 0 },
      { type: 'CHECK_IN', memberId: id, at: i },
    ].reduce((x, a) => reduce(x, a as Action), s);
  });
  return s;
}

describe('combinations', () => {
  it('counts correctly', () => {
    expect(combinations([1, 2, 3, 4, 5, 6, 7, 8], 3)).toHaveLength(56);
    expect(combinations([1, 2], 3)).toEqual([]);
  });
});

describe('random mode', () => {
  it('always includes the front of the queue and stays inside the window', () => {
    const s = night(Array(20).fill(undefined));
    for (let i = 0; i < 50; i++) {
      const r = randomGame(s, 'doubles');
      if (!r.ok) throw new Error(r.reason);
      const players = [...r.game.teamA, ...r.game.teamB];
      expect(players).toContain('p1');
      expect(new Set(players).size).toBe(4);
      for (const p of players) expect(Number(p.slice(1))).toBeLessThanOrEqual(9);
    }
  });
  it('returns nothing when there are not enough players', () => {
    expect(randomGame(night([1, 2, 3]), 'doubles').ok).toBe(false);
    expect(randomGame(night([1, 2, 3]), 'singles').ok).toBe(true);
  });
});

describe('balanced mode', () => {
  it('picks players near the picker’s level and makes even teams', () => {
    // p1 is a 5; the window holds a mix. Best is p1 with 5,5,5 or an even 5+1 v 5+1 type split.
    const s = night([5, 1, 5, 2, 5, 1, 5, 3, 2]);
    const [best] = balancedGames(s, 'doubles');
    const players = [...best.teamA, ...best.teamB].sort();
    expect(players).toEqual(['p1', 'p3', 'p5', 'p7']);
  });
  it('prefers people who have waited longest when skills are unknown', () => {
    const s = night(Array(12).fill(undefined));
    const [best] = balancedGames(s, 'doubles');
    expect([...best.teamA, ...best.teamB].sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
  });
});

describe('gender balance', () => {
  const female = (s: AppState, id: string) => s.members.find((m) => m.id === id)?.gender === 'female';

  it('random games with two male and two female players are always mixed pairs', () => {
    // Only four players, so every draw has the same four: p1 F, p2 M, p3 F, p4 M.
    const s = night([undefined, undefined, undefined, undefined], ['female', 'male', 'female', 'male']);
    for (let i = 0; i < 60; i++) {
      const r = randomGame(s, 'doubles');
      if (!r.ok) throw new Error(r.reason);
      const g = r.game;
      expect(g.teamA.filter((p) => female(s, p))).toHaveLength(1);
      expect(g.teamB.filter((p) => female(s, p))).toHaveLength(1);
    }
  });

  it('random games are all male, all female or two of each, never one and three', () => {
    // p1 F at the front; window has F, M, M, M, F, M, M, M.
    const s = night(Array(9).fill(undefined), ['female', 'female', 'male', 'male', 'male', 'female', 'male', 'male', 'male']);
    for (let i = 0; i < 80; i++) {
      const r = randomGame(s, 'doubles');
      if (!r.ok) throw new Error(r.reason);
      const players = [...r.game.teamA, ...r.game.teamB];
      expect(players.filter((p) => female(s, p))).toHaveLength(2);
      expect(r.game.teamA.filter((p) => female(s, p))).toHaveLength(1);
    }
  });

  it('says so when no balanced game is possible', () => {
    // The only female player is at the front.
    const s = night(Array(6).fill(undefined), ['female', 'male', 'male', 'male', 'male', 'male']);
    const r = randomGame(s, 'doubles');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/Choose players myself/);
  });

  it('looks further back in the queue when the next 8 have no balanced game', () => {
    // p1 F; the next 8 are all male; p10 is female.
    const genders = ['female', ...Array(8).fill('male'), 'female', 'female'] as ('male' | 'female')[];
    const s = night(Array(11).fill(undefined), genders);
    const r = randomGame(s, 'doubles');
    expect(r.ok).toBe(true);
  });

  it('is plain random when gender balance is switched off', () => {
    let s = night(Array(6).fill(undefined), ['female', 'male', 'male', 'male', 'male', 'male']);
    s = reduce(s, { type: 'UPDATE_SETTINGS', patch: { genderBalance: false } });
    expect(randomGame(s, 'doubles').ok).toBe(true);
  });

  it('balanced games prefer mixed pairs over a closer skill match', () => {
    // Skills F5, F3, M4, M4: FF v MM is 8 v 8 (perfectly even); both mixed pairings are 9 v 7.
    // Mixed still wins.
    const s = night([5, 3, 4, 4], ['female', 'female', 'male', 'male']);
    const [best] = balancedGames(s, 'doubles');
    expect(best.teamA.filter((p) => female(s, p))).toHaveLength(1);
  });
});

describe('repeat check', () => {
  // p1–p4 played together a few minutes ago and are back in the queue at the front.
  const afterOneGame = () => {
    let s = night(Array(8).fill(undefined));
    const t0 = Date.now() - 10 * 60000;
    s = reduce(s, { type: 'CREATE_GAME', id: 'g1', mode: 'doubles', teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], at: t0 });
    s = reduce(s, { type: 'RECORD_RESULT', gameId: 'g1', winner: 'A', at: t0 + 5 * 60000 });
    return s;
  };

  it('spots a group that has played together tonight', async () => {
    const { recentOverlap, recentlyWith } = await import('./queue');
    const s = afterOneGame();
    expect(recentOverlap(s, ['p1', 'p2', 'p3', 'p4'])?.shared).toHaveLength(4);
    expect(recentOverlap(s, ['p1', 'p2', 'p5', 'p6'])?.shared).toEqual(['p1', 'p2']);
    expect(recentOverlap(s, ['p1', 'p5', 'p6', 'p7'])).toBeUndefined();
    expect(recentlyWith(s, 'p5', 'p1')).toBeUndefined();
    expect(recentlyWith(s, 'p3', 'p1')?.count).toBe(1);
  });

  it('counts the whole club night, but not earlier nights', async () => {
    const { recentOverlap } = await import('./queue');
    let s = afterOneGame();
    // Hours later in the same night it still counts.
    expect(recentOverlap(s, ['p1', 'p2', 'p3', 'p4'])).toBeDefined();
    s = reduce(s, { type: 'END_SESSION', at: Date.now() });
    s = reduce(s, { type: 'START_SESSION', id: 'next', at: Date.now() + 1 });
    expect(recentOverlap(s, ['p1', 'p2', 'p3', 'p4'])).toBeUndefined();
  });

  it('balanced suggestions avoid a repeat of the same four', () => {
    const s = afterOneGame();
    // Queue now: p5..p8, then p2, p1, p3, p4. Shuffle so p1 is first again for the test.
    const s2 = { ...s, presence: { ...s.presence, queue: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] } };
    const [best] = balancedGames(s2, 'doubles');
    const players = [...best.teamA, ...best.teamB].sort();
    expect(players).not.toEqual(['p1', 'p2', 'p3', 'p4']);
  });

  it('random games draw from groups that have not just played together', () => {
    const s = afterOneGame();
    const s2 = { ...s, presence: { ...s.presence, queue: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] } };
    for (let i = 0; i < 30; i++) {
      const r = randomGame(s2, 'doubles');
      if (!r.ok) throw new Error(r.reason);
      const fromLast = [...r.game.teamA, ...r.game.teamB].filter((p) => ['p1', 'p2', 'p3', 'p4'].includes(p));
      // p1 is always in (first in the queue); none of the others from that game are drawn.
      expect(fromLast).toEqual(['p1']);
    }
  });
});

describe('repeat partners', () => {
  it('counts partners on the same side, not opponents', async () => {
    const { partneredCount, repeatPartners } = await import('./queue');
    let s = night(Array(4).fill(undefined));
    s = reduce(s, { type: 'CREATE_GAME', id: 'g1', mode: 'doubles', teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], at: 1 });
    s = reduce(s, { type: 'RECORD_RESULT', gameId: 'g1', winner: 'A', at: 2 });
    expect(partneredCount(s, 'p1', 'p2')).toBe(1);
    expect(partneredCount(s, 'p1', 'p3')).toBe(0);
    expect(repeatPartners(s, { teamA: ['p3', 'p4'], teamB: ['p1', 'p2'] })).toHaveLength(2);
    expect(repeatPartners(s, { teamA: ['p1', 'p3'], teamB: ['p2', 'p4'] })).toEqual([]);
  });
});
