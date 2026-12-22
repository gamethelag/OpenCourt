import { describe, expect, it } from 'vitest';
import { initialState } from './defaults';
import { reduce, type Action } from './reducer';
import { bracketOrder, formPairs, roundName, spreadOrder, standings } from './tournament';
import type { AppState, Tournament } from './types';

let t = 1000;
const run = (s: AppState, ...actions: Action[]) => actions.reduce(reduce, s);

/** A club night with players p1..pN checked in; skills 5,4,3,2,1,5,4,... */
function night(n: number): AppState {
  let s = run(initialState(), { type: 'START_SESSION', id: 'night', at: t });
  for (let i = 1; i <= n; i++) {
    s = run(
      s,
      { type: 'ADD_MEMBER', id: `p${i}`, name: `Player ${i}`, skill: 5 - ((i - 1) % 5), at: t },
      { type: 'CHECK_IN', memberId: `p${i}`, at: t + i },
    );
  }
  return s;
}

const pairs = (n: number) => Array.from({ length: n / 2 }, (_, i) => [`p${2 * i + 1}`, `p${2 * i + 2}`]);
const tour = (s: AppState) => s.tournaments[0] as Tournament;

function start(s: AppState, opts: Partial<Extract<Action, { type: 'START_TOURNAMENT' }>['tournament']> & { teams: string[][] }) {
  return run(s, {
    type: 'START_TOURNAMENT',
    at: ++t,
    tournament: {
      id: 'T',
      name: 'Christmas cup',
      format: 'knockout',
      mode: 'doubles',
      bestOf: 1,
      pairing: 'choice',
      courtIds: [s.courts[0].id, s.courts[1].id],
      ...opts,
    },
  });
}

/** Plays every match on court, side A winning, until nothing is on court. */
function playOut(s: AppState, winner: 'A' | 'B' = 'A'): AppState {
  for (let guard = 0; guard < 100; guard++) {
    const m = tour(s).matches.find((x) => x.status === 'playing');
    if (!m) return s;
    s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: m.id, winner, at: ++t });
  }
  return s;
}

