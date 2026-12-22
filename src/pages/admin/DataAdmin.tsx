import { askConfirm } from '../../components/prompts';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/Toast';
import { initialState } from '../../domain/defaults';
import { useData } from '../../hooks/hooks';
import { closeClub } from '../../components/closeClub';
import { importMembers, startNight } from '../../store/actions';
import { downloadBackup, readBackup } from '../../store/backup';
import { showError, useStore } from '../../store/store';

const DEMO_NAMES =
  'Alex Morgan, Priya Shah, Tom Baker, Mei Chen, Jordan Lee, Sophie Turner, Ravi Patel, Hannah Scott, Liam Walsh, Aisha Khan, Ben Carter, Chloe Evans, Dan Hughes, Ella Brooks, Finn O’Neill, Grace Kim, Harry Wood, Isla Reid, Jack Ward, Kate Price, Leo Grant, Maya Singh, Noah Bell, Olivia Fox, Sam Taylor, Tara Moss, Umar Ali, Zoe Hart, Ollie Dean, Nina Rose';

export function DataAdmin() {
  const data = useData();
  const session = data.sessions.find((s) => s.id === data.currentSessionId);
  const attending = Object.keys(data.presence.checkedInAt).length;


  const restore = async (file?: File) => {
    if (!file) return;
    try {
      const state = await readBackup(file);
      const ok = await askConfirm({
        title: 'Replace everything with this backup?',
        message: `It has ${state.members.length} members and ${state.games.length} games. Everything on this device now is replaced.`,
        confirmLabel: 'Restore backup',
        danger: true,
      });
      if (ok) {
        useStore.getState().replaceAll(state);
        toast('Backup restored.');
      }
    } catch (e) {
      showError((e as Error).message);
    }
  };

  const simulate = async () => {
    const ok = await askConfirm({
      title: 'Replace everything with a simulated night?',
      message: 'All members, games, attendance and settings on this device are replaced with made-up data. Download a backup first if you need to keep anything.',
      confirmLabel: 'Simulate a club night',
      danger: true,
    });
    if (!ok) return;
    const { simulateNight } = await import('../../dev/simulateNight');
    const seed = Math.floor(Math.random() * 1e9);
    useStore.getState().replaceAll(simulateNight(seed).state);
    toast('Simulated club night loaded. See Admin → Attendance, or switch on the Rankings page in Club settings.');
  };

  const reset = async () => {
    const ok = await askConfirm({
      title: 'Delete all data?',
      message: 'Every member, game and setting on this device is deleted. Download a backup first if you might need it.',
      confirmLabel: 'Delete everything',
      danger: true,
    });
    if (ok) {
      useStore.getState().replaceAll(initialState());
      toast('All data deleted.');
    }
  };

  return (
    <div className="settings-grid">
      <section className="card">
        <h2>Club night</h2>
        {session ? (
          <>
            <p>
              Started at {new Date(session.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {attending} attending
            </p>
            <button className="btn btn-lg btn-danger" onClick={closeClub}>Close the club</button>
          </>
        ) : (
          <>
            <p>No club night running. It starts automatically when the first player taps “Attending”.</p>
            <button className="btn btn-lg" onClick={() => startNight() && toast('Club night started.')}>Start club night</button>
          </>
        )}
      </section>

      <section className="card">
        <h2>Backups</h2>
        <p className="muted">
          Everything is stored in this browser on this device only. Download a backup now and then, and before clearing the
          browser or moving to another device.
        </p>
        <div className="row">
          <button className="btn btn-lg" onClick={() => downloadBackup(data)}><Icon name="download" /> Download backup</button>
          <label className="btn btn-lg">
            <Icon name="upload" /> Restore backup
            <input type="file" accept=".json,application/json" hidden onChange={(e) => restore(e.target.files?.[0])} />
          </label>
        </div>
      </section>

      <section className="card">
        <h2>Try it out</h2>
        <p className="muted">
          See how OpenCourt works with made-up players. A simulated club night replaces everything on this device with
          45 players (35 members, 10 guests) and a whole evening of games, 18:55 to 22:00 today.
        </p>
        <div className="row">
          <button
            className="btn"
            onClick={() => {
              const n = importMembers(DEMO_NAMES.split(', ').map((name) => ({ name, skill: 1 + Math.floor(Math.random() * 5) })));
              toast(`${n} demo players added.`);
            }}
          >
            Add demo players
          </button>
          <button className="btn" onClick={simulate}>
            Simulate a club night
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Danger zone</h2>
        <button className="btn btn-danger" onClick={reset}>Delete all data</button>
      </section>
    </div>
  );
}
