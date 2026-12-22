import { describe, expect, it } from 'vitest';
import { computeStats } from '../domain/stats';
import { simulateNight } from './simulateNight';

describe('simulated club night', () => {
  const day = new Date(2026, 11, 21);

  for (const seed of [1, 2, 3]) {
    it(`plays out a believable night (seed ${seed})`, () => {
      const { state: s } = simulateNight(seed, day);
      const members = s.members.filter((m) => !m.guest);
      const guests = s.members.filter((m) => m.guest);
      expect(members).toHaveLength(35);
      expect(guests).toHaveLength(10);
      expect(s.members.filter((m) => m.gender === 'male')).toHaveLength(31);

      // Everyone came, and every visit is closed with a leaving time.
      expect(new Set(s.attendance.map((v) => v.memberId)).size).toBe(45);
      expect(s.attendance.every((v) => v.outAt !== undefined && v.outAt >= v.inAt)).toBe(true);

      // Plenty of games, all recorded properly; the night is closed.
      const finished = s.games.filter((g) => g.status === 'finished');
      expect(finished.length).toBeGreaterThan(40);
      for (const g of finished) {
        expect(g.winner).toBe('A');
        expect(g.teamsPending).toBeUndefined();
        expect(new Set([...g.teamA, ...g.teamB]).size).toBe(4);
      }
      expect(s.currentSessionId).toBeUndefined();
      expect(s.courts.every((c) => !c.reservation)).toBe(true);

      // Nobody was ever in two games at once.
      for (const id of s.members.map((m) => m.id)) {
        const mine = s.games
          .filter((g) => g.startedAt && [...g.teamA, ...g.teamB].includes(id))
          .sort((a, b) => a.startedAt! - b.startedAt!);
        for (let i = 1; i < mine.length; i++) expect(mine[i].startedAt!).toBeGreaterThanOrEqual(mine[i - 1].endedAt!);
      }

      // Games are shared out fairly: nobody who stayed all night sits out for long.
      const played = [...computeStats(s).values()].map((x) => x.played);
      expect(Math.min(...played)).toBeGreaterThan(0);
    });
  }
});
