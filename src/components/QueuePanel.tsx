import { useState } from 'react';
import { Icon } from './Icon';
import { quickRandomGame } from './quickRandom';
import { activeGameOf, availableQueue, currentPicker, defaultMode, gamesTonight, isResting, pickBlockedReason, playersNeeded } from '../domain/queue';
import type { Id } from '../domain/types';
import { minutesSince, useData, useNow } from '../hooks/hooks';
import { checkOut, setResting, updateMember, updateSettings } from '../store/actions';
import { Chip, nameOf, Segmented, textOn } from './controls';
import { toast } from './Toast';
import { Modal } from './Modal';

export function QueuePanel({ onPick, onCheckIn, onLeave }: { onPick: () => void; onCheckIn: () => void; onLeave: () => void }) {
  const data = useData();
  const now = useNow();
  const [selected, setSelected] = useState<Id>();
  const picker = currentPicker(data);
  const attending = Object.keys(data.presence.checkedInAt).length;
  const busy = attending - data.presence.queue.length;
  const enoughPlayers = availableQueue(data).length >= playersNeeded(defaultMode(data));
  const blocked = pickBlockedReason(data);
  const canPick = enoughPlayers && !blocked;

  return (
    <aside className="queue-panel">
      <div className="queue-top">
        <div className="queue-stats">
          <span><strong>{attending}</strong> here</span>
          <span><strong>{busy}</strong> playing or next up</span>
        </div>
        <div className="queue-top-actions">
          <button className="btn btn-lg btn-accent" onClick={onCheckIn}>
            <Icon name="enter" /> I'm here
          </button>
          <button className="btn btn-lg" disabled={!attending} onClick={onLeave}>
            <Icon name="leave" /> I'm leaving
          </button>
        </div>
      </div>

      {data.settings.autoPick && data.currentSessionId ? (
        <div className="picker-card auto-pick">
          <div className="auto-pick-head">
            <span className="auto-pick-dot" />
            Auto-pick · {data.settings.autoPick.method === 'balanced' ? 'Balanced' : 'Random'}
            <span className="muted small">
              {data.settings.autoPick.until
                ? `until ${new Date(data.settings.autoPick.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'until stopped'}
            </span>
          </div>
          <div className="muted small">Games are made automatically when a court comes free. Watch for your name.</div>
        </div>
      ) : (
      <div className="picker-card">
        <Segmented
          value={data.settings.pickMode}
          onChange={(pickMode) => updateSettings({ pickMode })}
          options={[
            { value: 'pick', label: 'Pick' },
            { value: 'random', label: 'Random' },
            { value: 'balanced', label: 'Balanced' },
          ]}
        />
        {picker ? (
          <>
            <div className="picker-row">
              <div className="picker-who">
                <div className="muted small">{data.settings.pickMode === 'pick' ? 'Your turn to pick' : 'First in the queue'}</div>
                <div className="picker-name">
                  <Chip data={data} id={picker} />
                  {nameOf(data, picker)}
                </div>
              </div>
              <button
                className="btn btn-lg btn-primary"
                disabled={!canPick}
                onClick={() => (data.settings.pickMode === 'random' && quickRandomGame()) || onPick()}
              >
                {data.settings.pickMode === 'pick' ? 'Pick a game' : 'Make next game'}
              </button>
            </div>
            {!canPick && <div className="muted small">{blocked ?? 'Waiting for more players…'}</div>}
          </>
        ) : (
          <div className="muted">
            {attending ? 'Everyone is playing or waiting for a court.' : 'Tap “I’m here” to join the queue.'}
          </div>
        )}
      </div>
      )}

      <h2 className="queue-title">Queue</h2>
      {/* Two columns, read across then down (1 | 2, 3 | 4…), so the front of the queue is always on screen. */}
      <ol className="queue-list">
        {data.presence.queue.map((id, i) => {
          const resting = isResting(data, id);
          return (
            <li key={id}>
              <button className={`queue-row ${id === picker ? 'is-picker' : ''} ${resting ? 'is-resting' : ''}`} onClick={() => setSelected(id)}>
                <span className="queue-pos">{i + 1}</span>
                <Chip data={data} id={id} />
                <span className="queue-text">
                  <span className="queue-name">{nameOf(data, id)}</span>
                  <span className="queue-meta">
                    {resting
                      ? 'on a break'
                      : `${gamesTonight(data, id)} played · waiting ${minutesSince(data.presence.queuedAt[id], now)}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {selected && <PlayerSheet id={selected} onClose={() => setSelected(undefined)} />}
    </aside>
  );
}

function PlayerSheet({ id, onClose }: { id: Id; onClose: () => void }) {
  const data = useData();
  const resting = isResting(data, id);
  const inGame = !!activeGameOf(data, id);
  const member = data.members.find((m) => m.id === id);
  // No colour group yet: let them set it here. Changing an existing one is left to Admin.
  const needsGroup = data.settings.colours.enabled && member && !member.gender;
  const c = data.settings.colours;
  const groupButton = (gender: 'male' | 'female') => {
    const bg = gender === 'male' ? (member?.guest ? c.maleGuest : c.maleMember) : member?.guest ? c.femaleGuest : c.femaleMember;
    return (
      <button
        className="btn btn-lg"
        style={{ background: bg, borderColor: bg, color: textOn(bg), flex: 1 }}
        onClick={() => {
          if (updateMember(id, { gender })) toast(`${member?.name}'s colour is set.`);
        }}
      >
        {gender === 'male' ? 'Male' : 'Female'}
      </button>
    );
  };
  return (
    <Modal title={nameOf(data, id)} onClose={onClose}>
      {needsGroup && (
        <div className="group-ask">
          <p>No colour on the board yet. Which group?</p>
          <div className="row">
            {groupButton('male')}
            {groupButton('female')}
          </div>
        </div>
      )}
      <p className="lead">
        {gamesTonight(data, id)} {gamesTonight(data, id) === 1 ? 'game' : 'games'} played tonight.
        {resting
          ? ' You’re on a break. Your place is kept, and you’ll be nearer the front when you’re back.'
          : ' Taking a break keeps your place but stops you being picked.'}
      </p>
      <div className="stack">
        <button className="btn btn-lg btn-block" onClick={() => setResting(id, !resting) && onClose()}>
          <Icon name={resting ? 'play' : 'pause'} /> {resting ? 'I’m back, ready to play' : 'Take a break (keep my place)'}
        </button>
        <button className="btn btn-lg btn-block btn-danger" disabled={inGame} onClick={() => checkOut(id) && onClose()}>
          <Icon name="leave" /> I’m leaving
        </button>
      </div>
    </Modal>
  );
}
