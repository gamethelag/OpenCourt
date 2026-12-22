import { buildCourts, newCourt, sortCourts } from './defaults';
import { activeGameOf, currentPicker, isCheckedIn, pickBlockedReason, pickCandidates, playersNeeded } from './queue';
import { checkScore } from './scoring';
import { playerStrength } from './elo';
import {
  bestOf,
  buildAllRoundRobin,
  buildGroupKnockout,
  buildGroups,
  buildKnockout,
  buildSwissRound,
  knockoutRounds,
  isKnockout,
  isRoundRobin,
  progress,
  roundRobinRounds,
  recordMatchGame,
  schedule,
  seedEntries,
  suggestedSwissRounds,
  tournamentCourtIds,
  tournamentOf,
  type NewTournament,
} from './tournament';
import { DomainError } from './types';
import type { AppState, Court, Game, Gender, Id, Mode, Settings, Side, Tournament } from './types';

// Every change to the app goes through one of these actions. Ids and timestamps
// are created by the caller, so the reducer is deterministic: the same actions
// always give the same state. That is what makes live sync possible later.
export type Action =
  | { type: 'ADD_MEMBER'; id: Id; name: string; skill?: number; guest?: boolean; gender?: Gender; at: number }
  | { type: 'IMPORT_MEMBERS'; members: { id: Id; name: string; skill?: number; gender?: Gender }[]; at: number }
  | { type: 'UPDATE_MEMBER'; id: Id; name?: string; skill?: number | null; guest?: boolean; gender?: Gender | null }
  | { type: 'SET_ARCHIVED'; id: Id; archived: boolean }
  | { type: 'DELETE_MEMBER'; id: Id }
  | { type: 'START_SESSION'; id: Id; at: number }
  | { type: 'END_SESSION'; at: number }
  | { type: 'CHECK_IN'; memberId: Id; at: number }
  | { type: 'CHECK_OUT'; memberId: Id; at: number }
  | { type: 'SET_RESTING'; memberId: Id; resting: boolean }
  | { type: 'CREATE_GAME'; id: Id; mode: Mode; teamA: Id[]; teamB: Id[]; at: number; override?: boolean; teamsPending?: boolean }
  | {
      type: 'RECORD_RESULT';
      gameId: Id;
      scoreA?: number;
      scoreB?: number;
      winner?: Side;
      /** The pairs, for a game whose pairs were decided on court. */
      teamA?: Id[];
      teamB?: Id[];
      at: number;
    }
  | { type: 'EDIT_RESULT'; gameId: Id; scoreA?: number; scoreB?: number; winner?: Side }
  | { type: 'CANCEL_GAME'; gameId: Id; at: number }
  | { type: 'MOVE_WAITING'; gameId: Id; direction: -1 | 1 }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<Omit<Settings, 'courtRows' | 'courtCols'>> }
  /** Resizes the hall grid. With fill, every empty space gets a court. Courts outside the grid are removed. */
  | { type: 'SET_COURT_LAYOUT'; rows: number; cols: number; fill?: boolean; at: number }
  | { type: 'ADD_COURT'; row: number; col: number; at: number }
  /** Names every court "Court 1", "Court 2"… in reading order. */
  | { type: 'RENUMBER_COURTS' }
  | { type: 'REMOVE_COURT'; courtId: Id; at: number }
  /** Moves a court to another grid space, swapping with any court already there. */
  | { type: 'MOVE_COURT'; courtId: Id; row: number; col: number }
  /**
   * Drag-and-drop placement. The target may be one space outside the grid on any
   * side (row/col -1, or rows/cols), which grows the hall. Afterwards any row or
   * column left completely empty is removed.
   */
  | { type: 'PLACE_COURT'; courtId: Id; row: number; col: number }
  | { type: 'UPDATE_COURT'; courtId: Id; name?: string; enabled?: boolean; at: number }
  /** Takes a court out of the rotation (e.g. team practice). A game on it moves to the front of Next up. */
  | { type: 'RESERVE_COURT'; courtId: Id; label: string; until?: number; players?: Id[]; at: number }
  /** Changes who is on a reserved court. Removed players go back to the queue. */
  | { type: 'SET_RESERVATION_PLAYERS'; courtId: Id; players: Id[]; at: number }
  /** Ends a reservation early, or any that have run out (courtId omitted). */
  | { type: 'RELEASE_COURT'; courtId?: Id; at: number }
  | { type: 'START_TOURNAMENT'; tournament: NewTournament; at: number }
  /** One game of a tournament match (a best-of-three match takes two or three of these). */
  | { type: 'RECORD_TOURNAMENT_GAME'; tournamentId: Id; matchId: Id; winner?: Side; scoreA?: number; scoreB?: number; at: number }
  | { type: 'END_TOURNAMENT'; tournamentId: Id; at: number }
  /** Gives courts to, or takes them back from, a running tournament. A match on a removed court finishes there first. */
  | { type: 'SET_TOURNAMENT_COURTS'; tournamentId: Id; courtIds: Id[]; at: number }
  /** Changes how many games a knockout round's matches are (1, 3 or 5), until that round starts. */
  | { type: 'SET_ROUND_LENGTH'; tournamentId: Id; round: number; bestOf: number };

