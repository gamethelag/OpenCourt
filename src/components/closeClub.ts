import { endNight } from '../store/actions';
import { getData, showError } from '../store/store';
import { askConfirm, askPin } from './prompts';
import { toast } from './Toast';

/**
 * Closes the club for the evening: cancels games still on court or waiting,
 * signs everyone out (their leaving time is logged) and ends the club night.
 * Asks for the admin PIN first if one is set.
 */
export async function closeClub() {
  const data = getData();
  if (!data.currentSessionId) return;
  if (data.settings.adminPin) {
    const pin = await askPin('Admin PIN to close the club');
    if (pin === undefined) return;
    if (pin !== data.settings.adminPin) return showError('Wrong PIN.');
  }
  const attending = Object.keys(data.presence.checkedInAt).length;
  const active = data.games.filter((g) => g.status === 'playing' || g.status === 'waiting').length;
  const ok = await askConfirm({
    title: 'Close the club for tonight?',
    message:
      `Everyone still here (${attending}) is signed out` +
      (active ? `, and ${active} game${active === 1 ? '' : 's'} on court or waiting ${active === 1 ? 'is' : 'are'} cancelled without a result.` : '.'),
    confirmLabel: 'Close the club',
    danger: true,
  });
  if (ok && endNight()) toast('Club closed. See you next time.');
}