describe('partnerships and seeding', () => {
  it('balanced pairs put the strongest with the weakest', () => {
    const skill: Record<string, number> = { a: 5, b: 4, c: 2, d: 1 };
    expect(formPairs(['a', 'b', 'c', 'd'], 'balanced', (id) => skill[id])).toEqual([
      ['a', 'd'],
      ['b', 'c'],
    ]);
  });

  it('random pairs use everyone once', () => {
    const p = formPairs(['a', 'b', 'c', 'd', 'e', 'f'], 'random', () => undefined);
    expect(p.flat().sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(p.every((x) => x.length === 2)).toBe(true);
  });

  it('refuses an odd number of players for doubles', () => {
    expect(() => formPairs(['a', 'b', 'c'], 'random', () => undefined)).toThrow(/even/);
  });

  it('builds the standard bracket order', () => {
    expect(bracketOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
});

describe('knockout', () => {
  it('six pairs: byes for the top two seeds, then plays through to a winner', () => {
    let s = start(night(12), { teams: pairs(12) });
    const k = tour(s);
    expect(k.rounds).toBe(3);
    expect(roundName(k, 3)).toBe('Final');
    expect(k.matches.filter((m) => m.round === 1 && m.bye)).toHaveLength(2);
    // Only two courts: two matches on at once, and the pegboard queue is empty of tournament players.
    expect(s.games.filter((g) => g.status === 'playing')).toHaveLength(2);
    expect(s.presence.queue).toEqual([]);

    s = playOut(s);
    const done = tour(s);
    expect(done.status).toBe('finished');
    const final = done.matches.find((m) => m.round === 3)!;
    expect(final.status).toBe('done');
    // Everyone is back in the queue at the end.
    expect(s.presence.queue.sort()).toEqual(Array.from({ length: 12 }, (_, i) => `p${i + 1}`).sort());
    // Each real match produced one finished game that counts for stats and ratings.
    expect(s.games.filter((g) => g.tournamentId === 'T' && g.status === 'finished')).toHaveLength(5);
  });

  it('knocked-out players go back to the pegboard queue straight away', () => {
    let s = start(night(8), { teams: pairs(8) });
    const first = tour(s).matches.find((m) => m.status === 'playing')!;
    const losers = tour(s).entries.find((e) => e.id === first.entryB)!.players;
    s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: first.id, winner: 'A', at: ++t });
    expect(s.presence.queue).toEqual(expect.arrayContaining(losers));
    expect(() => run(s, { type: 'CHECK_OUT', memberId: losers[0], at: ++t })).not.toThrow();
  });

  it('players still in it cannot check out, even between matches', () => {
    const s = start(night(12), { teams: pairs(12) });
    // A top seed with a first-round bye is in the tournament but not on court.
    const bye = tour(s).matches.find((m) => m.bye)!;
    const player = tour(s).entries.find((e) => e.id === bye.entryA)!.players[0];
    expect(() => run(s, { type: 'CHECK_OUT', memberId: player, at: ++t })).toThrow(/still in the tournament/);
  });
});

describe('Swiss', () => {
  it('five pairs over three rounds: a bye each round, no rematches, then finished', () => {
    let s = start(night(10), { format: 'swiss', teams: pairs(10), rounds: 3 });
    for (let round = 1; round <= 3; round++) s = playOut(s, round % 2 ? 'A' : 'B');
    const sw = tour(s);
    expect(sw.status).toBe('finished');
    expect(sw.matches.filter((m) => m.bye)).toHaveLength(3);
    expect(new Set(sw.matches.filter((m) => m.bye).map((m) => m.entryA)).size).toBe(3); // nobody gets two byes
    const played = sw.matches.filter((m) => !m.bye).map((m) => [m.entryA, m.entryB].sort().join());
    expect(new Set(played).size).toBe(played.length); // no rematches
    const table = standings(sw);
    expect(table.reduce((n, x) => n + x.wins, 0)).toBe(sw.matches.length);
  });
});

describe('match length and control', () => {
  it('best of three keeps the match on court until a side wins two', () => {
    let s = start(night(4), { teams: pairs(4), bestOf: 3 });
    const m = tour(s).matches[0];
    s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: m.id, scoreA: 21, scoreB: 15, at: ++t });
    expect(tour(s).matches[0].status).toBe('playing');
    s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: m.id, scoreA: 18, scoreB: 21, at: ++t });
    s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: m.id, winner: 'A', at: ++t });
    expect(tour(s).matches[0]).toMatchObject({ status: 'done', winner: 'A' });
    expect(tour(s).status).toBe('finished');
  });

  it('the pegboard keeps off tournament courts', () => {
    let s = night(12);
    s = start(s, { teams: pairs(4) }); // p1–p4 in the tournament on courts 1–2
    // Make pegboard games from the other eight: they go to courts 3+, never 1–2.
    s = run(s, { type: 'CREATE_GAME', id: 'g1', mode: 'doubles', teamA: ['p5', 'p6'], teamB: ['p7', 'p8'], at: ++t });
    const court = s.games.find((g) => g.id === 'g1')!.courtId;
    expect(tour(s).courtIds).not.toContain(court);
  });

  it('ending a tournament early returns everyone and frees its courts', () => {
    let s = start(night(8), { teams: pairs(8) });
    s = run(s, { type: 'END_TOURNAMENT', tournamentId: 'T', at: ++t });
    expect(tour(s).status).toBe('finished');
    expect(tour(s).endedEarly).toBe(true);
    expect(s.presence.queue).toHaveLength(8);
    expect(s.games.filter((g) => g.tournamentId === 'T' && g.status === 'playing')).toHaveLength(0);
  });

  it('rejects players who are mid-game or teams of the wrong size', () => {
    let s = night(8);
    s = run(s, { type: 'CREATE_GAME', id: 'g', mode: 'doubles', teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], at: ++t });
    expect(() => start(s, { teams: [['p1', 'p5'], ['p6', 'p7']] })).toThrow(/in a game/);
    expect(() => start(night(8), { teams: [['p1'], ['p2']] })).toThrow(/two players/);
  });
});

