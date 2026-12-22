// Tournament rules: partnerships, seeding, knockout brackets, Swiss pairings,
// groups that feed a knockout, standings, and putting matches onto the
// tournament's courts. The functions that change state work on the reducer's
// draft, so they stay deterministic.

import type { StrengthFn } from './elo';
import type {
  AppState,
  Game,
  Id,
  PairingMethod,
  Side,
  Tournament,
  TournamentEntry,
  TournamentGroup,
  TournamentMatch,
  GroupPlace,
} from './types';

// ---------- Partnerships and seeding ----------

/**
 * Forms doubles partnerships. Random shuffles and pairs; balanced pairs the
 * strongest with the weakest, the second strongest with the second weakest, and
 * so on, so every pair is roughly equal. Needs an even number of players.
 */
export function formPairs(players: Id[], method: Exclude<PairingMethod, 'choice'>, strengthOf: StrengthFn, random: () => number = Math.random): Id[][] {
  if (players.length % 2) throw new Error('Doubles needs an even number of players.');
  if (method === 'random') {
    const shuffled = [...players];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return Array.from({ length: shuffled.length / 2 }, (_, i) => [shuffled[2 * i], shuffled[2 * i + 1]]);
  }
  const ranked = [...players].sort((a, b) => (strengthOf(b) ?? 3) - (strengthOf(a) ?? 3));
  return Array.from({ length: ranked.length / 2 }, (_, i) => [ranked[i], ranked[ranked.length - 1 - i]]);
}

/** Entries seeded by combined strength (1 = strongest), ids derived from the tournament id. */
export function seedEntries(tournamentId: Id, teams: Id[][], strengthOf: StrengthFn): TournamentEntry[] {
  const total = (team: Id[]) => team.reduce((sum, p) => sum + (strengthOf(p) ?? 3), 0);
  return [...teams]
    .map((players, i) => ({ players, i }))
    .sort((a, b) => total(b.players) - total(a.players) || a.i - b.i)
    .map(({ players }, i) => ({ id: `${tournamentId}-e${i + 1}`, players, seed: i + 1 }));
}

// ---------- Groups ----------

const GROUP_NAMES = 'ABCDEFGHIJKLMNOP';

/**
 * Splits seeded entries into groups "snake" fashion (A B C D D C B A ...), so
 * every group gets a fair spread of strong and weaker teams.
 */
export function buildGroups(t: Tournament, count: number): TournamentGroup[] {
  const groups: TournamentGroup[] = Array.from({ length: count }, (_, i) => ({ id: `g${GROUP_NAMES[i]}`, name: `Group ${GROUP_NAMES[i]}`, entryIds: [] }));
  [...t.entries]
    .sort((a, b) => a.seed - b.seed)
    .forEach((e, i) => {
      const lap = Math.floor(i / count);
      const k = i % count;
      groups[lap % 2 ? count - 1 - k : k].entryIds.push(e.id);
    });
  return groups;
}

// ---------- Knockout ----------

/** Standard bracket order for a draw of `size` (a power of two): 1 v 16, 8 v 9, 5 v 12, ... */
export function bracketOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

export function knockoutRounds(entries: number): number {
  return Math.max(1, Math.ceil(Math.log2(Math.max(2, entries))));
}

/** Whether a match is part of a knockout (the knockout format, or the knockout after groups). */
export function isKnockout(t: Tournament, m: TournamentMatch): boolean {
  return t.format === 'knockout' || m.stage === 'knockout';
}

/** Rounds in the knockout part of a tournament. */
function koRounds(t: Tournament): number {
  return t.format === 'groups' ? (t.koRounds ?? 1) : t.rounds;
}

/**
 * Builds a whole bracket from its first-round slots (in bracket order; a
 * missing entry is a bye, which goes through at once).
 */