const fail = (message: string): never => {
  throw new DomainError(message);
};

export function normaliseName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

function checkSkill(skill: number | undefined | null) {
  if (skill != null && (!Number.isInteger(skill) || skill < 1 || skill > 5)) fail('Skill must be 1 to 5.');
}

function nameTaken(s: AppState, name: string, exceptId?: Id): boolean {
  const key = name.toLowerCase();
  return s.members.some((m) => m.id !== exceptId && !m.archived && m.name.toLowerCase() === key);
}

function findGame(s: AppState, id: Id): Game {
  return s.games.find((g) => g.id === id) ?? fail('That game no longer exists.');
}

function removeFromQueue(s: AppState, ids: Id[]) {
  s.presence.queue = s.presence.queue.filter((q) => !ids.includes(q));
  for (const id of ids) delete s.presence.queuedAt[id];
}

/** Removes rows and columns with no court in them, closing up the grid. Gaps within a row or column stay. */
function trimEmptyLines(s: AppState) {
  const usedRows = [...new Set(s.courts.map((c) => c.row))].sort((a, b) => a - b);
  const usedCols = [...new Set(s.courts.map((c) => c.col))].sort((a, b) => a - b);
  for (const c of s.courts) {
    c.row = usedRows.indexOf(c.row);
    c.col = usedCols.indexOf(c.col);
  }
  s.settings.courtRows = Math.max(1, usedRows.length);
  s.settings.courtCols = Math.max(1, usedCols.length);
  s.courts = sortCourts(s.courts);
}

/** Puts waiting games onto free, enabled courts, first come first served. */
function fillCourts(s: AppState, at: number) {
  // Reservations waiting on a game start once that game has left the court (a timed one's clock starts then too).
  for (const c of s.courts) {
    const r = c.reservation;
    if (!r?.afterGame) continue;
    if (s.games.some((g) => g.id === r.afterGame && g.status === 'playing' && g.courtId === c.id)) continue;
    if (r.until !== undefined) r.until += at - r.from;
    r.from = at;
    delete r.afterGame;
  }
  const busy = new Set(s.games.filter((g) => g.status === 'playing').map((g) => g.courtId));
  const tournament = tournamentCourtIds(s);
  const free = sortCourts(s.courts).filter((c) => c.enabled && !c.reservation && !tournament.has(c.id) && !busy.has(c.id));
  const waiting = s.games.filter((g) => g.status === 'waiting');
  for (let i = 0; i < Math.min(free.length, waiting.length); i++) {
    waiting[i].status = 'playing';
    waiting[i].courtId = free[i].id;
    waiting[i].startedAt = at;
  }
  // Courts given to a tournament are filled with its matches instead.
  for (const t of s.tournaments) if (t.status === 'running') schedule(s, t, at);
}

/** Takes a playing game off its court and puts it at the front of the waiting list. */
function bumpToFrontOfWaiting(s: AppState, game: Game) {
  game.status = 'waiting';
  game.courtId = undefined;
  game.startedAt = undefined;
  s.games = s.games.filter((g) => g !== game);
  const firstWaiting = s.games.findIndex((g) => g.status === 'waiting');
  s.games.splice(firstWaiting === -1 ? s.games.length : firstWaiting, 0, game);
}

/** Logs the pairs for a game: must be the same players, split evenly. */
function setTeams(g: Game, teamA: Id[], teamB: Id[]) {
  const before = [...g.teamA, ...g.teamB].sort().join();
  const after = [...teamA, ...teamB].sort().join();
  if (before !== after || teamA.length !== g.teamA.length || teamB.length !== g.teamB.length) {
    fail('The pairs must be the players in this game, split evenly.');
  }
  g.teamA = [...teamA];
  g.teamB = [...teamB];
  delete g.teamsPending;
}

/**
 * The order a finished game's players rejoin the queue: winners first, then losers.
 * The picker always goes behind their partner, so a picker who won is second and a
 * picker who lost is last. With no winner recorded, the sides keep the game's order.
 */
