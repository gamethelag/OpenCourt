import { useCallout } from '../callout/calloutQueue';
import { randomGame } from '../domain/matchmaking';
import { defaultMode } from '../domain/queue';
import { cancelGame, createGame } from '../store/actions';
import { getData } from '../store/store';
import { toast } from './Toast';

/**
 * Random mode in one tap: makes the game straight away and offers Undo.
 * Returns false if no game could be made, so the caller can open the dialog
 * (which explains why and offers "Choose players myself").
 */
export function quickRandomGame(): boolean {
  const data = getData();
  const mode = defaultMode(data);
  const r = randomGame(data, mode);
  if (!r.ok) return false;
  const id = createGame(mode, r.game.teamA, r.game.teamB, { teamsPending: mode === 'doubles' && data.settings.pairsOnCourt });
  if (!id) return false;
  const after = getData();
  const game = after.games.find((g) => g.id === id)!;
  const name = (p: string) => after.members.find((m) => m.id === p)?.name ?? '';
  const who = [...game.teamA, ...game.teamB].map(name).join(', ');
  toast(game.status === 'playing' ? `Game on: ${who}` : `Added to Next up: ${who}`, {
    label: 'Undo',
    run: () => {
      cancelGame(id);
      // Take down its call-out if it is still on screen.
      if (useCallout.getState().current?.gameId === id) useCallout.getState().dismiss();
    },
  });
  return true;
}
