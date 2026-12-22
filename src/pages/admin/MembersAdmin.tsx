import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { askConfirm, askText } from '../../components/prompts';
import { toast } from '../../components/Toast';
import { computeRatings, ratingOf, ratingToSkill, SETTLED_GAMES, type Rating } from '../../domain/elo';
import { activeGameOf, isCheckedIn } from '../../domain/queue';
import type { Member } from '../../domain/types';
import { useData } from '../../hooks/hooks';
import { addMember, checkOut, deleteMember, importMembers, setArchived, updateMember } from '../../store/actions';
import { parsePlayerList } from '../../store/backup';

export function MembersAdmin() {
  const data = useData();
  const [showArchived, setShowArchived] = useState(false);
  const [hereOnly, setHereOnly] = useState(false);
  const hereCount = data.members.filter((m) => !m.archived && isCheckedIn(data, m.id)).length;
  const [importing, setImporting] = useState(false);
  const showRatings = data.settings.features.ratings && data.settings.features.results;
  const ratings = computeRatings(data);
  const calibratable = data.members.filter((m) => {
    const r = ratings.get(m.id);
    return !m.archived && r && r.games >= SETTLED_GAMES && ratingToSkill(r.rating) !== m.skill;
  });
  const calibrate = async () => {
    const ok = await askConfirm({
      title: `Update ${calibratable.length} skill levels from ratings?`,
      message: `Players with at least ${SETTLED_GAMES} rated games get the skill level their rating suggests.`,
      confirmLabel: 'Update skill levels',
    });
    if (!ok) return;
    for (const m of calibratable) updateMember(m.id, { skill: ratingToSkill(ratings.get(m.id)!.rating) });
    toast(`${calibratable.length} skill levels updated.`);
  };
  const members = data.members
    .filter((m) => m.archived === showArchived && (!hereOnly || showArchived || isCheckedIn(data, m.id)))
    .sort((a, b) => a.name.localeCompare(b.name));

  const add = async () => {
    const name = await askText({ title: 'New member name', confirmLabel: 'Add member' });
    if (name && addMember(name)) toast(`${name.trim()} added.`);
  };

  return (
    <section>
      <div className="row-between">
        <div className="row">
          <button className="btn btn-lg btn-primary" onClick={add}><Icon name="plus" /> Add member</button>
          <button className="btn btn-lg" onClick={() => setImporting(true)}><Icon name="upload" /> Import list</button>
          {showRatings && calibratable.length > 0 && (
            <button className="btn btn-lg" onClick={calibrate}>Calibrate skills from ratings ({calibratable.length})</button>
          )}
        </div>
        <div className="row">
          {!showArchived && (
            <button className={`btn ${hereOnly ? 'btn-primary' : ''}`} onClick={() => setHereOnly(!hereOnly)}>
              {hereOnly ? 'Show everyone' : `Here tonight (${hereCount})`}
            </button>
          )}
        <button className="btn" onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? 'Back to current members' : `Archived (${data.members.filter((m) => m.archived).length})`}
        </button>
        </div>
      </div>
      <p className="muted">
        {members.length} {showArchived ? 'archived' : hereOnly ? 'here tonight' : 'members'}. Members are saved on this device, so players only need adding once.
        Skill (1–5) is only used to balance teams and is never shown on the board. With Elo ratings on, a new player’s rating starts from their skill level.
      </p>
      <table className="table members-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Skill</th>
            {showRatings && <th>Rating</th>}
            <th>Colour group</th>
            <th>Type</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <MemberRow key={m.id} member={m} here={isCheckedIn(data, m.id)} onCourt={!!activeGameOf(data, m.id)} rating={showRatings ? ratings.get(m.id) ?? null : undefined} />
          ))}
          {members.length === 0 && (
            <tr>
              <td colSpan={6} className="muted">
                {hereOnly && !showArchived ? 'Nobody is signed in tonight.' : showArchived ? 'No archived members.' : 'No members yet. Add or import your list.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </section>
  );
}

/** rating: undefined = ratings off; null = no rated games yet. */
function MemberRow({ member: m, here, onCourt, rating }: { member: Member; here: boolean; onCourt: boolean; rating?: Rating | null }) {
  const sendHome = async () => {
    if (await askConfirm({ title: `Send ${m.name} home?`, message: 'They’ll be signed out and taken out of the queue. They can tap “Attending” again if they come back.', confirmLabel: 'Send home' }))
      if (checkOut(m.id)) toast(`${m.name} has been signed out.`);
  };
  const rename = async () => {
    const name = await askText({ title: 'Change name', initial: m.name, confirmLabel: 'Save' });
    if (name) updateMember(m.id, { name });
  };
  const remove = async () => {
    if (await askConfirm({ title: `Delete ${m.name}?`, message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true })) {
      deleteMember(m.id);
    }
  };
  return (
    <tr>
      <td>
        <button className="link-btn" onClick={rename}>{m.name}</button>
        {here && <span className="tag tag-good">here</span>}
      </td>
      <td>
        <div className="skill-picker">
          {[undefined, 1, 2, 3, 4, 5].map((s) => (
            <button key={s ?? 0} className={m.skill === s ? 'active' : ''} onClick={() => updateMember(m.id, { skill: s ?? null })}>
              {s ?? '–'}
            </button>
          ))}
        </div>
      </td>
      {rating !== undefined && (
        <td className="rating-cell">
          <strong>{rating ? Math.round(rating.rating) : ratingOf(new Map(), m)}</strong>
          <span className="muted small">
            {' '}
            {rating ? `${rating.games} games` : 'starting'}
            {rating && rating.games >= SETTLED_GAMES && ratingToSkill(rating.rating) !== m.skill && ` · suggests ${ratingToSkill(rating.rating)}`}
          </span>
        </td>
      )}
      <td>
        <div className="skill-picker">
          {([['male', 'Male'], ['female', 'Female'], [undefined, '–']] as const).map(([g, label]) => (
            <button key={label} className={m.gender === g ? 'active' : ''} onClick={() => updateMember(m.id, { gender: g ?? null })}>
              {label}
            </button>
          ))}
        </div>
      </td>
      <td>
        <button className="btn" onClick={() => updateMember(m.id, { guest: !m.guest })}>
          {m.guest ? 'Guest: make member' : 'Member'}
        </button>
      </td>
      <td>
        <div className="cell-actions">
          {m.archived ? (
            <>
              <button className="btn" onClick={() => setArchived(m.id, false)}>Restore</button>
              <button className="btn btn-danger" onClick={remove}>Delete</button>
            </>
          ) : (
            <>
              {here && (
                <button
                  className="btn"
                  onClick={sendHome}
                  disabled={onCourt}
                  title={onCourt ? 'In a game: finish or cancel it first' : 'Sign them out for tonight'}
                >
                  <Icon name="leave" /> {onCourt ? 'In a game' : 'Send home'}
                </button>
              )}
              <button className="btn" onClick={() => setArchived(m.id, true)}>Archive</button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const parsed = parsePlayerList(text);

  const loadFile = async (file?: File) => {
    if (file) setText(await file.text());
  };

  const run = () => {
    const added = importMembers(parsed);
    toast(`${added} added${parsed.length - added ? `, ${parsed.length - added} skipped (already on the list)` : ''}.`);
    onClose();
  };

  return (
    <Modal title="Import players" onClose={onClose} wide>
      <p>
        Paste names, one per line, or choose a CSV or text file. Optional extra columns: skill (1–5) and M or F, for example
        <code> Alice Smith, 4, F</code>. Names already on the list are skipped.
      </p>
      <div className="row">
        <label className="btn btn-lg">
          <Icon name="upload" /> Choose file
          <input type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={(e) => loadFile(e.target.files?.[0])} />
        </label>
      </div>
      <textarea className="import-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Alice Smith, 4\nBob Jones\nCarol White, 2'} />
      <div className="row-end">
        <span className="muted">{parsed.length} players found</span>
        <button className="btn btn-lg" onClick={onClose}>Cancel</button>
        <button className="btn btn-lg btn-primary" disabled={!parsed.length} onClick={run}>Import</button>
      </div>
    </Modal>
  );
}