function bracketFromSlots(slots: (Id | undefined)[], prefix: string, stage?: 'knockout'): TournamentMatch[] {
  const size = slots.length;
  const rounds = Math.log2(size);
  const matches: TournamentMatch[] = [];
  for (let slot = 0; slot < size / 2; slot++) {
    const a = slots[2 * slot];
    const b = slots[2 * slot + 1];
    matches.push({
      id: `${prefix}-r1-m${slot + 1}`,
      stage,
      round: 1,
      slot,
      entryA: a ?? b,
      entryB: a && b ? b : undefined,
      bye: !(a && b),
      status: 'pending',
      games: [],
    });
  }
  for (let round = 2; round <= rounds; round++) {
    for (let slot = 0; slot < size / 2 ** round; slot++) {
      matches.push({
        id: `${prefix}-r${round}-m${slot + 1}`,
        stage,
        round,
        slot,
        fromA: `${prefix}-r${round - 1}-m${2 * slot + 1}`,
        fromB: `${prefix}-r${round - 1}-m${2 * slot + 2}`,
        status: 'pending',
        games: [],
      });
    }
  }
  return matches;
}

/** Builds the whole knockout bracket from the seeds. Missing seeds are byes for the top seeds. */
export function buildKnockout(t: Tournament): TournamentMatch[] {
  const size = 2 ** knockoutRounds(t.entries.length);
  const bySeed = new Map(t.entries.map((e) => [e.seed, e.id]));
  return bracketFromSlots(bracketOrder(size).map((seed) => bySeed.get(seed)), t.id);
}

/**
 * The knockout after the groups. With two through from an even number of
 * groups, winners meet another group's runner-up (A1 v B2, C1 v D2 ... in the
 * top half; B1 v A2, D1 v C2 ... in the bottom), so teams from the same group
 * can only meet again in the final. Otherwise qualifiers are seeded by
 * finishing place (all winners, then all runners-up, ...).
 */
export function buildGroupKnockout(t: Tournament): TournamentMatch[] {
  const slots = qualifierSlots(t);
  const matches = bracketFromSlots(slots.map(() => undefined), `${t.id}-ko`, 'knockout');
  // Round 1 waits for the groups: each side is a group place until then.
  for (const m of matches.filter((x) => x.round === 1)) {
    m.placeA = slots[2 * m.slot];
    m.placeB = slots[2 * m.slot + 1];
    m.entryA = undefined;
    m.entryB = undefined;
    m.bye = !(m.placeA && m.placeB);
  }
  return matches;
}

/**
 * Which group place goes in each first-round slot of the knockout (in bracket
 * order; undefined = a bye). With two through from an even number of groups,
 * winners meet another group's runner-up (A1 v B2, C1 v D2 ... in the top half;
 * B1 v A2, D1 v C2 ... in the bottom), so teams from the same group can only
 * meet again in the final. Otherwise qualifiers are seeded by finishing place
 * (all winners, then all runners-up, ...).
 */
export function qualifierSlots(t: Tournament): (GroupPlace | undefined)[] {
  const groups = t.groups ?? [];
  const advance = t.advance ?? 2;
  const qualifiers = groups.length * advance;
  const size = 2 ** knockoutRounds(qualifiers);
  const at = (k: number, place: number): GroupPlace => ({ groupId: groups[k].id, place });
  if (advance === 2 && groups.length % 2 === 0 && size === qualifiers) {
    const top: GroupPlace[] = [];
    const bottom: GroupPlace[] = [];
    for (let k = 0; k < groups.length; k += 2) {
      top.push(at(k, 1), at(k + 1, 2));
      bottom.push(at(k + 1, 1), at(k, 2));
    }
    return [...top, ...bottom];
  }
  const seeded = Array.from({ length: advance }, (_, p) => groups.map((_, k) => at(k, p + 1))).flat();
  return bracketOrder(size).map((seed) => seeded[seed - 1]);
}

/** Once the groups are done, puts the qualifiers into the knockout's first round. */
function fillGroupKnockout(t: Tournament) {
  const place = (p?: GroupPlace) => (p ? standings(t, p.groupId)[p.place - 1]?.entryId : undefined);
  for (const m of t.matches.filter((x) => x.stage === 'knockout' && x.round === 1)) {
    const a = place(m.placeA);
    const b = place(m.placeB);
    m.entryA = a ?? b;
    m.entryB = a && b ? b : undefined;
    m.bye = !(a && b);
  }
}

/** Whether the knockout after the groups has its teams yet. */
export function knockoutFilled(t: Tournament): boolean {
  return t.format !== 'groups' || t.matches.some((m) => m.stage === 'knockout' && m.round === 1 && !!m.entryA);
}