export function requeueOrder(g: Game): Id[] {
  const pickerLast = (team: Id[]) =>
    g.pickedBy && team.includes(g.pickedBy) ? [...team.filter((p) => p !== g.pickedBy), g.pickedBy] : team;
  if (!g.winner) return [...pickerLast(g.teamA), ...pickerLast(g.teamB)];
  const winners = g.winner === 'A' ? g.teamA : g.teamB;
  const losers = g.winner === 'A' ? g.teamB : g.teamA;
  return [...pickerLast(winners), ...pickerLast(losers)];
}

/** The reserved court a player is on, if any. */
export function reservationOf(s: AppState, id: Id) {
  return s.courts.find((c) => c.reservation?.players.includes(id));
}

/**
 * Sets who is on a reserved court. New players leave the queue (checking them in
 * if they hadn't yet); players taken off go to the back of the queue. Players in
 * a game can be added: they finish it, then go to the reserved court instead of the queue.
 */
function setReservationPlayers(s: AppState, c: Court, players: Id[], at: number) {
  const r = c.reservation!;
  const next = [...new Set(players)];
  for (const id of next) {
    if (r.players.includes(id)) continue;
    const m = s.members.find((x) => x.id === id) ?? fail('Member not found.');
    const other = reservationOf(s, id);
    if (other && other.id !== c.id) fail(`${m.name} is already on ${other.name}.`);
    if (!isCheckedIn(s, id)) {
      if (!s.currentSessionId) fail('Start the club night first.');
      s.presence.checkedInAt[id] = at;
      s.attendance.push({ sessionId: s.currentSessionId!, memberId: id, inAt: at });
    }
    removeFromQueue(s, [id]);
    s.presence.resting = s.presence.resting.filter((x) => x !== id);
  }
  const leaving = r.players.filter((id) => !next.includes(id));
  r.players = next;
  backToQueue(s, leaving, at);
}

function releaseReservation(s: AppState, c: Court, at: number) {
  const players = c.reservation?.players ?? [];
  delete c.reservation;
  backToQueue(s, players, at);
}

/** Moves a tournament on, returning players to the queue when they're knocked out or it ends. */
function advanceTournament(s: AppState, t: Tournament, at: number) {
  const back = (players: Id[]) => backToQueue(s, players, at);
  progress(s, t, at, back, back);
  if (t.status === 'finished') fillCourts(s, at);
}

/** Puts players at the back of the queue, unless they are still in a game (they rejoin when it ends). */
function backToQueue(s: AppState, ids: Id[], at: number) {
  for (const id of ids) {
    if (isCheckedIn(s, id) && !s.presence.queue.includes(id) && !activeGameOf(s, id) && !tournamentOf(s, id)) {
      s.presence.queue.push(id);
      s.presence.queuedAt[id] = at;
    }
  }
}

function resolveResult(s: AppState, scoreA?: number, scoreB?: number, winner?: Side) {
  if (!s.settings.features.results) return { scoreA: undefined, scoreB: undefined, winner: undefined };
  if (scoreA != null || scoreB != null) {
    if (scoreA == null || scoreB == null) fail('Enter both scores, or neither.');
    const check = checkScore(scoreA!, scoreB!, s.settings.scoring);
    if (!check.ok) fail(check.error);
    return { scoreA, scoreB, winner: (check as { winner: Side }).winner };
  }
  if (!winner) fail('Choose the winning side.');
  return { scoreA: undefined, scoreB: undefined, winner };
}

