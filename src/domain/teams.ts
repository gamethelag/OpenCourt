import type { StrengthFn } from './elo';
import type { Gender, Id, Member } from './types';

export interface TeamSplit {
  teamA: Id[];
  teamB: Id[];
  /** Absolute difference in total strength between the teams. */
  skillGap: number;
}

const DEFAULT_SKILL = 3;

/** Strength from the skill levels set by hand. */
export function skillStrength(members: Member[]): StrengthFn {
  const byId = new Map(members.map((m) => [m.id, m]));
  return (id) => byId.get(id)?.skill;
}

/**
 * Every way to split the players into two teams, keeping players[0] (the picker)
 * in team A. For doubles that gives three pairings; for singles just one.
 * Players with no known strength count as the average of the others.
 */
export function possibleSplits(players: Id[], strengthOf: StrengthFn): TeamSplit[] {
  const known = players.map(strengthOf).filter((s): s is number => s != null);
  const fallback = known.length ? known.reduce((a, b) => a + b, 0) / known.length : DEFAULT_SKILL;
  const total = (team: Id[]) => team.reduce((sum, p) => sum + (strengthOf(p) ?? fallback), 0);

  if (players.length === 2) {
    const teamA = [players[0]];
    const teamB = [players[1]];
    return [{ teamA, teamB, skillGap: Math.abs(total(teamA) - total(teamB)) }];
  }
  if (players.length !== 4) throw new Error('A game needs 2 or 4 players.');

  const [picker, ...others] = players;
  return others.map((partner) => {
    const teamA = [picker, partner];
    const teamB = others.filter((p) => p !== partner);
    return { teamA, teamB, skillGap: Math.abs(total(teamA) - total(teamB)) };
  });
}

/** The fairest split. Ties keep the picker with the partner they chose first. */
export function balancedSplit(players: Id[], strengthOf: StrengthFn): TeamSplit {
  const splits = possibleSplits(players, strengthOf);
  return splits.reduce((best, s) => (s.skillGap < best.skillGap - 1e-9 ? s : best), splits[0]);
}

/** True if each side has one male and one female player (mixed doubles). */
export function isMixed(split: { teamA: Id[]; teamB: Id[] }, genderOf: (id: Id) => Gender | undefined): boolean {
  const mixedTeam = (team: Id[]) => team.length === 2 && new Set(team.map(genderOf)).size === 2 && team.every((p) => genderOf(p));
  return mixedTeam(split.teamA) && mixedTeam(split.teamB);
}

export type GenderFn = (id: Id) => Gender | undefined;

/** How unevenly the sides are made up: the difference in female players between them (0 = same make-up). */
export function genderGap(split: { teamA: Id[]; teamB: Id[] }, genderOf: GenderFn): number {
  const females = (team: Id[]) => team.filter((p) => genderOf(p) === 'female').length;
  return Math.abs(females(split.teamA) - females(split.teamB));
}

/**
 * The splits whose sides are most alike in gender. With two male and two female
 * players that means mixed pairs, never female-female v male-male. With one and
 * three it can't be helped, so every split is kept.
 */
export function genderBalancedSplits<T extends { teamA: Id[]; teamB: Id[] }>(splits: T[], genderOf: GenderFn): T[] {
  const best = Math.min(...splits.map((s) => genderGap(s, genderOf)));
  return splits.filter((s) => genderGap(s, genderOf) === best);
}