/** A short name for a knockout match: QF1, SF2, F, or R1-3 for bigger draws. */
export function shortName(t: Tournament, m: TournamentMatch): string {
  const name = roundName(t, m.round, 'knockout');
  if (name === 'Final') return 'Final';
  const tag = name === 'Semi-finals' ? 'SF' : name === 'Quarter-finals' ? 'QF' : `R${m.round}-`;
  return `${tag}${m.slot + 1}`;
}

/** What fills an undecided knockout side: "Winner of Group A", "Runner-up, Group B", "Winner of QF1". */
export function placeholder(t: Tournament, m: TournamentMatch, side: 'A' | 'B'): string {
  const place = side === 'A' ? m.placeA : m.placeB;
  if (place) {
    const group = t.groups?.find((g) => g.id === place.groupId)?.name ?? 'group';
    return place.place === 1 ? `Winner of ${group}` : place.place === 2 ? `Runner-up, ${group}` : `${ordinal(place.place)} in ${group}`;
  }
  const from = t.matches.find((x) => x.id === (side === 'A' ? m.fromA : m.fromB));
  if (from) return `Winner of ${shortName(t, from)}`;
  return m.bye && side === 'B' ? 'Bye' : 'To be decided';
}

function ordinal(n: number): string {
  return n === 3 ? '3rd' : `${n}th`;
}

export function roundName(t: Tournament, round: number, stage?: 'group' | 'knockout'): string {
  if (t.format === 'swiss' || (t.format === 'groups' && stage !== 'knockout')) return `Round ${round}`;
  const left = koRounds(t) - round;
  if (left === 0) return 'Final';
  if (left === 1) return 'Semi-finals';
  if (left === 2) return 'Quarter-finals';
  return `Round of ${2 ** (left + 1)}`;
}

// ---------- Standings ----------

export interface Standing {
  entryId: Id;
  played: number;
  wins: number;
  losses: number;
  byes: number;
  gamesFor: number;
  gamesAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
  /** Sum of opponents' wins: a tiebreak for who faced the stronger field. */
  buchholz: number;
}

/** Standings for Swiss, or for one group (by its id). */
export function standings(t: Tournament, groupId?: Id): Standing[] {
  const group = groupId ? t.groups?.find((g) => g.id === groupId) : undefined;
  const ids = group ? group.entryIds : t.entries.map((e) => e.id);
  const table = new Map<Id, Standing>(
    ids.map((id) => [id, { entryId: id, played: 0, wins: 0, losses: 0, byes: 0, gamesFor: 0, gamesAgainst: 0, pointsFor: 0, pointsAgainst: 0, buchholz: 0 }]),
  );
  const opponents = new Map<Id, Id[]>(ids.map((id) => [id, []]));
  const counted = t.matches.filter((m) => (group ? m.groupId === group.id : !isKnockout(t, m) || t.format === 'knockout'));
  for (const m of counted) {
    if (m.status !== 'done' || !m.entryA || !table.has(m.entryA)) continue;
    const a = table.get(m.entryA)!;
    if (m.bye) {
      a.wins++;
      a.byes++;
      continue;
    }
    const b = table.get(m.entryB!);
    if (!b) continue;
    a.played++;
    b.played++;
    opponents.get(a.entryId)!.push(b.entryId);
    opponents.get(b.entryId)!.push(a.entryId);
    const [w, l] = m.winner === 'A' ? [a, b] : [b, a];
    w.wins++;
    l.losses++;
    for (const g of m.games) {
      const [ga, gb] = g.winner === 'A' ? [a, b] : [b, a];
      ga.gamesFor++;
      gb.gamesAgainst++;
      if (g.scoreA != null && g.scoreB != null) {
        a.pointsFor += g.scoreA;
        a.pointsAgainst += g.scoreB;
        b.pointsFor += g.scoreB;
        b.pointsAgainst += g.scoreA;
      }
    }
  }
  for (const s of table.values()) s.buchholz = opponents.get(s.entryId)!.reduce((sum, o) => sum + table.get(o)!.wins, 0);
  // Ties: points difference, then (best of three) games difference, then points scored,
  // then strength of opponents, then seed.
  const seed = new Map(t.entries.map((e) => [e.id, e.seed]));
  return [...table.values()].sort(
    (x, y) =>
      y.wins - x.wins ||
      y.pointsFor - y.pointsAgainst - (x.pointsFor - x.pointsAgainst) ||
      y.gamesFor - y.gamesAgainst - (x.gamesFor - x.gamesAgainst) ||
      y.pointsFor - x.pointsFor ||
      y.buchholz - x.buchholz ||
      seed.get(x.entryId)! - seed.get(y.entryId)!,
  );
}

