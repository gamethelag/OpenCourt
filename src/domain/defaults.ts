import { BADMINTON_RULES } from './scoring';
import type { AppState, Court, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  gameMode: 'pegboard',
  mode: 'doubles',
  allowSingles: false,
  pickMode: 'pick',
  pickWindowEnabled: true,
  pickWindowSize: 8,
  pickWindowStrict: false,
  genderBalance: true,
  prePick: { enabled: true, maxWaiting: 3 },
  autoBalance: true,
  pairsOnCourt: false,
  courtRows: 3,
  courtCols: 2,
  scoring: { ...BADMINTON_RULES },
  callout: { chime: true, voice: true, bannerSeconds: 12 },
  features: { results: true, points: false, ratings: true, stats: false },
  showCourts: true,
  askReservationLength: false,
  slotMinutes: 40,
  colours: { enabled: true, maleMember: '#2f6fdb', maleGuest: '#f2c318', femaleMember: '#e2372c', femaleGuest: '#2e9e4f' },
  adminPin: '',
};

/** Courts in reading order: left to right, top to bottom. */
export function sortCourts(courts: Court[]): Court[] {
  return [...courts].sort((a, b) => a.row - b.row || a.col - b.col);
}

/** A new court for a grid space, with an unused id and the lowest unused "Court N" name. */
export function newCourt(existing: Court[], row: number, col: number): Court {
  const ids = new Set(existing.map((c) => c.id));
  let id = `court-${row}-${col}`;
  for (let k = 2; ids.has(id); k++) id = `court-${row}-${col}-${k}`;
  const names = new Set(existing.map((c) => c.name.toLowerCase()));
  let n = 1;
  while (names.has(`court ${n}`)) n++;
  return { id, name: `Court ${n}`, row, col, enabled: true };
}

/**
 * Fills every empty space in a rows × cols grid with a court. Existing courts
 * inside the grid are kept; courts outside it are dropped.
 */
export function buildCourts(rows: number, cols: number, existing: Court[] = []): Court[] {
  const courts = existing.filter((c) => c.row < rows && c.col < cols);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (!courts.some((c) => c.row === row && c.col === col)) courts.push(newCourt(courts, row, col));
    }
  }
  return sortCourts(courts);
}

export function initialState(): AppState {
  return {
    version: 1,
    members: [],
    courts: buildCourts(DEFAULT_SETTINGS.courtRows, DEFAULT_SETTINGS.courtCols),
    games: [],
    sessions: [],
    attendance: [],
    tournaments: [],
    currentSessionId: undefined,
    presence: { queue: [], resting: [], checkedInAt: {}, queuedAt: {} },
    settings: DEFAULT_SETTINGS,
  };
}