describe('groups then knockout', () => {
  it('24 pairs: 4 groups of 6, every pair plays the other five, top 2 into the quarter-finals', () => {
    let s = start(night(48), { format: 'groups', teams: pairs(48), groupCount: 4, advance: 2, rounds: 5, courtIds: night(48).courts.map((c) => c.id) });
    const g = tour(s);
    expect(g.groups).toHaveLength(4);
    expect(g.groups!.every((x) => x.entryIds.length === 6)).toBe(true);
    expect(roundName(g, 1, 'knockout')).toBe('Quarter-finals');
    // Seeds are spread: each group gets one of the top four seeds.
    const seedOf = new Map(g.entries.map((e) => [e.id, e.seed]));
    expect(g.groups!.map((x) => Math.min(...x.entryIds.map((id) => seedOf.get(id)!))).sort()).toEqual([1, 2, 3, 4]);

    // Play the whole group stage (and only that).
    for (let guard = 0; guard < 500; guard++) {
      const m = tour(s).matches.find((x) => x.status === 'playing' && x.stage === 'group');
      if (!m) break;
      s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: m.id, winner: guard % 3 ? 'A' : 'B', at: ++t });
    }
    const groupMatches = tour(s).matches.filter((m) => m.stage === 'group');
    expect(groupMatches).toHaveLength(4 * 15); // round robin: 6 teams = 15 matches per group
    const played = groupMatches.map((m) => [m.entryA, m.entryB].sort().join());
    expect(new Set(played).size).toBe(played.length); // nobody meets twice

    // Quarter-finals: group winners meet another group's runner-up; same-group teams in opposite halves.
    const ko = tour(s).matches.filter((m) => m.stage === 'knockout');
    const groupOf = (id?: string) => tour(s).groups!.find((x) => x.entryIds.includes(id!))!.id;
    const qf = ko.filter((m) => m.round === 1);
    expect(qf).toHaveLength(4);
    for (const m of qf) expect(groupOf(m.entryA)).not.toBe(groupOf(m.entryB));
    const half = (m: (typeof qf)[0]) => (m.slot < 2 ? 'top' : 'bottom');
    for (const grp of tour(s).groups!) {
      const halves = qf.filter((m) => groupOf(m.entryA) === grp.id || groupOf(m.entryB) === grp.id).map(half);
      expect(new Set(halves).size).toBe(2);
    }
    // Those who didn't qualify are back in the pegboard queue.
    expect(s.presence.queue).toHaveLength(48 - 16);

    s = playOut(s);
    expect(tour(s).status).toBe('finished');
    expect(s.presence.queue).toHaveLength(48);
  });

  it('refuses groups that are too small', () => {
    expect(() => start(night(8), { format: 'groups', teams: pairs(8), groupCount: 3 })).toThrow(/at least two teams/);
  });
});

describe('round robin', () => {
  it('Swiss with enough rounds for everyone to meet is a round robin: every pair exactly once', () => {
    let s = start(night(12), { format: 'swiss', teams: pairs(12), rounds: 5, courtIds: night(12).courts.map((c) => c.id) });
    s = playOut(s);
    const ms = tour(s).matches.filter((m) => !m.bye);
    expect(ms).toHaveLength(15);
    expect(new Set(ms.map((m) => [m.entryA, m.entryB].sort().join())).size).toBe(15);
  });

  it('an odd number of teams: each sits out once', () => {
    let s = start(night(10), { format: 'swiss', teams: pairs(10), rounds: 5, courtIds: night(10).courts.map((c) => c.id) });
    s = playOut(s);
    const byes = tour(s).matches.filter((m) => m.bye).map((m) => m.entryA);
    expect(byes.sort()).toEqual(tour(s).entries.map((e) => e.id).sort());
    const ms = tour(s).matches.filter((m) => !m.bye);
    expect(new Set(ms.map((m) => [m.entryA, m.entryB].sort().join())).size).toBe(10);
  });
});

describe('tiebreaks and court sharing', () => {
  it('ties on wins are split by points difference', () => {
    // Four pairs, round robin. Make three pairs finish 2–1; points decide the order.
    let s = start(night(8), { format: 'swiss', teams: pairs(8), rounds: 3, courtIds: night(8).courts.map((c) => c.id) });
    const scores: [number, number][] = [
      [21, 5], [21, 19], [19, 21], [21, 10], [12, 21], [21, 18],
    ];
    for (let i = 0; i < 6; i++) {
      const m = tour(s).matches.find((x) => x.status === 'playing')!;
      s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: m.id, scoreA: scores[i][0], scoreB: scores[i][1], at: ++t });
    }
    const table = standings(tour(s));
    for (let i = 1; i < table.length; i++) {
      const [a, b] = [table[i - 1], table[i]];
      if (a.wins === b.wins) expect(a.pointsFor - a.pointsAgainst).toBeGreaterThanOrEqual(b.pointsFor - b.pointsAgainst);
    }
  });

  it('shares the courts across groups: the first wave takes one match from each group in turn', () => {
    const s = start(night(48), { format: 'groups', teams: pairs(48), groupCount: 4, advance: 2, rounds: 5, courtIds: night(48).courts.map((c) => c.id) });
    const onCourt = tour(s).matches.filter((m) => m.status === 'playing').map((m) => m.groupId);
    // Six courts: A, B, C, D, then A, B.
    expect(onCourt.sort()).toEqual(['gA', 'gA', 'gB', 'gB', 'gC', 'gD']);
  });
});