// ---------- Swiss (whole tournament, or one group) ----------

/** Rounds suggested for a Swiss event: enough to separate a clear winner. */
export function suggestedSwissRounds(entries: number): number {
  return Math.min(roundRobinRounds(Math.max(2, entries)), knockoutRounds(entries));
}

function havePlayed(t: Tournament, a: Id, b: Id): boolean {
  return t.matches.some((m) => !m.bye && ((m.entryA === a && m.entryB === b) || (m.entryA === b && m.entryB === a)));
}

/**
 * Pairs the next Swiss round, for the whole tournament or one group: entries in
 * standings order, each paired with the nearest entry they haven't played yet.
 * With an odd number, the lowest-placed entry that hasn't had a bye sits out with
 * a bye (counted as a win).
 */
export function buildSwissRound(t: Tournament, round: number, group?: TournamentGroup): TournamentMatch[] {
  const prefix = group ? `${t.id}-${group.id}` : t.id;
  const pool = group ? group.entryIds : t.entries.map((e) => e.id);
  const seedOf = new Map(t.entries.map((e) => [e.id, e.seed]));
  // Enough rounds for everyone to meet everyone: a round robin, which never needs a rematch.
  if (isRoundRobin(t, pool.length)) return roundRobinRound(round, [...pool].sort((a, b) => seedOf.get(a)! - seedOf.get(b)!), prefix, group);
  let order = round === 1 ? [...pool].sort((a, b) => seedOf.get(a)! - seedOf.get(b)!) : standings(t, group?.id).map((s) => s.entryId);
  // Round 1: top half plays bottom half (1 v n/2+1, 2 v n/2+2, ...).
  if (round === 1) {
    const half = Math.ceil(order.length / 2);
    const top = order.slice(0, half);
    const bottom = order.slice(half);
    order = top.flatMap((e, i) => (bottom[i] ? [e, bottom[i]] : [e]));
  }
  const base = { stage: group ? ('group' as const) : undefined, groupId: group?.id, round, status: 'pending' as const, games: [] };
  const matches: TournamentMatch[] = [];
  let byeEntry: Id | undefined;
  if (order.length % 2) {
    const hadBye = new Set(t.matches.filter((m) => m.bye).map((m) => m.entryA));
    byeEntry = [...order].reverse().find((e) => !hadBye.has(e)) ?? order[order.length - 1];
    order = order.filter((e) => e !== byeEntry);
  }
  const pairs = pairAvoidingRematches(t, order) ?? Array.from({ length: order.length / 2 }, (_, i) => [order[2 * i], order[2 * i + 1]]);
  pairs.forEach(([a, b], i) => matches.push({ ...base, id: `${prefix}-r${round}-m${i + 1}`, slot: i, entryA: a, entryB: b, games: [] }));
  if (byeEntry) matches.push({ ...base, id: `${prefix}-r${round}-bye`, slot: pairs.length, entryA: byeEntry, bye: true, games: [] });
  return matches;
}

/** Rounds for every team to play every other: n − 1, or n with an odd number (each sits out once). */
export function roundRobinRounds(teams: number): number {
  return teams % 2 ? teams : teams - 1;
}

/** Every round of a round robin at once, so the whole play order is known from the start. */
export function buildAllRoundRobin(t: Tournament, group?: TournamentGroup): TournamentMatch[] {
  const pool = group ? group.entryIds : t.entries.map((e) => e.id);
  const total = Math.min(t.rounds, roundRobinRounds(pool.length));
  return Array.from({ length: total }, (_, i) => buildSwissRound(t, i + 1, group)).flat();
}

