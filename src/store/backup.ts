import { buildCourts, DEFAULT_SETTINGS, initialState } from '../domain/defaults';
import type { AppState, Gender } from '../domain/types';

/**
 * Fills in anything missing from saved or imported data, so older saves and
 * backups keep working when new settings are added.
 */
export function normaliseState(raw: unknown): AppState {
  if (!raw || typeof raw !== 'object') throw new Error('Not an OpenCourt save.');
  const r = raw as Partial<AppState>;
  if (!Array.isArray(r.members) || !Array.isArray(r.games)) throw new Error('Not an OpenCourt save.');
  const base = initialState();
  const s = r.settings ?? DEFAULT_SETTINGS;
  const settings = {
    ...DEFAULT_SETTINGS,
    ...s,
    scoring: { ...DEFAULT_SETTINGS.scoring, ...s.scoring },
    callout: { ...DEFAULT_SETTINGS.callout, ...s.callout },
    features: { ...DEFAULT_SETTINGS.features, ...s.features },
    prePick: { ...DEFAULT_SETTINGS.prePick, ...s.prePick },
    colours: { ...DEFAULT_SETTINGS.colours, ...s.colours },
  };
  return {
    ...base,
    ...r,
    version: 1,
    members: r.members.map((m) => ({ ...m, guest: m.guest ?? false, archived: m.archived ?? false })),
    courts: r.courts?.length
      ? r.courts.map((c) => (c.reservation ? { ...c, reservation: { ...c.reservation, players: c.reservation.players ?? [] } } : c))
      : buildCourts(settings.courtRows, settings.courtCols),
    sessions: r.sessions ?? [],
    attendance: r.attendance ?? [],
    tournaments: r.tournaments ?? [],
    presence: { ...base.presence, ...r.presence },
    settings,
  };
}

interface BackupFile {
  app: 'OpenCourt';
  exportedAt: string;
  state: AppState;
}

export function downloadBackup(state: AppState) {
  const file: BackupFile = { app: 'OpenCourt', exportedAt: new Date().toISOString(), state };
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `opencourt-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readBackup(file: File): Promise<AppState> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('That file is not a valid backup.');
  }
  const p = parsed as Partial<BackupFile>;
  if (p.app !== 'OpenCourt' || !p.state) throw new Error('That file is not an OpenCourt backup.');
  return normaliseState(p.state);
}

/**
 * Parses a pasted list or CSV of players. One player per line, name first.
 * Other columns (comma, tab or semicolon) may give a skill from 1 to 5 and/or
 * M/F (male, female, man, woman). A header line starting with "name" is ignored.
 */
export function parsePlayerList(text: string): { name: string; skill?: number; gender?: Gender }[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/[,\t;]/).map((c) => c.trim().replace(/^"(.*)"$/, '$1')))
    .filter(([name], i) => name && !(i === 0 && /^name$/i.test(name)))
    .map(([name, ...rest]) => {
      let skill: number | undefined;
      let gender: Gender | undefined;
      for (const cell of rest) {
        const n = Number(cell);
        if (cell !== '' && Number.isInteger(n) && n >= 1 && n <= 5) skill = n;
        else if (/^(m|male|man|men)$/i.test(cell)) gender = 'male';
        else if (/^(f|female|woman|women)$/i.test(cell)) gender = 'female';
      }
      return { name, skill, gender };
    });
}
