import { describe, expect, it } from 'vitest';
import { BADMINTON_RULES, checkScore, winningScoreFor } from './scoring';

const ok = (a: number, b: number) => checkScore(a, b, BADMINTON_RULES).ok;

describe('checkScore (badminton rules)', () => {
  it('accepts normal wins', () => {
    expect(ok(21, 19)).toBe(true);
    expect(ok(21, 0)).toBe(true);
    expect(ok(12, 21)).toBe(true);
  });
  it('accepts deuce games won by two', () => {
    expect(ok(22, 20)).toBe(true);
    expect(ok(29, 27)).toBe(true);
  });
  it('accepts 30–29 at the cap', () => {
    expect(ok(30, 29)).toBe(true);
    expect(ok(29, 30)).toBe(true);
  });
  it('rejects impossible scores', () => {
    expect(ok(21, 20)).toBe(false);
    expect(ok(20, 18)).toBe(false);
    expect(ok(23, 20)).toBe(false);
    expect(ok(31, 29)).toBe(false);
    expect(ok(21, 21)).toBe(false);
    expect(ok(-1, 21)).toBe(false);
  });
  it('works out the winner', () => {
    expect(checkScore(15, 21, BADMINTON_RULES)).toEqual({ ok: true, winner: 'B' });
  });
  it('accepts anything but a draw when rules are not strict', () => {
    const loose = { ...BADMINTON_RULES, strict: false };
    expect(checkScore(7, 5, loose).ok).toBe(true);
    expect(checkScore(5, 5, loose).ok).toBe(false);
  });
  it('supports no cap', () => {
    const noCap = { ...BADMINTON_RULES, cap: 0 };
    expect(checkScore(35, 33, noCap).ok).toBe(true);
  });
});

describe('winningScoreFor', () => {
  it('fills in the winners’ score from the losers’', () => {
    expect(winningScoreFor(0, BADMINTON_RULES)).toBe(21);
    expect(winningScoreFor(19, BADMINTON_RULES)).toBe(21);
    expect(winningScoreFor(20, BADMINTON_RULES)).toBe(22);
    expect(winningScoreFor(27, BADMINTON_RULES)).toBe(29);
    expect(winningScoreFor(29, BADMINTON_RULES)).toBe(30);
  });
});