/** True when the rounds are enough for every team to play every other (a round robin). */
export function isRoundRobin(t: Tournament, teams: number): boolean {
  return t.rounds >= roundRobinRounds(teams);
}

/**
 * One round of a round robin by the circle method: the first team stays put, the
 * others rotate one place each round. With an odd number, one team sits out each round.
 */
function roundRobinRound(round: number, order: Id[], prefix: string, group?: TournamentGroup): TournamentMatch[] {
  const list: (Id | undefined)[] = order.length % 2 ? [...order, undefined] : [...order];
  const n = list.length;
  const rest = list.slice(1);
  const shift = (round - 1) % (n - 1);
  const rotated = [list[0], ...rest.slice(rest.length - shift), ...rest.slice(0, rest.length - shift)];
  const base = { stage: group ? ('group' as const) : undefined, groupId: group?.id, round, status: 'pending' as const };
  const matches: TournamentMatch[] = [];
  for (let i = 0; i < n / 2; i++) {
    const a = rotated[i];
    const b = rotated[n - 1 - i];
    if (a && b) matches.push({ ...base, id: `${prefix}-r${round}-m${i + 1}`, slot: i, entryA: a, entryB: b, games: [] });
    else if (a || b) matches.push({ ...base, id: `${prefix}-r${round}-bye`, slot: i, entryA: (a ?? b)!, bye: true, games: [] });
  }
  return matches;
}

function pairAvoidingRematches(t: Tournament, order: Id[]): Id[][] | undefined {
  if (!order.length) return [];
  const [first, ...rest] = order;
  for (let i = 0; i < rest.length; i++) {
    if (havePlayed(t, first, rest[i])) continue;
    const remaining = rest.filter((_, j) => j !== i);
    const tail = pairAvoidingRematches(t, remaining);
    if (tail) return [[first, rest[i]], ...tail];
  }
  return undefined;
}

// ---------- Running a tournament (on the reducer's draft) ----------

/** Games in a match: the knockout round's own setting, else the tournament's (older saves: one game or best of three). */
export function bestOf(t: Tournament, m: TournamentMatch): number {
  if (isKnockout(t, m) && t.roundBestOf?.[m.round]) return t.roundBestOf[m.round];
  return t.bestOf ?? (t.matchLength === 'bestOf3' ? 3 : 1);
}

/** Games needed to win a best-of-n match. */
export function winsToTake(n: number): number {
  return Math.ceil(n / 2);
}

export function entryOf(t: Tournament, id: Id | undefined): TournamentEntry | undefined {
  return t.entries.find((e) => e.id === id);
}

/** The running tournament a player is in (and not yet knocked out), if any. */
export function tournamentOf(s: AppState, playerId: Id): Tournament | undefined {
  return s.tournaments.find((t) => t.status === 'running' && stillIn(t, playerId));
}

/** Whether a player is still in a running tournament (not knocked out, and through the groups if any). */
export function stillIn(t: Tournament, playerId: Id): boolean {
  const entry = t.entries.find((e) => e.players.includes(playerId));
  if (!entry) return false;
  if (t.format === 'swiss') return true;
  const ko = t.matches.filter((m) => isKnockout(t, m));
  if (t.format === 'groups') {
    if (!knockoutFilled(t)) return true; // groups still running
    const qualified = ko.some((m) => m.round === 1 && (m.entryA === entry.id || m.entryB === entry.id));
    if (!qualified) return false;
  }
  return !ko.some(
    (m) => m.status === 'done' && !m.bye && ((m.entryA === entry.id && m.winner === 'B') || (m.entryB === entry.id && m.winner === 'A')),
  );
}

/** Courts currently given over to running tournaments. */
export function tournamentCourtIds(s: AppState): Set<Id> {
  return new Set(s.tournaments.filter((t) => t.status === 'running').flatMap((t) => t.courtIds));
}

/** Whether the group stage is complete: every group has played all its rounds. */
export function groupsComplete(t: Tournament): boolean {
  return (t.groups ?? []).every((g) => {
    const ms = t.matches.filter((m) => m.groupId === g.id);
    return ms.length > 0 && Math.max(...ms.map((m) => m.round)) >= Math.min(t.rounds, roundRobinRounds(g.entryIds.length)) && ms.every((m) => m.status === 'done');
  });
}