function apply(s: AppState, a: Action): void {
  switch (a.type) {
    case 'ADD_MEMBER': {
      const name = normaliseName(a.name);
      if (!name) fail('Enter a name.');
      if (nameTaken(s, name)) fail(`${name} is already on the list.`);
      checkSkill(a.skill);
      s.members.push({ id: a.id, name, skill: a.skill, guest: !!a.guest, gender: a.gender, archived: false, createdAt: a.at });
      return;
    }
    case 'IMPORT_MEMBERS': {
      for (const m of a.members) {
        const name = normaliseName(m.name);
        if (!name || nameTaken(s, name)) continue; // skip blanks and people already listed
        const skill = m.skill != null && Number.isInteger(m.skill) && m.skill >= 1 && m.skill <= 5 ? m.skill : undefined;
        const gender = m.gender === 'male' || m.gender === 'female' ? m.gender : undefined;
        s.members.push({ id: m.id, name, skill, gender, guest: false, archived: false, createdAt: a.at });
      }
      return;
    }
    case 'UPDATE_MEMBER': {
      const m = s.members.find((x) => x.id === a.id) ?? fail('Member not found.');
      if (a.name !== undefined) {
        const name = normaliseName(a.name);
        if (!name) fail('Enter a name.');
        if (nameTaken(s, name, m.id)) fail(`${name} is already on the list.`);
        m.name = name;
      }
      if (a.skill !== undefined) {
        checkSkill(a.skill);
        m.skill = a.skill ?? undefined;
      }
      if (a.guest !== undefined) m.guest = a.guest;
      if (a.gender !== undefined) m.gender = a.gender ?? undefined;
      return;
    }
    case 'SET_ARCHIVED': {
      const m = s.members.find((x) => x.id === a.id) ?? fail('Member not found.');
      if (a.archived && isCheckedIn(s, m.id)) fail(`Check ${m.name} out first.`);
      if (!a.archived && nameTaken(s, m.name, m.id)) fail(`Someone called ${m.name} is already on the list.`);
      m.archived = a.archived;
      return;
    }
    case 'DELETE_MEMBER': {
      if (isCheckedIn(s, a.id)) fail('Check them out first.');
      if (s.games.some((g) => g.teamA.includes(a.id) || g.teamB.includes(a.id))) {
        fail('This player has game history. Archive them instead, to keep the stats.');
      }
      s.members = s.members.filter((m) => m.id !== a.id);
      return;
    }
    case 'START_SESSION': {
      if (s.currentSessionId) fail('A club night is already running.');
      s.sessions.push({ id: a.id, startedAt: a.at });
      s.currentSessionId = a.id;
      return;
    }
    case 'END_SESSION': {
      const session = s.sessions.find((x) => x.id === s.currentSessionId) ?? fail('No club night is running.');
      session.endedAt = a.at;
      for (const g of s.games) {
        if (g.status === 'waiting' || g.status === 'playing') {
          g.status = 'cancelled';
          g.endedAt = a.at;
        }
      }
      for (const v of s.attendance) if (v.sessionId === session.id && v.outAt === undefined) v.outAt = a.at;
      for (const c of s.courts) delete c.reservation;
      for (const t of s.tournaments) {
        if (t.status === 'running') {
          t.status = 'finished';
          t.endedEarly = true;
          t.finishedAt = a.at;
        }
      }
      s.currentSessionId = undefined;
      s.presence = { queue: [], resting: [], checkedInAt: {}, queuedAt: {} };
      return;
    }
    case 'CHECK_IN': {
      if (!s.currentSessionId) fail('Start the club night first.');
      const m = s.members.find((x) => x.id === a.memberId) ?? fail('Member not found.');
      if (m.archived) fail(`${m.name} is archived.`);
      if (isCheckedIn(s, m.id)) return;
      s.presence.checkedInAt[m.id] = a.at;
      s.attendance.push({ sessionId: s.currentSessionId!, memberId: m.id, inAt: a.at });
      s.presence.queue.push(m.id);
      s.presence.queuedAt[m.id] = a.at;
      return;
    }
    case 'CHECK_OUT': {
      if (!isCheckedIn(s, a.memberId)) return;
      if (activeGameOf(s, a.memberId)) fail('They are in a game. Finish or cancel it first.');
      const inTournament = tournamentOf(s, a.memberId);
      if (inTournament) fail(`They are still in the tournament (${inTournament.name}).`);
      removeFromQueue(s, [a.memberId]);
      s.presence.resting = s.presence.resting.filter((r) => r !== a.memberId);
      const reserved = reservationOf(s, a.memberId);
      if (reserved) reserved.reservation!.players = reserved.reservation!.players.filter((p) => p !== a.memberId);
      delete s.presence.checkedInAt[a.memberId];
      const visit = s.attendance.findLast((v) => v.memberId === a.memberId && v.outAt === undefined);
      if (visit) visit.outAt = a.at;
      return;
    }
    case 'SET_RESTING': {
      if (!isCheckedIn(s, a.memberId)) fail('They are not checked in.');
      const others = s.presence.resting.filter((r) => r !== a.memberId);
      s.presence.resting = a.resting ? [...others, a.memberId] : others;
      return;
    }
    case 'CREATE_GAME': {
      if (!s.currentSessionId) fail('Start the club night first.');
      if (a.mode === 'singles' && !s.settings.allowSingles) fail('Singles games are switched off. An admin can turn them on.');
      const blocked = pickBlockedReason(s);
      if (blocked) fail(blocked);
      const players = [...a.teamA, ...a.teamB];
      const need = playersNeeded(a.mode);
      if (players.length !== need || a.teamA.length !== need / 2) {
        fail(`A ${a.mode} game needs ${need / 2} player${need === 2 ? '' : 's'} on each side.`);
      }
      if (new Set(players).size !== players.length) fail('Each player can only be in the game once.');
      for (const p of players) {
        if (!s.presence.queue.includes(p)) fail('Everyone in the game must be waiting in the queue.');
        if (s.presence.resting.includes(p)) fail('A resting player cannot be picked.');
      }
      if (!a.override) {
        const picker = currentPicker(s);
        if (!picker || !players.includes(picker)) fail('The person at the front of the queue must be in the game.');
        const allowed = new Set(pickCandidates(s, picker));
        if (s.settings.pickWindowStrict && players.some((p) => p !== picker && !allowed.has(p))) {
          fail(`Players must come from the next ${s.settings.pickWindowSize} in the queue.`);
        }
      }
      // The picker is whoever was at the front of the queue (with an override, the first player listed).
      const front = currentPicker(s);
      const pickedBy = front && players.includes(front) ? front : a.teamA[0];
      removeFromQueue(s, players);
      s.games.push({
        id: a.id,
        sessionId: s.currentSessionId!,
        mode: a.mode,
        teamA: [...a.teamA],
        teamB: [...a.teamB],
        status: 'waiting',
        createdAt: a.at,
        pickedBy,
        ...(a.teamsPending && a.mode === 'doubles' ? { teamsPending: true } : {}),
      });
      fillCourts(s, a.at);
      return;
    }
    case 'RECORD_RESULT': {
      const g = findGame(s, a.gameId);
      if (g.tournamentId) fail('Record tournament results from the tournament match.');
      if (g.status !== 'playing') fail('Only a game on court can have a result recorded.');
      if (a.teamA || a.teamB) setTeams(g, a.teamA ?? [], a.teamB ?? []);
      else if (g.teamsPending && s.settings.features.results) fail('Choose who played together first.');
      Object.assign(g, resolveResult(s, a.scoreA, a.scoreB, a.winner));
      g.status = 'finished';
      g.endedAt = a.at;
      for (const p of requeueOrder(g)) {
        // Players booked onto a reserved court go there instead of back to the queue.
        if (isCheckedIn(s, p) && !s.presence.queue.includes(p) && !reservationOf(s, p) && !tournamentOf(s, p)) {
          s.presence.queue.push(p);
          s.presence.queuedAt[p] = a.at;
        }
      }
      fillCourts(s, a.at);
      return;
    }
    case 'EDIT_RESULT': {
      const g = findGame(s, a.gameId);
      if (g.status !== 'finished') fail('Only finished games can be corrected.');
      Object.assign(g, resolveResult(s, a.scoreA, a.scoreB, a.winner));
      return;
    }
    case 'CANCEL_GAME': {
      const g = findGame(s, a.gameId);
      if (g.tournamentId) fail('Tournament matches can’t be cancelled; end the tournament instead.');
      if (g.status !== 'waiting' && g.status !== 'playing') fail('That game has already ended.');
      g.status = 'cancelled';
      g.endedAt = a.at;
      g.courtId = undefined;
      const back = [...g.teamA, ...g.teamB].filter((p) => isCheckedIn(s, p) && !s.presence.queue.includes(p) && !reservationOf(s, p));
      s.presence.queue = [...back, ...s.presence.queue];
      for (const p of back) s.presence.queuedAt[p] = a.at;
      fillCourts(s, a.at);
      return;
    }
    case 'MOVE_WAITING': {
      const waiting = s.games.filter((g) => g.status === 'waiting');
      const i = waiting.findIndex((g) => g.id === a.gameId);
      const j = i + a.direction;
      if (i === -1 || j < 0 || j >= waiting.length) return;
      const ia = s.games.indexOf(waiting[i]);
      const ib = s.games.indexOf(waiting[j]);
      [s.games[ia], s.games[ib]] = [s.games[ib], s.games[ia]];
      return;
    }
    case 'UPDATE_SETTINGS': {
      const p = a.patch;
      if (p.prePick && (!Number.isInteger(p.prePick.maxWaiting) || p.prePick.maxWaiting < 1)) {
        fail('Allow at least 1 game in Next up.');
      }
      if (p.pickWindowSize != null && (!Number.isInteger(p.pickWindowSize) || p.pickWindowSize < 1)) {
        fail('The pick window must be at least 1.');
      }
      if (p.adminPin != null && !/^\d{0,8}$/.test(p.adminPin)) fail('The PIN must be up to 8 digits.');
      if (p.autoPick && !['random', 'balanced'].includes(p.autoPick.method)) fail('Auto-pick can be Random or Balanced.');
      if (p.autoPick?.until !== undefined && p.autoPick.until <= p.autoPick.from) fail('Auto-pick must run for some time.');
      if (p.scoring) {
        const { pointsToWin, winBy, cap } = p.scoring;
        if (pointsToWin < 1 || winBy < 1 || (cap !== 0 && cap < pointsToWin)) fail('Those scoring rules do not make sense.');
      }
      s.settings = {
        ...s.settings,
        ...p,
        scoring: { ...s.settings.scoring, ...p.scoring },
        callout: { ...s.settings.callout, ...p.callout },
        features: { ...s.settings.features, ...p.features },
        prePick: { ...s.settings.prePick, ...p.prePick },
        colours: { ...s.settings.colours, ...p.colours },
      };
      return;
    }
    case 'SET_COURT_LAYOUT': {
      const rows = Math.trunc(a.rows);
      const cols = Math.trunc(a.cols);
      if (rows < 1 || cols < 1 || rows > 10 || cols > 10) fail('The grid can be 1 to 10 rows and columns.');
      s.settings.courtRows = rows;
      s.settings.courtCols = cols;
      s.courts = a.fill ? buildCourts(rows, cols, s.courts) : s.courts.filter((c) => c.row < rows && c.col < cols);
      const ids = new Set(s.courts.map((c) => c.id));
      // Games on courts that no longer exist go back to the front of the waiting list.
      const displaced = s.games.filter((g) => g.status === 'playing' && !ids.has(g.courtId!));
      for (const g of displaced.reverse()) bumpToFrontOfWaiting(s, g);
      fillCourts(s, a.at);
      return;
    }
    case 'ADD_COURT': {
      // The space may be one past the last row or column, which grows the hall.
      const { courtRows, courtCols } = s.settings;
      if (a.row < 0 || a.col < 0 || a.row > courtRows || a.col > courtCols) fail('That space is outside the hall.');
      if (Math.max(courtRows, a.row + 1) > 10 || Math.max(courtCols, a.col + 1) > 10) fail('The hall can be at most 10 rows and 10 columns.');
      if (s.courts.some((c) => c.row === a.row && c.col === a.col)) fail('There is already a court there.');
      s.settings.courtRows = Math.max(courtRows, a.row + 1);
      s.settings.courtCols = Math.max(courtCols, a.col + 1);
      s.courts = sortCourts([...s.courts, newCourt(s.courts, a.row, a.col)]);
      fillCourts(s, a.at);
      return;
    }
    case 'RENUMBER_COURTS': {
      s.courts = sortCourts(s.courts);
      s.courts.forEach((c, i) => (c.name = `Court ${i + 1}`));
      return;
    }
    case 'REMOVE_COURT': {
      if (s.courts.length <= 1) fail('Keep at least one court.');
      const g = s.games.find((x) => x.status === 'playing' && x.courtId === a.courtId);
      if (g) bumpToFrontOfWaiting(s, g);
      s.courts = s.courts.filter((c) => c.id !== a.courtId);
      trimEmptyLines(s);
      fillCourts(s, a.at);
      return;
    }
    case 'PLACE_COURT': {
      const c = s.courts.find((x) => x.id === a.courtId) ?? fail('Court not found.');
      let { row, col } = a;
      let rows = s.settings.courtRows;
      let cols = s.settings.courtCols;
      if (row < -1 || col < -1 || row > rows || col > cols) fail('That space is outside the hall.');
      // Grow on the top or left: shift everything along by one.
      if (row === -1) {
        for (const x of s.courts) x.row += 1;
        rows += 1;
        row = 0;
      }
      if (col === -1) {
        for (const x of s.courts) x.col += 1;
        cols += 1;
        col = 0;
      }
      rows = Math.max(rows, row + 1);
      cols = Math.max(cols, col + 1);
      const other = s.courts.find((x) => x !== c && x.row === row && x.col === col);
      if (other) {
        other.row = c.row;
        other.col = c.col;
      }
      c.row = row;
      c.col = col;
      s.settings.courtRows = rows;
      s.settings.courtCols = cols;
      trimEmptyLines(s);
      if (s.settings.courtRows > 10 || s.settings.courtCols > 10) fail('The hall can be at most 10 rows and 10 columns.');
      return;
    }
    case 'MOVE_COURT': {
      const c = s.courts.find((x) => x.id === a.courtId) ?? fail('Court not found.');
      const { courtRows, courtCols } = s.settings;
      if (a.row < 0 || a.col < 0 || a.row >= courtRows || a.col >= courtCols) fail('That space is outside the hall.');
      const other = s.courts.find((x) => x.row === a.row && x.col === a.col);
      if (other) {
        other.row = c.row;
        other.col = c.col;
      }
      c.row = a.row;
      c.col = a.col;
      s.courts = sortCourts(s.courts);
      return;
    }
    case 'RESERVE_COURT': {
      const c = s.courts.find((x) => x.id === a.courtId) ?? fail('Court not found.');
      if (a.until !== undefined && a.until <= a.at) fail('The reservation must end in the future.');
      if (c.reservation) releaseReservation(s, c, a.at);
      // A game already on the court keeps playing; the court is held for the reservation once it ends.
      const g = s.games.find((x) => x.status === 'playing' && x.courtId === c.id);
      c.reservation = { label: normaliseName(a.label) || 'Team practice', from: a.at, until: a.until, players: [], afterGame: g?.id };
      setReservationPlayers(s, c, a.players ?? [], a.at);
      fillCourts(s, a.at);
      return;
    }
    case 'SET_RESERVATION_PLAYERS': {
      const c = s.courts.find((x) => x.id === a.courtId) ?? fail('Court not found.');
      if (!c.reservation) fail('That court is not reserved.');
      setReservationPlayers(s, c, a.players, a.at);
      return;
    }
    case 'START_TOURNAMENT': {
      if (!s.currentSessionId) fail('Start the club night first.');
      const n = a.tournament;
      const lengths = [n.bestOf, ...Object.values(n.roundBestOf ?? {})];
      if (lengths.some((x) => ![1, 3, 5].includes(x))) fail('Matches can be best of 1, 3 or 5.');
      if (s.tournaments.some((t) => t.status === 'running')) fail('A tournament is already running. End it first.');
      const name = normaliseName(n.name) || 'Tournament';
      const size = n.mode === 'doubles' ? 2 : 1;
      if (n.teams.length < 2) fail('A tournament needs at least two teams.');
      if (n.teams.some((team) => team.length !== size)) fail(n.mode === 'doubles' ? 'Every team needs two players.' : 'Singles: one player per entry.');
      const players = n.teams.flat();
      if (new Set(players).size !== players.length) fail('Each player can only be in one team.');
      for (const p of players) {
        const m = s.members.find((x) => x.id === p) ?? fail('Member not found.');
        if (!isCheckedIn(s, p)) fail(`${m.name} isn’t checked in.`);
        if (activeGameOf(s, p)) fail(`${m.name} is in a game. Let it finish first.`);
        if (reservationOf(s, p)) fail(`${m.name} is on a reserved court.`);
      }
      if (n.mode === 'singles' && !s.settings.allowSingles) fail('Singles games are switched off. An admin can turn them on.');
      const courts = n.courtIds.filter((id) => s.courts.some((c) => c.id === id && c.enabled));
      if (!courts.length) fail('Choose at least one open court.');
      const t: Tournament = {
        id: n.id,
        name,
        sessionId: s.currentSessionId!,
        format: n.format,
        mode: n.mode,
        matchLength: n.bestOf > 1 ? 'bestOf3' : 'single',
        bestOf: n.bestOf,
        roundBestOf: n.roundBestOf,
        pairing: n.pairing,
        courtIds: courts,
        entries: seedEntries(n.id, n.teams, playerStrength(s)),
        matches: [],
        rounds: 0,
        status: 'running',
        createdAt: a.at,
      };
      if (t.format === 'knockout') {
        t.rounds = knockoutRounds(t.entries.length);
        t.matches = buildKnockout(t);
      } else if (t.format === 'swiss') {
        t.rounds = Math.min(Math.max(1, n.rounds ?? suggestedSwissRounds(t.entries.length)), roundRobinRounds(t.entries.length));
        // A round robin is drawn in full up front; true Swiss rounds are drawn one at a time.
        t.matches = isRoundRobin(t, t.entries.length) ? buildAllRoundRobin(t) : buildSwissRound(t, 1);
      } else {
        // Groups, each playing Swiss rounds, then the top teams from each go into a knockout.
        const groupCount = Math.trunc(n.groupCount ?? 2);
        const advance = Math.trunc(n.advance ?? 2);
        if (groupCount < 2) fail('Choose at least two groups.');
        const smallest = Math.floor(t.entries.length / groupCount);
        if (smallest < 2) fail('Every group needs at least two teams.');
        if (advance < 1 || advance > smallest) fail(`Between 1 and ${smallest} can go through from each group.`);
        t.groups = buildGroups(t, groupCount);
        t.advance = advance;
        t.koRounds = knockoutRounds(groupCount * advance);
        t.rounds = Math.min(Math.max(1, n.rounds ?? roundRobinRounds(smallest)), Math.max(...t.groups.map((g) => roundRobinRounds(g.entryIds.length))));
        t.matches = t.groups.flatMap((g) => (isRoundRobin(t, g.entryIds.length) ? buildAllRoundRobin(t, g) : buildSwissRound(t, 1, g)));
        // The knockout is drawn up front with placeholders ("Winner of Group A"), filled in when the groups finish.
        t.matches.push(...buildGroupKnockout(t));
      }
      // Tournament players leave the pegboard queue until they're out or it ends.
      removeFromQueue(s, players);
      s.presence.resting = s.presence.resting.filter((p) => !players.includes(p));
      s.tournaments.push(t);
      advanceTournament(s, t, a.at);
      return;
    }
    case 'RECORD_TOURNAMENT_GAME': {
      const t = s.tournaments.find((x) => x.id === a.tournamentId) ?? fail('Tournament not found.');
      const m = t.matches.find((x) => x.id === a.matchId) ?? fail('Match not found.');
      if (t.status !== 'running' || m.status !== 'playing') fail('That match isn’t on court.');
      let winner = a.winner;
      if (a.scoreA != null || a.scoreB != null) {
        if (a.scoreA == null || a.scoreB == null) fail('Enter both scores, or neither.');
        const check = checkScore(a.scoreA!, a.scoreB!, s.settings.scoring);
        if (!check.ok) fail(check.error);
        winner = (check as { winner: Side }).winner;
      }
      if (!winner) fail('Choose the winning side.');
      const decided = recordMatchGame(t, m, { winner: winner!, scoreA: a.scoreA, scoreB: a.scoreB });
      if (decided) {
        const g = s.games.find((x) => x.id === m.gameId);
        if (g) {
          g.status = 'finished';
          g.endedAt = a.at;
          g.winner = m.winner;
          if (bestOf(t, m) === 1) {
            g.scoreA = a.scoreA;
            g.scoreB = a.scoreB;
          }
        }
        advanceTournament(s, t, a.at);
        fillCourts(s, a.at);
      }
      return;
    }
    case 'SET_TOURNAMENT_COURTS': {
      const t = s.tournaments.find((x) => x.id === a.tournamentId) ?? fail('Tournament not found.');
      if (t.status !== 'running') fail('That tournament has finished.');
      const courts = a.courtIds.filter((id) => s.courts.some((c) => c.id === id));
      if (!courts.length) fail('A tournament needs at least one court.');
      t.courtIds = courts;
      fillCourts(s, a.at); // freed courts go back to the pegboard; new ones take waiting matches
      return;
    }
    case 'SET_ROUND_LENGTH': {
      const t = s.tournaments.find((x) => x.id === a.tournamentId) ?? fail('Tournament not found.');
      if (![1, 3, 5].includes(a.bestOf)) fail('Matches can be best of 1, 3 or 5.');
      const round = t.matches.filter((m) => isKnockout(t, m) && m.round === a.round);
      if (!round.length) fail('That round isn’t part of the knockout.');
      if (round.some((m) => !m.bye && (m.status !== 'pending' || m.games.length))) fail('That round has already started.');
      t.roundBestOf = { ...t.roundBestOf, [a.round]: a.bestOf };
      return;
    }
    case 'END_TOURNAMENT': {
      const t = s.tournaments.find((x) => x.id === a.tournamentId) ?? fail('Tournament not found.');
      if (t.status !== 'running') return;
      for (const g of s.games) {
        if (g.tournamentId === t.id && g.status === 'playing') {
          g.status = 'cancelled';
          g.endedAt = a.at;
        }
      }
      t.status = 'finished';
      t.endedEarly = true;
      t.finishedAt = a.at;
      backToQueue(s, t.entries.flatMap((e) => e.players), a.at);
      fillCourts(s, a.at);
      return;
    }
    case 'RELEASE_COURT': {
      for (const c of s.courts) {
        if (!c.reservation) continue;
        const ended = c.reservation.until !== undefined && c.reservation.until <= a.at;
        if (c.id === a.courtId || (a.courtId === undefined && ended)) releaseReservation(s, c, a.at);
      }
      fillCourts(s, a.at);
      return;
    }
    case 'UPDATE_COURT': {
      const c = s.courts.find((x) => x.id === a.courtId) ?? fail('Court not found.');
      if (a.name !== undefined) c.name = normaliseName(a.name) || c.name;
      if (a.enabled !== undefined) {
        c.enabled = a.enabled;
        const g = s.games.find((x) => x.status === 'playing' && x.courtId === c.id);
        if (!c.enabled && g) bumpToFrontOfWaiting(s, g);
      }
      fillCourts(s, a.at);
      return;
    }
  }
}

/** Applies an action and returns the new state. Throws DomainError if the action breaks a rule. */
export function reduce(state: AppState, action: Action): AppState {
  const draft = structuredClone(state);
  apply(draft, action);
  return draft;
}
