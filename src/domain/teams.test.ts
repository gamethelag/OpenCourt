import { describe, expect, it } from 'vitest';
import { balancedSplit, isMixed, possibleSplits, skillStrength } from './teams';
import type { Member } from './types';

const m = (id: string, skill?: number): Member => ({ id, name: id, skill, guest: false, archived: false, createdAt: 0 });

describe('team splits', () => {
  it('gives three doubles pairings, picker always in team A', () => {
    const splits = possibleSplits(['p', 'a', 'b', 'c'], skillStrength([]));
    expect(splits).toHaveLength(3);
    for (const s of splits) expect(s.teamA[0]).toBe('p');
  });
  it('balances strong and weak players', () => {
    const members = [m('p', 5), m('a', 5), m('b', 1), m('c', 1)];
    const s = balancedSplit(['p', 'a', 'b', 'c'], skillStrength(members));
    expect(s.teamA).not.toContain('a'); // the two 5s should not pair up
    expect(s.skillGap).toBe(0);
  });
  it('keeps the chosen partner when there is no skill data', () => {
    const s = balancedSplit(['p', 'a', 'b', 'c'], skillStrength([]));
    expect(s.teamA).toEqual(['p', 'a']);
  });
  it('handles singles', () => {
    expect(balancedSplit(['p', 'a'], skillStrength([]))).toMatchObject({ teamA: ['p'], teamB: ['a'] });
  });
});

describe('mixed doubles', () => {
  const g = { p: 'male', a: 'female', b: 'male', c: 'female' } as const;
  const genderOf = (id: string) => g[id as keyof typeof g];
  it('spots the pairings with a man and a woman on each side', () => {
    const mixed = possibleSplits(['p', 'a', 'b', 'c'], skillStrength([])).filter((s) => isMixed(s, genderOf));
    expect(mixed.map((s) => s.teamA)).toEqual([['p', 'a'], ['p', 'c']]);
  });
  it('is not mixed when a gender is unknown', () => {
    expect(isMixed({ teamA: ['p', 'x'], teamB: ['b', 'c'] }, genderOf)).toBe(false);
  });
});