/**
 * Moves the tournament along: settles byes, feeds knockout winners into the next
 * round, starts the next Swiss round (per group, if grouped) when one is done,
 * builds the knockout once the groups finish, finishes the event, and puts ready
 * matches onto free tournament courts.
 */
export function progress(s: AppState, t: Tournament, at: number, onFinish: (players: Id[]) => void, onKnockedOut: (players: Id[]) => void) {
  for (let guard = 0; guard < 64; guard++) {
    let changed = false;
    // Byes go straight through.
    for (const m of t.matches) {
      if (m.bye && m.status !== 'done' && m.entryA) {
        m.status = 'done';
        m.winner = 'A';
        changed = true;
      }
    }
    // Knockout: feed winners forward.
    for (const m of t.matches) {
      if (!isKnockout(t, m) || m.status === 'done' || m.round === 1) continue;
      for (const side of ['A', 'B'] as const) {
        const from = t.matches.find((x) => x.id === (side === 'A' ? m.fromA : m.fromB));
        const key = side === 'A' ? 'entryA' : 'entryB';
        if (from?.status === 'done' && !m[key]) {
          m[key] = from.winner === 'A' ? from.entryA : from.entryB;
          changed = true;
        }
      }
      // A side fed by an empty bye never arrives: walk over.
      const feedA = t.matches.find((x) => x.id === m.fromA);
      const feedB = t.matches.find((x) => x.id === m.fromB);
      if (m.entryA && !m.entryB && feedB?.status === 'done' && !(feedB.winner === 'A' ? feedB.entryA : feedB.entryB)) {
        m.bye = true;
        changed = true;
      }
      if (!m.entryA && m.entryB && feedA?.status === 'done' && !(feedA.winner === 'A' ? feedA.entryA : feedA.entryB)) {
        m.entryA = m.entryB;
        m.entryB = undefined;
        m.bye = true;
        changed = true;
      }
    }
    // Swiss: the next round once the current one is done (per group when grouped).
    if (t.format === 'swiss') {
      const current = Math.max(0, ...t.matches.map((m) => m.round));
      if (t.matches.filter((m) => m.round === current).every((m) => m.status === 'done') && current < t.rounds) {
        t.matches.push(...buildSwissRound(t, current + 1));
        changed = true;
      }
    }
    if (t.format === 'groups') {
      for (const g of t.groups ?? []) {
        const ms = t.matches.filter((m) => m.groupId === g.id);
        const current = Math.max(0, ...ms.map((m) => m.round));
        const rounds = Math.min(t.rounds, roundRobinRounds(g.entryIds.length));
        if (ms.filter((m) => m.round === current).every((m) => m.status === 'done') && current < rounds) {
          t.matches.push(...buildSwissRound(t, current + 1, g));
          changed = true;
        }
      }
      if (!knockoutFilled(t) && groupsComplete(t)) {
        fillGroupKnockout(t);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Finished?
  let done: boolean;
  if (t.format === 'swiss') {
    done = t.matches.length > 0 && Math.max(...t.matches.map((m) => m.round)) === t.rounds && t.matches.every((m) => m.status === 'done');
  } else {
    const final = t.matches.find((m) => isKnockout(t, m) && m.round === koRounds(t));
    done = final?.status === 'done';
  }
  if (done && t.status === 'running') {
    t.status = 'finished';
    t.finishedAt = at;
    onFinish(t.entries.flatMap((e) => e.players));
    return;
  }

  // Knocked out (or not through the groups): back to the pegboard queue.
  if (t.format !== 'swiss') {
    const out = t.entries.flatMap((e) => e.players).filter((p) => !stillIn(t, p));
    if (out.length) onKnockedOut(out);
  }

  schedule(s, t, at);
}

/**
 * Matches that can go on now, in the order they'll be called. Any waiting match
 * whose two teams are both off court can start, so courts never sit idle waiting
 * for the sequence: group stage before knockout, earliest round first, and within
 * a round one match from each group in turn (A, B, C, D, A, B, ...).
 */
export function upcomingMatches(t: Tournament): TournamentMatch[] {
  const stageOrder = (m: TournamentMatch) => (isKnockout(t, m) && t.format === 'groups' ? 1 : 0);
  // Knockout: alternate between the halves of the draw (QF1, QF3, QF2, QF4), so each wave feeds
  // different next-round matches and those become ready together.
  const perRound = new Map<number, number>();
  for (const m of t.matches) if (isKnockout(t, m)) perRound.set(m.round, (perRound.get(m.round) ?? 0) + 1);
  const playOrder = (m: TournamentMatch) => (isKnockout(t, m) ? spreadOrder(m.slot, perRound.get(m.round) ?? 1) : m.slot);
  const onCourt = new Set(t.matches.filter((m) => m.status === 'playing').flatMap((m) => [m.entryA, m.entryB]));
  return t.matches
    .filter((m) => m.status === 'pending' && !m.bye && m.entryA && m.entryB && !onCourt.has(m.entryA) && !onCourt.has(m.entryB))
    .sort((a, b) => stageOrder(a) - stageOrder(b) || a.round - b.round || playOrder(a) - playOrder(b) || (a.groupId ?? '').localeCompare(b.groupId ?? ''));
}

/**
 * Where a bracket slot comes in the play order: slots in bit-reversed order, so
 * 4 matches play 0, 2, 1, 3 and 8 play 0, 4, 2, 6, 1, 5, 3, 7. Each wave spreads
 * across the whole draw instead of filling one half first.
 */
export function spreadOrder(slot: number, count: number): number {
  const bits = Math.max(0, Math.ceil(Math.log2(Math.max(1, count))));
  let r = 0;
  for (let i = 0; i < bits; i++) if (slot & (1 << i)) r |= 1 << (bits - 1 - i);
  return r;
}

/** Puts ready matches onto the tournament's free courts, in upcomingMatches order. */
export function schedule(s: AppState, t: Tournament, at: number) {
  const busy = new Set(s.games.filter((g) => g.status === 'playing').map((g) => g.courtId));
  const free = s.courts
    .filter((c) => t.courtIds.includes(c.id) && c.enabled && !c.reservation && !busy.has(c.id))
    .sort((a, b) => a.row - b.row || a.col - b.col);
  const ready = upcomingMatches(t);
  const busyTeams = new Set<Id | undefined>();
  let court = 0;
  for (const m of ready) {
    if (court >= free.length) break;
    // Two matches picked in the same pass can't share a team.
    if (busyTeams.has(m.entryA) || busyTeams.has(m.entryB)) continue;
    busyTeams.add(m.entryA);
    busyTeams.add(m.entryB);
    const i = court++;
    const game: Game = {
      id: `${m.id}-game`,
      sessionId: t.sessionId,
      mode: t.mode,
      teamA: [...entryOf(t, m.entryA)!.players],
      teamB: [...entryOf(t, m.entryB)!.players],
      status: 'playing',
      courtId: free[i].id,
      createdAt: at,
      startedAt: at,
      tournamentId: t.id,
    };
    s.games.push(game);
    m.status = 'playing';
    m.gameId = game.id;
  }
}

/** Records one game of a match. Returns true once the match is decided. */
export function recordMatchGame(t: Tournament, m: TournamentMatch, result: { winner: Side; scoreA?: number; scoreB?: number }): boolean {
  m.games.push(result);
  const need = winsToTake(bestOf(t, m));
  const a = m.games.filter((g) => g.winner === 'A').length;
  const b = m.games.filter((g) => g.winner === 'B').length;
  if (a >= need || b >= need) {
    m.winner = a >= need ? 'A' : 'B';
    m.status = 'done';
    return true;
  }
  return false;
}

export interface NewTournament {
  id: Id;
  name: string;
  format: Tournament['format'];
  mode: Tournament['mode'];
  /** Games per match for the group/Swiss stage (and knockout rounds without their own setting). */
  bestOf: number;
  /** Knockout: games per match for each round (round number → 1, 3 or 5). */
  roundBestOf?: Record<number, number>;
  pairing: PairingMethod;
  courtIds: Id[];
  /** Teams already formed (one player each for singles). */
  teams: Id[][];
  /** Swiss: how many rounds. Groups: how many rounds within each group. */
  rounds?: number;
  /** Groups format: how many groups, and how many from each go through. */
  groupCount?: number;
  advance?: number;
}