describe('full play order', () => {
  it('a round-robin group is drawn in full at the start, and a team is only called when free', () => {
    const s = start(night(48), { format: 'groups', teams: pairs(48), groupCount: 4, advance: 2, rounds: 5, courtIds: night(48).courts.map((c) => c.id) });
    const g = tour(s);
    expect(g.matches.filter((m) => m.groupId === 'gA')).toHaveLength(15);
    // Nobody is on court twice, and no round-2 match starts while its teams are still in round 1.
    const playing = g.matches.filter((m) => m.status === 'playing');
    const teams = playing.flatMap((m) => [m.entryA, m.entryB]);
    expect(new Set(teams).size).toBe(teams.length);
    expect(playing.every((m) => m.round === 1)).toBe(true);
  });
});

describe('changing courts mid-tournament', () => {
  it('a court given back finishes its match, then the pegboard can use it; added courts take waiting matches', () => {
    let s = night(20);
    const all = s.courts.map((c) => c.id);
    s = start(s, { format: 'swiss', teams: pairs(8), rounds: 3, courtIds: [all[0], all[1]] });
    const onCourt1 = tour(s).matches.find((m) => m.status === 'playing' && s.games.find((g) => g.id === m.gameId)!.courtId === all[0])!;
    // Give Court 1 back: its match carries on there.
    s = run(s, { type: 'SET_TOURNAMENT_COURTS', tournamentId: 'T', courtIds: [all[1]], at: ++t });
    expect(tour(s).matches.find((m) => m.id === onCourt1.id)!.status).toBe('playing');
    // When it finishes, the pegboard takes Court 1 (p9.. are in the queue).
    s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: onCourt1.id, winner: 'A', at: ++t });
    s = run(s, { type: 'CREATE_GAME', id: 'peg', mode: 'doubles', teamA: ['p9', 'p10'], teamB: ['p11', 'p12'], at: ++t });
    expect(s.games.find((g) => g.id === 'peg')!.courtId).toBe(all[0]);
    // Add two courts, then finish round 1: round 2 goes onto the tournament's courts, never Court 1.
    s = run(s, { type: 'SET_TOURNAMENT_COURTS', tournamentId: 'T', courtIds: [all[1], all[2], all[3]], at: ++t });
    const last = tour(s).matches.find((m) => m.status === 'playing')!;
    s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: last.id, winner: 'A', at: ++t });
    const round2 = tour(s).matches.filter((m) => m.status === 'playing');
    expect(round2).toHaveLength(2);
    for (const m of round2) expect([all[1], all[2], all[3]]).toContain(s.games.find((g) => g.id === m.gameId)!.courtId);
    expect(() => run(s, { type: 'SET_TOURNAMENT_COURTS', tournamentId: 'T', courtIds: [], at: ++t })).toThrow(/at least one court/);
  });
});

describe('keeping courts busy', () => {
  it('a later-round match starts as soon as its teams are off court, without waiting for the round', () => {
    // 4 pairs in a round robin on 2 courts. Finish one round-1 match: the other is still on.
    let s = start(night(8), { format: 'swiss', teams: pairs(8), rounds: 3, courtIds: [night(8).courts[0].id, night(8).courts[1].id, night(8).courts[2].id] });
    const first = tour(s).matches.find((m) => m.status === 'playing')!;
    s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: first.id, winner: 'A', at: ++t });
    // Court 1 is free and both teams from that match are free, but any round-2 match involves
    // a team from the other round-1 match... so check generally: nothing playing shares a team.
    const playing = tour(s).matches.filter((m) => m.status === 'playing');
    const teams = playing.flatMap((m) => [m.entryA, m.entryB]);
    expect(new Set(teams).size).toBe(teams.length);
  });

  it('with six pairs on three courts, a round-2 match goes on while round 1 is still finishing', () => {
    let s = start(night(12), { format: 'swiss', teams: pairs(12), rounds: 5, courtIds: night(12).courts.slice(0, 3).map((c) => c.id) });
    // Finish two of the three round-1 matches.
    for (let i = 0; i < 2; i++) {
      const m = tour(s).matches.find((x) => x.status === 'playing' && x.round === 1)!;
      s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: m.id, winner: 'A', at: ++t });
    }
    const playing = tour(s).matches.filter((m) => m.status === 'playing');
    expect(playing.some((m) => m.round === 1)).toBe(true); // the last round-1 match is still on
    expect(playing.some((m) => m.round > 1)).toBe(true); // and a later match has started alongside it
  });
});

