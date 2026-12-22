// Plays out a whole club night through the real game rules, for testing and demos.
// Everything goes through reduce(), so the result is exactly what the board would
// hold after a real evening. Seeded, so the same seed gives the same night.

import { computeRatings, expectedScore } from '../domain/elo';
import { initialState } from '../domain/defaults';
import { balancedGames, randomGame } from '../domain/matchmaking';
import { availableQueue, currentPicker, isCheckedIn, pickBlockedReason, pickCandidates } from '../domain/queue';
import { reduce, reservationOf, type Action } from '../domain/reducer';
import { winningScoreFor } from '../domain/scoring';
import { balancedSplit, isMixed, possibleSplits } from '../domain/teams';
import { playerStrength } from '../domain/elo';
import { DomainError, type AppState, type Gender, type Id, type PickMode } from '../domain/types';

const MALE = [
  'Oliver Bennett', 'Jack Turner', 'Harry Shaw', 'George Patel', 'Noah Clarke', 'Leo Murphy', 'Arthur Hughes',
  'Oscar Wright', 'Charlie Evans', 'Freddie Cole', 'Alfie Reid', 'Thomas Ward', 'James Price', 'William Knight',
  'Henry Lloyd', 'Samuel Kaur', 'Joseph Ahmed', 'Daniel Okafor', 'Ethan Brooks', 'Max Fletcher', 'Isaac Doyle',
  'Lucas Grant', 'Adam Hussain', 'Ryan Mitchell', 'Kieran Walsh', 'Rohan Mehta', 'Ben Carter', 'Tom Hartley',
  'Luke Bishop', 'Aaron Nguyen', 'Matt Simmons',
];
const FEMALE = [
  'Amelia Hart', 'Olivia Lane', 'Isla Morgan', 'Ava Singh', 'Mia Fraser', 'Grace Holt', 'Sophie Lin',
  'Chloe Ryan', 'Emily Dunn', 'Priya Desai', 'Hannah Moss', 'Zara Ali', 'Ruby Chen', 'Lucy Barnes',
];
/** The last few of each list arrive as guests: 6 male and 4 female, leaving 35 members. */
const GUESTS = new Set([...MALE.slice(-6), ...FEMALE.slice(-4)]);

/** Small seeded random number generator (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimulatedNight {
  state: AppState;
  /** What happened, minute by minute, for checking. */
  log: string[];
}

