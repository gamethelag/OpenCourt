import type { Id } from '../domain/types';
import { activeGameOf, isCheckedIn } from '../domain/queue';
import { releaseCourt, reserveCourt, setReservationPlayers } from '../store/actions';
import { getData, showError } from '../store/store';
import { tagStyle } from './controls';
import { askChoice, askPin, askPlayers, askText, type PlayerOption } from './prompts';
import { toast } from './Toast';

async function adminCheck(): Promise<boolean> {
  const pin = getData().settings.adminPin;
  if (!pin) return true;
  const typed = await askPin('Admin PIN');
  if (typed === undefined) return false;
  if (typed !== pin) {
    showError('Wrong PIN.');
    return false;
  }
  return true;
}

/** Takes a court out of the rotation, e.g. for an hour of team practice. */
export async function reserveFlow(courtId: Id) {
  const court = getData().courts.find((c) => c.id === courtId);
  if (!court || !(await adminCheck())) return;
  const busy = getData().games.some((g) => g.status === 'playing' && g.courtId === courtId);
  const label = await askText({
    title: busy ? `Reserve ${court.name} after this game, for…` : `Reserve ${court.name} for…`,
    initial: 'Team practice',
    confirmLabel: 'Next',
  });
  if (!label) return;
  // Reservations last until released, unless the club has asked to set a length.
  let length: string | undefined = '0';
  if (getData().settings.askReservationLength) {
    length = await askChoice({
      title: 'For how long?',
      message: busy
        ? `${court.name} is held once its game ends, and the time starts then.`
        : `${court.name} is taken out of the rotation.`,
      options: [
        { value: '0', label: 'Until released' },
        ...[1, 2, 3, 4].map((n) => {
          const minutes = n * getData().settings.slotMinutes;
          return { value: String(minutes), label: `${n} slot${n === 1 ? '' : 's'} (${duration(minutes)})` };
        }),
      ],
    });
    if (length === undefined) return;
  }
  const players = await choosePlayers(courtId, `Who's on ${court.name}?`, []);
  if (players === undefined) return;
  if (reserveCourt(courtId, label, Number(length) || undefined, players)) toast(`${court.name} reserved: ${label.trim()}.`);
}

/** Changes who is on a reserved court. */
export async function editReservationPlayers(courtId: Id) {
  const court = getData().courts.find((c) => c.id === courtId);
  if (!court?.reservation || !(await adminCheck())) return;
  const players = await choosePlayers(courtId, `Who's on ${court.name}?`, court.reservation.players);
  if (players !== undefined && setReservationPlayers(courtId, players)) toast(`${court.name} updated.`);
}

function choosePlayers(courtId: Id, title: string, initial: Id[]) {
  const data = getData();
  const onOtherCourt = new Set(data.courts.filter((c) => c.id !== courtId).flatMap((c) => c.reservation?.players ?? []));
  const opt = (id: Id, note?: string): PlayerOption => ({
    id,
    label: data.members.find((m) => m.id === id)?.name ?? '',
    note: note ?? (activeGameOf(data, id) ? 'in a game: joins after it' : undefined),
    style: tagStyle(data, id),
  });
  // One alphabetical list, so people are easy to find: everyone already on this court,
  // waiting in the queue or in a game, plus members who haven't arrived yet (marked as such).
  const inGames = data.games.filter((g) => g.status === 'playing' || g.status === 'waiting').flatMap((g) => [...g.teamA, ...g.teamB]);
  const here = [...new Set([...initial, ...data.presence.queue, ...inGames])].map((id) => opt(id));
  const later = data.members
    .filter((m) => !m.archived && !isCheckedIn(data, m.id) && !initial.includes(m.id))
    .map((m) => opt(m.id, 'not here yet'));
  const candidates = [...here, ...later]
    .filter((c) => !onOtherCourt.has(c.id))
    .sort((a, b) => a.label.localeCompare(b.label));
  return askPlayers({
    title,
    message:
      'They leave the queue until the reservation ends. Anyone in a game finishes it first, then comes here instead of rejoining the queue. Anyone not here yet is checked in. You can leave this empty.',
    candidates,
    initial,
  });
}

export async function releaseFlow(courtId: Id) {
  const court = getData().courts.find((c) => c.id === courtId);
  if (!court || !(await adminCheck())) return;
  if (releaseCourt(courtId)) toast(`${court.name} is back in the rotation.`);
}

/** 40 → "40 min", 80 → "1 h 20", 120 → "2 h". */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

export const timeOfDay = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