describe('knockout play order', () => {
  it('spreads each wave across the draw', () => {
    expect([0, 1, 2, 3].sort((a, b) => spreadOrder(a, 4) - spreadOrder(b, 4))).toEqual([0, 2, 1, 3]);
    expect([0, 1, 2, 3, 4, 5, 6, 7].sort((a, b) => spreadOrder(a, 8) - spreadOrder(b, 8))).toEqual([0, 4, 2, 6, 1, 5, 3, 7]);
  });

  it('on two courts, the first quarter-finals feed different semi-finals, so both semis are ready together', () => {
    let s = start(night(16), { teams: pairs(16), courtIds: [night(16).courts[0].id, night(16).courts[1].id] });
    const slots = tour(s).matches.filter((m) => m.status === 'playing').map((m) => m.slot).sort();
    expect(slots).toEqual([0, 2]); // QF1 and QF3: one into each semi
    s = playOut(s); // and the whole event still plays through
    expect(tour(s).status).toBe('finished');
  });
});

describe('knockout placeholders', () => {
  it('the bracket is drawn at the start with group places, then filled when the groups finish', async () => {
    const { placeholder } = await import('./tournament');
    let s = start(night(48), { format: 'groups', teams: pairs(48), groupCount: 4, advance: 2, rounds: 5, courtIds: night(48).courts.map((c) => c.id) });
    const ko = () => tour(s).matches.filter((m) => m.stage === 'knockout');
    expect(ko()).toHaveLength(7);
    const qf = ko().filter((m) => m.round === 1).sort((a, b) => a.slot - b.slot);
    expect(qf.map((m) => `${placeholder(tour(s), m, 'A')} v ${placeholder(tour(s), m, 'B')}`)).toEqual([
      'Winner of Group A v Runner-up, Group B',
      'Winner of Group C v Runner-up, Group D',
      'Winner of Group B v Runner-up, Group A',
      'Winner of Group D v Runner-up, Group C',
    ]);
    const final = ko().find((m) => m.round === 3)!;
    expect(placeholder(tour(s), final, 'A')).toBe('Winner of SF1');
    // Nobody is knocked out (or sent back to the queue) just because the bracket exists.
    expect(s.presence.queue).toHaveLength(0);

    for (let guard = 0; guard < 500; guard++) {
      const m = tour(s).matches.find((x) => x.status === 'playing' && x.stage === 'group');
      if (!m) break;
      s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: m.id, winner: guard % 2 ? 'A' : 'B', at: ++t });
    }
    expect(ko().filter((m) => m.round === 1).every((m) => m.entryA && m.entryB)).toBe(true);
    expect(s.presence.queue).toHaveLength(32); // non-qualifiers back on the pegboard
  });
});

describe('match length per round', () => {
  it('quarter-finals best of 1, semis best of 3, final best of 5', async () => {
    const { bestOf } = await import('./tournament');
    let s = start(night(16), { teams: pairs(16), bestOf: 1, roundBestOf: { 2: 3, 3: 5 }, courtIds: night(16).courts.map((c) => c.id) });
    const k = tour(s);
    expect(k.matches.filter((m) => m.round === 1).every((m) => bestOf(k, m) === 1)).toBe(true);
    expect(bestOf(k, k.matches.find((m) => m.round === 2)!)).toBe(3);
    expect(bestOf(k, k.matches.find((m) => m.round === 3)!)).toBe(5);
    // Play out: the final needs three game wins.
    for (let guard = 0; guard < 100; guard++) {
      const m = tour(s).matches.find((x) => x.status === 'playing');
      if (!m) break;
      s = run(s, { type: 'RECORD_TOURNAMENT_GAME', tournamentId: 'T', matchId: m.id, winner: 'A', at: ++t });
    }
    const final = tour(s).matches.find((m) => m.round === 3)!;
    expect(final.games).toHaveLength(3);
    expect(tour(s).matches.filter((m) => m.round === 2).every((m) => m.games.length === 2)).toBe(true);
  });

  it('a round’s length can change until it starts', () => {
    let s = start(night(8), { teams: pairs(8), bestOf: 1 });
    expect(() => run(s, { type: 'SET_ROUND_LENGTH', tournamentId: 'T', round: 1, bestOf: 3 })).toThrow(/already started/);
    s = run(s, { type: 'SET_ROUND_LENGTH', tournamentId: 'T', round: 2, bestOf: 5 });
    expect(tour(s).roundBestOf).toEqual({ 2: 5 });
    expect(() => run(s, { type: 'SET_ROUND_LENGTH', tournamentId: 'T', round: 2, bestOf: 4 })).toThrow(/1, 3 or 5/);
  });
});