/** Simulates a club night on the given evening (defaults to today), 18:55 to 22:00. */
export function simulateNight(seed = 1, day: Date = new Date()): SimulatedNight {
  const random = rng(seed);
  const between = (lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1));
  const chance = (p: number) => random() < p;
  const pickOne = <T,>(xs: T[]) => xs[Math.floor(random() * xs.length)];
  const at = (h: number, m: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
  const MIN = 60000;
  const log: string[] = [];
  const clock = (t: number) => new Date(t).toTimeString().slice(0, 5);

  let s = initialState();
  const apply = (action: Action): boolean => {
    try {
      s = reduce(s, action);
      return true;
    } catch (e) {
      if (e instanceof DomainError) return false;
      throw e;
    }
  };

  // Club settings for the night: scores with points, ratings, colours, 3 × 2 courts.
  apply({ type: 'UPDATE_SETTINGS', patch: { features: { results: true, points: true, ratings: true, stats: false }, pickMode: 'pick' } });

  // The players: members are on the list already; guests sign up when they arrive.
  type Plan = { id: Id; name: string; gender: Gender; guest: boolean; skill?: number; arrive: number; leave?: number };
  const plans: Plan[] = [...MALE.map((n) => [n, 'male'] as const), ...FEMALE.map((n) => [n, 'female'] as const)].map(([name, gender], i) => {
    const guest = GUESTS.has(name);
    const early = chance(0.6);
    const arrive = guest ? at(19, between(5, 60)) : early ? at(18, 55) + between(0, 20) * MIN : at(19, between(15, 70));
    const r = random();
    const leave = r < 0.05 ? at(20, between(25, 45)) : r < 0.27 ? at(21, between(0, 50)) : undefined;
    const skill = guest && chance(0.5) ? undefined : between(1, 5);
    return { id: `m${i + 1}`, name, gender, guest, skill, arrive, leave };
  });
  for (const p of plans.filter((x) => !x.guest)) {
    apply({ type: 'ADD_MEMBER', id: p.id, name: p.name, gender: p.gender, skill: p.skill, at: at(18, 0) });
  }

  const durations = new Map<Id, number>();
  const breaks = new Map<Id, number>(); // player -> back at
  let gameNo = 0;
  let mode: PickMode = 'pick';
  const strength = () => playerStrength(s);
  const genderOf = (id: Id) => s.members.find((m) => m.id === id)?.gender;
  const name = (id: Id) => s.members.find((m) => m.id === id)?.name ?? id;

  /** The first player in the queue picks: three from the next 8, mixed pairs if possible. */
  const manualPick = (t: number) => {
    const picker = currentPicker(s)!;
    const pool = [...pickCandidates(s, picker)];
    const chosen: Id[] = [];
    while (chosen.length < 3 && pool.length) chosen.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    if (chosen.length < 3) return false;
    const players = [picker, ...chosen];
    const splits = possibleSplits(players, strength());
    const mixed = splits.filter((sp) => isMixed(sp, genderOf));
    const split = mixed.length ? mixed[0] : balancedSplit(players, strength());
    const pending = chance(0.1);
    return makeGame(split.teamA, split.teamB, t, pending);
  };

  const makeGame = (teamA: Id[], teamB: Id[], t: number, teamsPending = false) => {
    const id = `g${++gameNo}`;
    if (!apply({ type: 'CREATE_GAME', id, mode: 'doubles', teamA, teamB, teamsPending, at: t })) return false;
    durations.set(id, between(12, 20) * MIN);
    log.push(`${clock(t)} game ${gameNo} (${mode}): ${teamA.map(name).join(' & ')} v ${teamB.map(name).join(' & ')}`);
    return true;
  };

  const finishGames = (t: number) => {
    for (const g of s.games.filter((x) => x.status === 'playing')) {
      if (g.startedAt! + durations.get(g.id)! > t) continue;
      // Pairs decided on court: they settle on the most even pairing.
      const split = g.teamsPending ? balancedSplit([...g.teamA, ...g.teamB], strength()) : g;
      const ratings = computeRatings(s);
      const team = (ids: Id[]) => ids.reduce((sum, p) => sum + (ratings.get(p)?.rating ?? 1000), 0) / ids.length;
      const aWins = random() < expectedScore(team(split.teamA), team(split.teamB));
      const loser = chance(0.12) ? between(20, 29) : between(6, 19);
      const winner = winningScoreFor(loser, s.settings.scoring);
      apply({
        type: 'RECORD_RESULT',
        gameId: g.id,
        teamA: aWins ? split.teamA : split.teamB,
        teamB: aWins ? split.teamB : split.teamA,
        winner: 'A',
        scoreA: winner,
        scoreB: loser,
        at: t,
      });
    }
  };

  const fillCourts = (t: number) => {
    for (let guard = 0; guard < 10; guard++) {
      if (pickBlockedReason(s) || availableQueue(s).length < 4) return;
      let made = false;
      if (mode === 'pick') made = manualPick(t);
      else if (mode === 'random') {
        const r = randomGame(s, 'doubles', random);
        // No balanced game possible: the player taps "Choose players myself".
        made = r.ok ? makeGame(r.game.teamA, r.game.teamB, t) : manualPick(t);
      } else {
        const [best] = balancedGames(s, 'doubles');
        made = best ? makeGame(best.teamA, best.teamB, t) : manualPick(t);
      }
      if (!made) return;
    }
  };

  const start = at(18, 55);
  const close = at(22, 0);
  apply({ type: 'START_SESSION', id: 'night', at: start });
  const practiceCourt = s.courts.at(-1)!.id;

  for (let t = start; t < close; t += MIN) {
    // Arrivals (guests sign up at the door).
    for (const p of plans.filter((x) => x.arrive === t)) {
      if (p.guest) apply({ type: 'ADD_MEMBER', id: p.id, name: p.name, gender: p.gender, skill: p.skill, guest: true, at: t });
      apply({ type: 'CHECK_IN', memberId: p.id, at: t });
    }

    finishGames(t);

    // Picking mode through the night.
    const next: PickMode = t < at(20, 0) ? 'pick' : t < at(21, 0) ? 'balanced' : 'random';
    if (next !== mode) {
      mode = next;
      apply({ type: 'UPDATE_SETTINGS', patch: { pickMode: mode } });
      log.push(`${clock(t)} picking mode: ${mode}`);
    }

    // Team practice on the last court, 20:00 to 21:00, for six strong members.
    if (t === at(20, 0)) {
      const squad = plans.filter((p) => !p.guest && (p.skill ?? 0) >= 4 && !p.leave).slice(0, 6).map((p) => p.id);
      apply({ type: 'RESERVE_COURT', courtId: practiceCourt, label: 'Team practice', players: squad, until: at(21, 0), at: t });
      log.push(`${clock(t)} team practice: ${squad.map(name).join(', ')}`);
    }
    apply({ type: 'RELEASE_COURT', at: t }); // ends practice when its time is up

    // Breaks.
    for (const [id, back] of breaks) {
      if (back <= t) {
        apply({ type: 'SET_RESTING', memberId: id, resting: false });
        breaks.delete(id);
      }
    }
    if (t % (10 * MIN) === 0 && chance(0.5)) {
      const candidates = s.presence.queue.filter((id) => !breaks.has(id));
      if (candidates.length > 8) {
        const id = pickOne(candidates);
        apply({ type: 'SET_RESTING', memberId: id, resting: true });
        breaks.set(id, t + between(10, 25) * MIN);
        log.push(`${clock(t)} ${name(id)} takes a break`);
      }
    }

    // Leaving (once their game or practice is over).
    for (const p of plans) {
      if (p.leave && p.leave <= t && isCheckedIn(s, p.id) && !reservationOf(s, p.id)) {
        if (apply({ type: 'CHECK_OUT', memberId: p.id, at: t })) {
          breaks.delete(p.id);
          log.push(`${clock(t)} ${p.name} leaves`);
        }
      }
    }

    if (t < at(21, 40)) fillCourts(t);
  }

  apply({ type: 'END_SESSION', at: close });
  log.push(`${clock(close)} club closed`);
  return { state: s, log };
}
