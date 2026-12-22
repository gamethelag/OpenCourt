// Core data model for OpenCourt. Everything here is plain JSON so it can be
// saved to the browser, exported as a backup, or (later) synced between devices.

export type Id = string;

export type Mode = 'singles' | 'doubles';

export type Gender = 'male' | 'female';

/**
 * How games are made:
 * - pick: the front of the queue chooses players from the pick window
 * - random: the front of the queue plus random players from the window
 * - balanced: the front of the queue plus the players from the window who make the most even game
 */
export type PickMode = 'pick' | 'random' | 'balanced';

/** What kind of evening is running: the everyday pegboard, or a tournament (planned). */
export type GameMode = 'pegboard' | 'tournament';

export interface Member {
  id: Id;
  name: string;
  /** Optional skill rating, 1 (beginner) to 5 (strongest). */
  skill?: number;
  /** Added at the door as a guest rather than a club member. */
  guest: boolean;
  /** Used only for the board's player colours. Optional. */
  gender?: Gender;
  archived: boolean;
  createdAt: number;
}

/** One club night. */
export interface Session {
  id: Id;
  startedAt: number;
  endedAt?: number;
}

export interface Court {
  id: Id;
  name: string;
  row: number;
  col: number;
  enabled: boolean;
  /** Taken out of the rotation for a while, e.g. for team practice. */
  reservation?: Reservation;
}

export interface Reservation {
  label: string;
  from: number;
  /** When it ends by itself; undefined = until released. */
  until?: number;
  /**
   * Reserved while a game was on the court: that game finishes first, and the
   * reservation (and its clock, if timed) starts when it ends.
   */
  afterGame?: Id;
  /** Players using the court (not necessarily all at once). They are out of the queue until it ends. */
  players: Id[];
}

export type GameStatus = 'waiting' | 'playing' | 'finished' | 'cancelled';
export type Side = 'A' | 'B';

export interface Game {
  id: Id;
  sessionId: Id;
  mode: Mode;
  teamA: Id[];
  teamB: Id[];
  status: GameStatus;
  courtId?: Id;
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  scoreA?: number;
  scoreB?: number;
  winner?: Side;
  /** Who picked the game: the person at the front of the queue when it was made. */
  pickedBy?: Id;
  /**
   * Doubles pairs not decided yet: players sort out partners on court and the
   * pairs are logged with the result. Until then teamA/teamB are provisional.
   */
  teamsPending?: boolean;
  /** Set for games that belong to a tournament (tournament mode, planned). */
  tournamentId?: Id;
}

/** One visit: a player checking in to a club night, and when they left. Kept permanently. */
export interface Attendance {
  sessionId: Id;
  memberId: Id;
  inAt: number;
  /** When they signed out, or when the night ended if they never did. */
  outAt?: number;
}

/** Who is at the club tonight. Only meaningful while a session is open. */
export interface Presence {
  /** Idle players in queue order. Players on court or waiting for a court are not in it. */
  queue: Id[];
  /** Players sitting out: they keep their place but are skipped for picking. */
  resting: Id[];
  /** Check-in time for everyone currently checked in (keys = checked-in members). */
  checkedInAt: Record<Id, number>;
  /** When each player joined their current spot in the queue. */
  queuedAt: Record<Id, number>;
}

export interface ScoringRules {
  pointsToWin: number;
  winBy: number;
  /** Score at which the game ends regardless of lead. 0 = no cap. */
  cap: number;
  /** When false, any score is accepted (for other sports or timed games). */
  strict: boolean;
}

export interface AutoPick {
  method: 'random' | 'balanced';
  from: number;
  /** When it switches itself off; absent = until an admin turns it off. */
  until?: number;
}

