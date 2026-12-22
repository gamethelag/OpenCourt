import type { AppState, Game, Id } from './types';

export interface PlayerStats {
  memberId: Id;
  played: number;
  /** Games with a recorded winner. */
  decided: number;
  won: number;
  lost: number;
  winRate: number; // 0–1, of decided games
  pointsFor: number;
  pointsAgainst: number;
  partners: Map<Id, number>;
  opponents: Map<Id, number>;
  lastPlayedAt?: number;
}

function emptyStats(memberId: Id): PlayerStats {
  return {
    memberId,
    played: 0,
    decided: 0,
    won: 0,
    lost: 0,
    winRate: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    partners: new Map(),
    opponents: new Map(),
  };
}

const bump = (m: Map<Id, number>, id: Id) => m.set(id, (m.get(id) ?? 0) + 1);

/** Statistics for every member over the given finished games (all sessions by default). */
export function computeStats(state: AppState, sessionId?: Id): Map<Id, PlayerStats> {
  const stats = new Map<Id, PlayerStats>();
  const get = (id: Id) => stats.get(id) ?? stats.set(id, emptyStats(id)).get(id)!;

  const games = state.games.filter(
    (g) => g.status === 'finished' && (sessionId === undefined || g.sessionId === sessionId),
  );
  for (const g of games) {
    if (g.teamsPending) {
      // Pairs never logged: count the game, but there are no sides to credit.
      for (const p of [...g.teamA, ...g.teamB]) {
        const s = get(p);
        s.played++;
        s.lastPlayedAt = Math.max(s.lastPlayedAt ?? 0, g.endedAt ?? 0);
      }
      continue;
    }
    for (const side of ['A', 'B'] as const) {
      const team = side === 'A' ? g.teamA : g.teamB;
      const other = side === 'A' ? g.teamB : g.teamA;
      const mine = side === 'A' ? g.scoreA : g.scoreB;
      const theirs = side === 'A' ? g.scoreB : g.scoreA;
      for (const p of team) {
        const s = get(p);
        s.played++;
        if (g.winner) {
          s.decided++;
          if (g.winner === side) s.won++;
          else s.lost++;
        }
        if (mine != null && theirs != null) {
          s.pointsFor += mine;
          s.pointsAgainst += theirs;
        }
        for (const q of team) if (q !== p) bump(s.partners, q);
        for (const q of other) bump(s.opponents, q);
        s.lastPlayedAt = Math.max(s.lastPlayedAt ?? 0, g.endedAt ?? 0);
      }
    }
  }
  for (const s of stats.values()) s.winRate = s.decided ? s.won / s.decided : 0;
  return stats;
}

/**
 * Ranking order: win rate (only once a player has `minGames` decided games),
 * then wins, then points difference.
 */
export function rankPlayers(stats: PlayerStats[], minGames = 3): PlayerStats[] {
  return [...stats].sort((a, b) => {
    const qa = a.decided >= minGames ? 1 : 0;
    const qb = b.decided >= minGames ? 1 : 0;
    return (
      qb - qa ||
      b.winRate - a.winRate ||
      b.won - a.won ||
      b.pointsFor - b.pointsAgainst - (a.pointsFor - a.pointsAgainst)
    );
  });
}

/** The most common entries of a count map, highest first. */
export function topCounts(m: Map<Id, number>, n = 3): [Id, number][] {
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

export function gamesForMember(state: AppState, id: Id): Game[] {
  return state.games
    .filter((g) => g.status === 'finished' && (g.teamA.includes(id) || g.teamB.includes(id)))
    .sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
}

export interface NightAttendance {
  sessionId: Id;
  startedAt: number;
  visits: { memberId: Id; inAt: number; outAt?: number }[];
}

/** Who came to each club night, newest night first. A player who left and came back appears once per visit. */
export function attendanceByNight(state: AppState): NightAttendance[] {
  return [...state.sessions]
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((session) => ({
      sessionId: session.id,
      startedAt: session.startedAt,
      visits: state.attendance
        .filter((v) => v.sessionId === session.id)
        .sort((a, b) => a.inAt - b.inAt)
        .map(({ memberId, inAt, outAt }) => ({ memberId, inAt, outAt })),
    }));
}

/** How many club nights each member has attended (each night counted once). */
export function nightsAttended(state: AppState): Map<Id, number> {
  const seen = new Set<string>();
  const counts = new Map<Id, number>();
  for (const v of state.attendance) {
    const key = `${v.sessionId}|${v.memberId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    counts.set(v.memberId, (counts.get(v.memberId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Every visit as CSV (one row per check-in), oldest first, for tracking attendance
 * in a spreadsheet. Times are local; date is YYYY-MM-DD.
 */
export function attendanceCsv(state: AppState): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = (t: number) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const time = (t?: number) => {
    if (t === undefined) return '';
    const d = new Date(t);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const cell = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const members = new Map(state.members.map((m) => [m.id, m]));
  const rows = [...state.attendance]
    .sort((a, b) => a.inAt - b.inAt)
    .map((v) => {
      const m = members.get(v.memberId);
      const minutes = v.outAt !== undefined ? Math.round((v.outAt - v.inAt) / 60000) : '';
      return [date(v.inAt), m?.name ?? 'Unknown', m?.guest ? 'Guest' : 'Member', time(v.inAt), time(v.outAt), minutes];
    });
  return [['Date', 'Name', 'Type', 'Arrived', 'Left', 'Minutes'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
