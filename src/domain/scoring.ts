import type { ScoringRules, Side } from './types';

export const BADMINTON_RULES: ScoringRules = { pointsToWin: 21, winBy: 2, cap: 30, strict: true };

/**
 * The winners' score implied by the losers' score: normally points-to-win,
 * or two clear in a deuce game, up to the cap (e.g. 20 → 22, 29 → 30).
 */
export function winningScoreFor(loserScore: number, rules: ScoringRules): number {
  const { pointsToWin, winBy, cap } = rules;
  const target = Math.max(pointsToWin, loserScore + winBy);
  return cap > 0 ? Math.min(target, cap) : target;
}

export type ScoreCheck = { ok: true; winner: Side } | { ok: false; error: string };

/** Checks a final score against the rules and works out the winner. */
export function checkScore(scoreA: number, scoreB: number, rules: ScoringRules): ScoreCheck {
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
    return { ok: false, error: 'Scores must be whole numbers, 0 or more.' };
  }
  if (scoreA === scoreB) return { ok: false, error: 'A game cannot end in a draw.' };

  const winner: Side = scoreA > scoreB ? 'A' : 'B';
  if (!rules.strict) return { ok: true, winner };

  const w = Math.max(scoreA, scoreB);
  const l = Math.min(scoreA, scoreB);
  const { pointsToWin, winBy, cap } = rules;
  const hasCap = cap > 0;

  if (w < pointsToWin) return { ok: false, error: `The winner needs at least ${pointsToWin} points.` };
  if (hasCap && w > cap) return { ok: false, error: `Scores cannot go above ${cap}.` };

  if (w === pointsToWin) {
    if (w - l >= winBy) return { ok: true, winner };
    return { ok: false, error: `At ${pointsToWin} the winner must lead by ${winBy}.` };
  }
  // Extended game (deuce): it ends as soon as someone leads by winBy, or reaches the cap.
  if (w - l === winBy) return { ok: true, winner };
  if (hasCap && w === cap && w - l >= 1 && w - l < winBy) return { ok: true, winner };
  return { ok: false, error: `${w}–${l} is not a possible final score under these rules.` };
}
