// Friendly wrappers around dispatch. They add ids and timestamps so that the
// reducer itself stays deterministic.
import type { NewTournament } from '../domain/tournament';
import type { Gender, Id, Mode, Settings, Side } from '../domain/types';
import { dispatch, getData } from './store';

const newId = () => crypto.randomUUID();
const now = () => Date.now();

export function startNight(): boolean {
  if (getData().currentSessionId) return true;
  return dispatch({ type: 'START_SESSION', id: newId(), at: now() });
}

export const endNight = () => dispatch({ type: 'END_SESSION', at: now() });

/** Marks a player as attending, starting the club night if it hasn't been started. */
export function checkIn(memberId: Id): boolean {
  return startNight() && dispatch({ type: 'CHECK_IN', memberId, at: now() });
}

export const checkOut = (memberId: Id) => dispatch({ type: 'CHECK_OUT', memberId, at: now() });
export const setResting = (memberId: Id, resting: boolean) => dispatch({ type: 'SET_RESTING', memberId, resting });

export function addMember(name: string, opts: { skill?: number; guest?: boolean; gender?: Gender } = {}): Id | undefined {
  const id = newId();
  return dispatch({ type: 'ADD_MEMBER', id, name, ...opts, at: now() }) ? id : undefined;
}

/** Adds a guest and checks them straight in. */
export function addGuest(name: string, gender?: Gender): boolean {
  const id = addMember(name, { guest: true, gender });
  return !!id && checkIn(id);
}

export function importMembers(list: { name: string; skill?: number; gender?: Gender }[]): number {
  const before = getData().members.length;
  dispatch({ type: 'IMPORT_MEMBERS', members: list.map((m) => ({ ...m, id: newId() })), at: now() });
  return getData().members.length - before;
}

export const updateMember = (id: Id, patch: { name?: string; skill?: number | null; guest?: boolean; gender?: Gender | null }) =>
  dispatch({ type: 'UPDATE_MEMBER', id, ...patch });
export const setArchived = (id: Id, archived: boolean) => dispatch({ type: 'SET_ARCHIVED', id, archived });
export const deleteMember = (id: Id) => dispatch({ type: 'DELETE_MEMBER', id });

/** Makes a game. Returns its id, or undefined if a rule stopped it. */
export function createGame(mode: Mode, teamA: Id[], teamB: Id[], opts: { override?: boolean; teamsPending?: boolean } = {}): Id | undefined {
  const id = newId();
  return dispatch({ type: 'CREATE_GAME', id, mode, teamA, teamB, ...opts, at: now() }) ? id : undefined;
}

export const recordResult = (gameId: Id, r: { scoreA?: number; scoreB?: number; winner?: Side; teamA?: Id[]; teamB?: Id[] }) =>
  dispatch({ type: 'RECORD_RESULT', gameId, ...r, at: now() });
export const editResult = (gameId: Id, r: { scoreA?: number; scoreB?: number; winner?: Side }) =>
  dispatch({ type: 'EDIT_RESULT', gameId, ...r });
export const cancelGame = (gameId: Id) => dispatch({ type: 'CANCEL_GAME', gameId, at: now() });
export const moveWaiting = (gameId: Id, direction: -1 | 1) => dispatch({ type: 'MOVE_WAITING', gameId, direction });

export const updateSettings = (patch: Partial<Omit<Settings, 'courtRows' | 'courtCols'>>) =>
  dispatch({ type: 'UPDATE_SETTINGS', patch });
export const setCourtLayout = (rows: number, cols: number, fill = false) =>
  dispatch({ type: 'SET_COURT_LAYOUT', rows, cols, fill, at: now() });
export const addCourt = (row: number, col: number) => dispatch({ type: 'ADD_COURT', row, col, at: now() });
export const reserveCourt = (courtId: Id, label: string, minutes?: number, players: Id[] = []) =>
  dispatch({ type: 'RESERVE_COURT', courtId, label, players, until: minutes ? now() + minutes * 60000 : undefined, at: now() });
export const setReservationPlayers = (courtId: Id, players: Id[]) =>
  dispatch({ type: 'SET_RESERVATION_PLAYERS', courtId, players, at: now() });
export const releaseCourt = (courtId?: Id) => dispatch({ type: 'RELEASE_COURT', courtId, at: now() });
export const renumberCourts = () => dispatch({ type: 'RENUMBER_COURTS' });
export const removeCourt = (courtId: Id) => dispatch({ type: 'REMOVE_COURT', courtId, at: now() });
export const placeCourt = (courtId: Id, row: number, col: number) => dispatch({ type: 'PLACE_COURT', courtId, row, col });
export const moveCourt = (courtId: Id, row: number, col: number) => dispatch({ type: 'MOVE_COURT', courtId, row, col });
export const updateCourt = (courtId: Id, patch: { name?: string; enabled?: boolean }) =>
  dispatch({ type: 'UPDATE_COURT', courtId, ...patch, at: now() });

// ---------- Tournaments ----------
export const startTournament = (tournament: Omit<NewTournament, 'id'>) =>
  dispatch({ type: 'START_TOURNAMENT', tournament: { ...tournament, id: newId() }, at: now() });
export const recordTournamentGame = (tournamentId: Id, matchId: Id, r: { winner?: Side; scoreA?: number; scoreB?: number }) =>
  dispatch({ type: 'RECORD_TOURNAMENT_GAME', tournamentId, matchId, ...r, at: now() });
export const setTournamentCourts = (tournamentId: Id, courtIds: Id[]) =>
  dispatch({ type: 'SET_TOURNAMENT_COURTS', tournamentId, courtIds, at: now() });
export const setRoundLength = (tournamentId: Id, round: number, bestOf: number) =>
  dispatch({ type: 'SET_ROUND_LENGTH', tournamentId, round, bestOf });
export const endTournament = (tournamentId: Id) => dispatch({ type: 'END_TOURNAMENT', tournamentId, at: now() });