export interface Settings {
  gameMode: GameMode;
  /** Format: singles or doubles. Only used when singles are allowed. */
  mode: Mode;
  /** Singles games are only possible when an admin switches this on. */
  allowSingles: boolean;
  pickMode: PickMode;
  pickWindowEnabled: boolean;
  pickWindowSize: number;
  /**
   * Strict: only players inside the pick window can be chosen. Otherwise the
   * window is a priority: those players come first, but anyone waiting can be picked.
   */
  pickWindowStrict: boolean;
  /**
   * Gender-balanced games: Random only makes all-male, all-female or mixed v mixed
   * games, and Random and Balanced pair two male and two female players as mixed.
   */
  genderBalance: boolean;
  /**
   * Pre-picking: making the next games while every court is busy, so they are
   * ready to go on as soon as a court frees up.
   */
  prePick: {
    enabled: boolean;
    /** Most games allowed to wait in Next up at once. */
    maxWaiting: number;
  };
  autoBalance: boolean;
  /**
   * Auto-pick: games are made automatically (Random or Balanced) whenever a court
   * comes free, until `until` (a time) or until an admin turns it off (no `until`).
   */
  autoPick?: AutoPick;
  /** Default for doubles: decide pairs on court and log them with the result. */
  pairsOnCourt: boolean;
  courtRows: number;
  courtCols: number;
  scoring: ScoringRules;
  callout: {
    chime: boolean;
    voice: boolean;
    bannerSeconds: number;
  };
  /** Club-level switches, set from the admin panel. */
  features: {
    /** Record scores and winners when a game ends. Off = ending a game just frees the court. */
    results: boolean;
    /** After tapping the winners, also ask for the points score. */
    points: boolean;
    /** Elo ratings from wins and losses; used for rankings and for balancing games. */
    ratings: boolean;
    /** Show the stats and rankings page. */
    stats: boolean;
  };
  /** Ask for a length when reserving a court. Off: reservations last until released. */
  askReservationLength: boolean;
  /** The hall's booking slot length in minutes; reservation lengths are offered in whole slots. */
  slotMinutes: number;
  /** Hide court numbers: show games on court as one list, and call players to "the next free court". */
  showCourts: boolean;
  /** Player colours on the board, like coloured pegs: by gender and member/guest. */
  colours: {
    enabled: boolean;
    maleMember: string;
    maleGuest: string;
    femaleMember: string;
    femaleGuest: string;
  };
  /** Optional PIN that locks the admin pages. A convenience lock, not security. */
  adminPin: string;
}

// ---------- Tournaments ----------

/** Knockout, Swiss, or groups (Swiss within each) whose top teams go through to a knockout. */
export type TournamentFormat = 'knockout' | 'swiss' | 'groups';
/** How doubles partnerships are formed: at random, balanced (strongest with weakest), or chosen by hand. */
export type PairingMethod = 'random' | 'balanced' | 'choice';
export type MatchLength = 'single' | 'bestOf3';

/** A team in a tournament: one player (singles) or a pair (doubles). */
export interface TournamentEntry {
  id: Id;
  players: Id[];
  /** 1 = top seed. */
  seed: number;
}

export interface TournamentGameResult {
  winner: Side;
  scoreA?: number;
  scoreB?: number;
}

/** A finishing place in a group, e.g. { groupId: 'gA', place: 1 } = winner of Group A. */
export interface GroupPlace {
  groupId: Id;
  place: number;
}

export interface TournamentGroup {
  id: Id;
  name: string;
  entryIds: Id[];
}

export interface TournamentMatch {
  id: Id;
  /** Groups format: the group stage or the knockout that follows. */
  stage?: 'group' | 'knockout';
  groupId?: Id;
  round: number;
  /** Position within the round (knockout: bracket order). */
  slot: number;
  entryA?: Id;
  entryB?: Id;
  /** Knockout: where each side comes from, until it's known. */
  fromA?: Id;
  fromB?: Id;
  /** Knockout after groups: which group place fills each side ("Winner of Group A"), until the groups finish. */
  placeA?: GroupPlace;
  placeB?: GroupPlace;
  /** A bye: entryA goes through without playing. */
  bye?: boolean;
  status: 'pending' | 'playing' | 'done';
  games: TournamentGameResult[];
  winner?: Side;
  /** The board game for this match while it is on court. */
  gameId?: Id;
}

export interface Tournament {
  id: Id;
  name: string;
  sessionId: Id;
  format: TournamentFormat;
  mode: Mode;
  /** Older saves: one game or best of three. Newer tournaments use bestOf / roundBestOf. */
  matchLength: MatchLength;
  /** Games per match (1, 3 or 5) for the group/Swiss stage, and for knockout rounds not set below. */
  bestOf?: number;
  /** Knockout: games per match for each round (round number → 1, 3 or 5). */
  roundBestOf?: Record<number, number>;
  pairing: PairingMethod;
  courtIds: Id[];
  entries: TournamentEntry[];
  matches: TournamentMatch[];
  /** Total rounds: knockout from the draw size; Swiss (and each group) as chosen. */
  rounds: number;
  /** Groups format: the groups, how many from each go through, and the knockout's rounds. */
  groups?: TournamentGroup[];
  advance?: number;
  koRounds?: number;
  status: 'running' | 'finished';
  /** Ended before it was played out (no winners). */
  endedEarly?: boolean;
  createdAt: number;
  finishedAt?: number;
}

export interface AppState {
  version: 1;
  members: Member[];
  courts: Court[];
  games: Game[];
  sessions: Session[];
  attendance: Attendance[];
  tournaments: Tournament[];
  currentSessionId?: Id;
  presence: Presence;
  settings: Settings;
}

/** Thrown by the reducer when an action breaks a rule. The message is shown to the user. */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}
