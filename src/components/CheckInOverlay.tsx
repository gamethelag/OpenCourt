import { useMemo, useState } from 'react';
import { Icon } from './Icon';
import { activeGameOf, isCheckedIn } from '../domain/queue';
import type { Id } from '../domain/types';
import { useData } from '../hooks/hooks';
import { addGuest, checkIn, checkOut } from '../store/actions';
import { Chip, nameOf } from './controls';
import type { Gender } from '../domain/types';
import { Modal } from './Modal';
import { askChoice, askText } from './prompts';
import { toast } from './Toast';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/**
 * Full-screen list of members. Arriving: tap your name, then "Attending".
 * Leaving: only people here tonight are listed; tap your name to sign out.
 */
export function CheckInOverlay({ mode, onClose }: { mode: 'arrive' | 'leave'; onClose: () => void }) {
  const data = useData();
  const [letter, setLetter] = useState<string>();
  const [selected, setSelected] = useState<Id>();

  const members = useMemo(
    () =>
      data.members
        .filter((m) => !m.archived && (mode === 'arrive' || m.id in data.presence.checkedInAt))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.members, data.presence.checkedInAt, mode],
  );
  const startLetters = new Set(members.map((m) => m.name[0]?.toUpperCase()));
  const shown = members.filter((m) => !letter || m.name.toUpperCase().startsWith(letter));

  const joinAsGuest = async () => {
    const name = await askText({ title: 'Your name', placeholder: 'e.g. Sam Taylor', confirmLabel: 'Join as guest' });
    if (!name) return;
    let gender: Gender | undefined;
    if (data.settings.colours.enabled) {
      const choice = await askChoice({
        title: `Welcome, ${name.trim()}`,
        message: 'This sets the colour of your name on the board.',
        options: [
          { value: 'male', label: 'Male' },
          { value: 'female', label: 'Female' },
          { value: 'none', label: 'Rather not say' },
        ],
      });
      if (choice === undefined) return;
      gender = choice === 'none' ? undefined : choice;
    }
    if (addGuest(name, gender)) toast(`Welcome, ${name.trim()}! You're in the queue.`);
  };

  return (
    <Modal title={mode === 'arrive' ? "Who's here? Tap your name" : 'Leaving? Tap your name'} onClose={onClose} full>
      <div className="letter-bar">
        <button className={!letter ? 'active' : ''} onClick={() => setLetter(undefined)}>All</button>
        {LETTERS.map((l) => (
          <button key={l} className={letter === l ? 'active' : ''} disabled={!startLetters.has(l)} onClick={() => setLetter(l)}>
            {l}
          </button>
        ))}
      </div>
      {members.length === 0 && (
        <p className="lead">{mode === 'arrive' ? 'No members yet. Add them in Admin, or join as a guest.' : 'Nobody is signed in.'}</p>
      )}
      <div className="name-grid">
        {shown.map((m) => {
          const here = isCheckedIn(data, m.id);
          return (
            <button key={m.id} className={`name-tile ${here ? 'here' : ''}`} onClick={() => setSelected(m.id)}>
              <span><Chip data={data} id={m.id} />{m.name}</span>
              {here && mode === 'arrive' && <small>attending</small>}
              {!here && m.guest && <small>guest</small>}
            </button>
          );
        })}
      </div>
      <div className="row-between checkin-foot">
        {mode === 'arrive' ? <button className="btn btn-lg" onClick={joinAsGuest}><Icon name="plus" /> I’m a guest</button> : <span />}
        <button className="btn btn-lg btn-primary" onClick={onClose}>Done</button>
      </div>

      {selected && <AttendSheet id={selected} onClose={() => setSelected(undefined)} />}
    </Modal>
  );
}

function AttendSheet({ id, onClose }: { id: Id; onClose: () => void }) {
  const data = useData();
  const here = isCheckedIn(data, id);
  const name = nameOf(data, id);
  const inGame = !!activeGameOf(data, id);

  const attend = () => {
    if (!checkIn(id)) return;
    const pos = data.presence.queue.length + 1;
    toast(`${name}, you're in. Number ${pos} in the queue.`);
    onClose();
  };

  return (
    <Modal title={name} onClose={onClose}>
      <div className="stack">
        {here ? (
          <>
            <p className="lead">You're signed in tonight.</p>
            <button
              className="btn btn-xl btn-block btn-danger"
              disabled={inGame}
              onClick={() => {
                if (checkOut(id)) {
                  toast(`Bye, ${name}! Thanks for coming.`);
                  onClose();
                }
              }}
            >
              <Icon name="leave" /> Sign me out
            </button>
            {inGame && <p className="muted">You're in a game, so you can't leave until it's finished.</p>}
          </>
        ) : (
          <button className="btn btn-xl btn-block btn-primary" onClick={attend}>
            <Icon name="check" size={30} /> Attending
          </button>
        )}
        <button className="btn btn-lg btn-block" onClick={onClose}>That’s not me</button>
      </div>
    </Modal>
  );
}
