import { useMemo, useState } from 'react';
import { Icon } from './Icon';
import { playerStrength } from '../domain/elo';
import { balancedGames, isGenderBalanced, randomGame, type Suggestion } from '../domain/matchmaking';
import { currentPicker, defaultMode, gamesTonight, hasFreeCourt, recentlyWith, recentOverlap, repeatPartners, laterCandidates, pickCandidates, playersNeeded } from '../domain/queue';
import { balancedSplit, genderGap, isMixed, possibleSplits } from '../domain/teams';
import type { AppState, Id, Mode } from '../domain/types';
import { useData } from '../hooks/hooks';
import { createGame } from '../store/actions';
import { Chip, NameTag, nameOf, Segmented, TeamNames } from './controls';
import { Modal } from './Modal';

export function PickGameDialog({ onClose }: { onClose: () => void }) {
  const pickMode = useData().settings.pickMode;
  // "Choose players myself" switches this one game to a manual pick; the board's mode is unchanged.
  const [manual, setManual] = useState(false);
  return pickMode === 'pick' || manual ? <ChooseGame onClose={onClose} /> : <SuggestedGame onClose={onClose} onManual={() => setManual(true)} />;
}

/** Pick mode: the front of the queue chooses the players and pairings. */
function ChooseGame({ onClose }: { onClose: () => void }) {
  const data = useData();
  const picker = currentPicker(data);
  const [mode, setMode] = useState<Mode>(defaultMode(data));
  const [selected, setSelected] = useState<Id[]>([]);
  const [step, setStep] = useState<'players' | 'teams'>('players');
  const [splitIndex, setSplitIndex] = useState(0);
  const [onCourt, setOnCourt] = useState(data.settings.pairsOnCourt);

  if (!picker) return null;
  const candidates = pickCandidates(data, picker);
  const later = laterCandidates(data, picker);
  const strict = data.settings.pickWindowStrict;
  const need = playersNeeded(mode) - 1;
  const players = [picker, ...selected];
  const strengthOf = playerStrength(data);
  const splits = selected.length === need ? possibleSplits(players, strengthOf) : [];
  const balanced = splits.length ? balancedSplit(players, strengthOf) : undefined;
  const hasSkills = players.some((p) => strengthOf(p) != null);
  // Mixed doubles: a suggestion, never a rule.
  const genderOf = (id: Id) => data.members.find((m) => m.id === id)?.gender;
  const women = players.filter((p) => genderOf(p) === 'female').length;
  const suggestMixed = mode === 'doubles' && women === 1 && selected.length < need;
  const mixedSplits = splits.filter((sp) => isMixed(sp, genderOf));
  // Repeat check: who has already played with the picker tonight, on its own highlighted line.
  const withYou = (id: Id) => {
    const w = recentlyWith(data, picker, id);
    if (!w) return null;
    const at = new Date(w.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return <small className="with-you">{w.count > 1 ? `Played with you ${w.count}× · last ${at}` : `Played with you at ${at}`}</small>;
  };
  // ...and who they've played with among the players already chosen.
  const withChosen = (id: Id) => {
    const links = selected
      .filter((other) => other !== id)
      .map((other) => ({ other, w: recentlyWith(data, id, other) }))
      .filter((x) => x.w);
    if (!links.length) return null;
    return (
      <small className="with-you">
        {links.map(({ other, w }) => `With ${nameOf(data, other).split(' ')[0]}${w!.count > 1 ? ` ${w!.count}×` : ''}`).join(' · ')}
      </small>
    );
  };
  const freeCourt = hasFreeCourt(data);

  const toggle = (id: Id) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < need ? [...s, id] : s));

  const goToTeams = () => {
    const all = possibleSplits(players, strengthOf);
    const mixed = all.filter((sp) => isMixed(sp, genderOf));
    // Prefer a mixed pairing when there is one, then one that splits up repeat partners, then the most even.
    const repeats = (sp: (typeof all)[0]) => repeatPartners(data, sp).reduce((n, x) => n + x.count, 0);
    const pool = mixed.length ? mixed : all;
    const fewest = Math.min(...pool.map(repeats));
    const fresh = pool.filter((sp) => repeats(sp) === fewest);
    const target =
      mixed.length || fewest > 0 || data.settings.autoBalance
        ? fresh.reduce((b, sp) => (sp.skillGap < b.skillGap ? sp : b), fresh[0])
        : undefined;
    const best = target ? all.findIndex((sp) => sp.teamA.join() === target.teamA.join()) : 0;
    setSplitIndex(Math.max(0, best));
    setStep('teams');
  };

  const confirm = () => {
    const split = splits[splitIndex];
    if (split && createGame(mode, split.teamA, split.teamB, { teamsPending: mode === 'doubles' && onCourt })) onClose();
  };

  return (
    <Modal title={`${nameOf(data, picker)}, pick your game`} onClose={onClose} wide>
      {step === 'players' ? (
        <>
          <div className="row-between">
            <p className="lead">
              Choose {need} {need === 1 ? 'opponent' : 'players'}
              {data.settings.pickWindowEnabled ? `, ideally from the next ${data.settings.pickWindowSize} in the queue` : ''}.
            </p>
            {data.settings.allowSingles && (
            <Segmented
              value={mode}
              onChange={(m) => {
                setMode(m);
                setSelected([]);
              }}
              options={[
                { value: 'doubles', label: 'Doubles' },
                { value: 'singles', label: 'Singles' },
              ]}
            />
            )}
          </div>
          {suggestMixed && <p className="hint">Make it mixed? Pick one more female player for a mixed doubles game.</p>}
          <div className="tile-grid">
            {candidates.map((id) => (
              <button key={id} className={`tile ${selected.includes(id) ? 'selected' : ''}`} onClick={() => toggle(id)}>
                <span className="tile-name"><Chip data={data} id={id} />{nameOf(data, id)}</span>
                <small>
                  {gamesTonight(data, id)} {gamesTonight(data, id) === 1 ? 'game' : 'games'} tonight
                  {suggestMixed && genderOf(id) === 'female' && !selected.includes(id) ? ' · mixed' : ''}
                </small>
                {withYou(id)}
                {withChosen(id)}
              </button>
            ))}
          </div>
          {later.length > 0 && (
            <>
              <h3 className="later-title">Further back in the queue{strict ? ' (can’t be picked yet)' : ''}</h3>
              <div className="tile-grid later">
                {later.map((id) => (
                  <button key={id} disabled={strict} className={`tile ${selected.includes(id) ? 'selected' : ''}`} onClick={() => toggle(id)}>
                    <span className="tile-name"><Chip data={data} id={id} />{nameOf(data, id)}</span>
                    <small>
                  {gamesTonight(data, id)} {gamesTonight(data, id) === 1 ? 'game' : 'games'} tonight
                  {suggestMixed && genderOf(id) === 'female' && !selected.includes(id) ? ' · mixed' : ''}
                </small>
                {withYou(id)}
                {withChosen(id)}
                  </button>
                ))}
              </div>
            </>
          )}
          {selected.length === need && <GenderNote data={data} players={players} />}
          {selected.length === need && <RepeatNote data={data} players={players} />}
          <div className="row-end">
            <span className="muted">
              {selected.length} of {need} chosen
            </span>
            <button className="btn btn-lg btn-primary" disabled={selected.length !== need} onClick={goToTeams}>
              Next: teams <Icon name="next" />
            </button>
          </div>
        </>
      ) : (
        <>
          {mode === 'doubles' && <PairsChoice onCourt={onCourt} setOnCourt={setOnCourt} />}
          {mode === 'doubles' && onCourt ? (
            <div className="suggested">
              <span className="tag-row">{players.map((id) => <NameTag key={id} data={data} id={id} />)}</span>
              <small className="muted">Sort out partners on court. You'll log the pairs when you tap Game over.</small>
            </div>
          ) : (
          <div className="split-list">
            {splits.map((s, i) => (
              <button key={i} className={`split ${i === splitIndex ? 'selected' : ''}`} onClick={() => setSplitIndex(i)}>
                <TeamNames data={data} ids={s.teamA} />
                <span className="vs">v</span>
                <TeamNames data={data} ids={s.teamB} />
                {mixedSplits.includes(s) && <span className="tag tag-good">mixed</span>}
                {repeatPartners(data, s).map(({ pair, count }) => (
                  <span key={pair.join()} className="tag tag-repeat">
                    {pair.map((p) => nameOf(data, p).split(' ')[0]).join(' & ')} partnered {count === 1 ? 'once' : `${count}×`} tonight
                  </span>
                ))}
                {hasSkills && splits.length > 1 && s.teamA.join() === balanced?.teamA.join() && <span className="tag tag-good">most even</span>}
              </button>
            ))}
          </div>
          )}
          <GenderNote data={data} players={players} split={mode === 'doubles' && !onCourt ? splits[splitIndex] : undefined} />
          <div className="row-end">
            <button className="btn btn-lg" onClick={() => setStep('players')}><Icon name="back" /> Back</button>
            <button className="btn btn-lg btn-primary" onClick={confirm}>
              {freeCourt ? 'Start game' : 'Add to Next up'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

/** Random and balanced modes: the app proposes a game; the players can accept it or ask for another. */
function SuggestedGame({ onClose, onManual }: { onClose: () => void; onManual: () => void }) {
  const data = useData();
  const picker = currentPicker(data);
  const [mode, setMode] = useState<Mode>(defaultMode(data));
  const [attempt, setAttempt] = useState(0);
  const balanced = data.settings.pickMode === 'balanced';
  const [onCourt, setOnCourt] = useState(data.settings.pairsOnCourt);
  const pending = mode === 'doubles' && onCourt;

  const ranked = useMemo(() => (balanced ? balancedGames(data, mode) : []), [balanced, data, mode]);
  // Random draws happen on open and on "Try another", not on every render.
  const [random, setRandom] = useState(() => (balanced ? undefined : randomGame(data, mode)));
  const game: Suggestion | undefined = balanced ? ranked[attempt % Math.max(1, ranked.length)] : random?.ok ? random.game : undefined;
  const unavailable = !balanced && random && !random.ok ? random.reason : 'Not enough players waiting.';
  const another = () => (balanced ? setAttempt((n) => n + 1) : setRandom(randomGame(data, mode)));
  const freeCourt = hasFreeCourt(data);

  if (!picker) return null;

  return (
    <Modal title={balanced ? 'Next game: balanced' : 'Next game: random'} onClose={onClose} wide>
      <div className="row-between">
        <p className="lead">
          {nameOf(data, picker)} is first in the queue.{' '}
          {balanced ? 'This is the most even game from the next players.' : 'Players drawn at random from the next in the queue.'}
        </p>
        {data.settings.allowSingles && (
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            setAttempt(0);
            if (!balanced) setRandom(randomGame(data, m));
          }}
          options={[
            { value: 'doubles', label: 'Doubles' },
            { value: 'singles', label: 'Singles' },
          ]}
        />
        )}
      </div>
      {mode === 'doubles' && <PairsChoice onCourt={onCourt} setOnCourt={setOnCourt} />}
      {game ? (
        <div className="suggested">
          {pending ? (
            <span className="tag-row">{[...game.teamA, ...game.teamB].map((id) => <NameTag key={id} data={data} id={id} />)}</span>
          ) : (
            <>
              <TeamNames data={data} ids={game.teamA} />
              <span className="vs">v</span>
              <TeamNames data={data} ids={game.teamB} />
            </>
          )}
          {balanced && ranked.length > 1 && (
            <small className="muted">
              Option {(attempt % ranked.length) + 1} of {ranked.length}
            </small>
          )}
        </div>
      ) : (
        <p className="lead">{unavailable}</p>
      )}
      {game && <GenderNote data={data} players={[...game.teamA, ...game.teamB]} split={pending ? undefined : game} />}
      {game && <RepeatNote data={data} players={[...game.teamA, ...game.teamB]} />}
      <div className="row-end">
        <button className="btn btn-lg" onClick={onManual} style={{ marginRight: 'auto' }}>
          Choose players myself
        </button>
        <button className="btn btn-lg" disabled={!game} onClick={another}>
          <Icon name="shuffle" /> Try another
        </button>
        <button className="btn btn-lg btn-primary" disabled={!game} onClick={() => game && createGame(mode, game.teamA, game.teamB, { teamsPending: pending }) && onClose()}>
          {freeCourt ? 'Start game' : 'Add to Next up'}
        </button>
      </div>
    </Modal>
  );
}

function PairsChoice({ onCourt, setOnCourt }: { onCourt: boolean; setOnCourt: (v: boolean) => void }) {
  return (
    <div className="pairs-choice">
      <Segmented
        value={onCourt ? 'court' : 'now'}
        onChange={(v) => setOnCourt(v === 'court')}
        options={[
          { value: 'now', label: 'Choose pairs now' },
          { value: 'court', label: 'Decide pairs on court' },
        ]}
      />
    </div>
  );
}

/**
 * A gentle heads-up when a game isn't gender-balanced. Information only: it never
 * stops the game. Shown only while the club's gender-balance setting is on.
 */
function GenderNote({ data, players, split }: { data: AppState; players: Id[]; split?: Suggestion }) {
  if (!data.settings.genderBalance) return null;
  const genderOf = (id: Id) => data.members.find((m) => m.id === id)?.gender;
  let text: string | undefined;
  if (!isGenderBalanced(players, genderOf)) {
    const f = players.filter((p) => genderOf(p) === 'female').length;
    text = `Just so you know: this game isn't gender-balanced (${f} female, ${players.length - f} male).`;
  } else if (split && genderGap(split, genderOf) > 0) {
    text = 'Just so you know: both female players are on the same side.';
  }
  return text ? <p className="note">{text}</p> : null;
}

/** A gentle nudge when some of these players have already been in a game together tonight. Never blocks the game. */
function RepeatNote({ data, players }: { data: AppState; players: Id[] }) {
  const overlap = recentOverlap(data, players);
  if (!overlap) return null;
  const at = new Date(overlap.game.startedAt ?? overlap.game.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const names = overlap.shared.map((id) => nameOf(data, id));
  const text =
    overlap.shared.length === players.length
      ? `These ${players.length} played together at ${at}. Mix it up?`
      : `${names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.length} of these (${names.join(', ')})`} were in a game together at ${at}. Mix it up?`;
  return <p className="note">{text}</p>;
}
