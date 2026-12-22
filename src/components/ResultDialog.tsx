import { useState } from 'react';
import { Icon } from './Icon';
import { checkScore, winningScoreFor } from '../domain/scoring';
import type { Game, Id } from '../domain/types';
import { useData } from '../hooks/hooks';
import { cancelGame, recordResult } from '../store/actions';
import { GamePlayers, nameOf, TeamNames } from './controls';
import { NumberPad } from './Keyboard';
import { Modal } from './Modal';
import { askConfirm } from './prompts';

/** Winners and losers as decided in the first step. Winners are always stored as side A. */
export interface Outcome {
  winners: Id[];
  losers: Id[];
}

/**
 * Game over, kept to as few taps as possible:
 *  1. Tap the winners (the winning pair, or the two winning players if pairs were decided on court).
 *  2. Only if the club records points: type the losers' score; the winners' score fills itself in.
 */
export function ResultDialog({ game, onClose }: { game: Game; onClose: () => void }) {
  const data = useData();
  const live = data.games.find((g) => g.id === game.id);
  const [outcome, setOutcome] = useState<Outcome>();
  const court = data.courts.find((c) => c.id === game.courtId)?.name ?? 'Court';
  const { results, points } = data.settings.features;

  if (!live || live.status !== 'playing') return null;

  const save = (o: Outcome, scores?: { winners: number; losers: number }) =>
    recordResult(game.id, {
      teamA: o.winners,
      teamB: o.losers,
      winner: 'A',
      scoreA: scores?.winners,
      scoreB: scores?.losers,
    }) && onClose();

  // Pairs decided on court: always show winners and losers for a check before saving.
  const chooseWinners = (o: Outcome) => (points || live?.teamsPending ? setOutcome(o) : save(o));

  const cancel = async () => {
    if (await askConfirm({ title: 'Cancel this game?', message: 'No result is recorded, and the players go back to the front of the queue.', confirmLabel: 'Cancel game', danger: true })) {
      if (cancelGame(game.id)) onClose();
    }
  };

  if (!results) {
    return (
      <Modal title={`${court}: game over?`} onClose={onClose}>
        <p className="lead"><GamePlayers data={data} game={live} /></p>
        <div className="stack">
          <button className="btn btn-lg btn-primary btn-block" onClick={() => recordResult(game.id, {}) && onClose()}>
            <Icon name="check" /> Game finished, free the court
          </button>
          <button className="btn btn-lg btn-block" onClick={cancel}>Cancel game</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={`${court}: who won?`} onClose={onClose} wide>
      {!outcome ? (
        live.teamsPending ? <PickWinningPlayers game={live} onDone={chooseWinners} /> : <PickWinningSide game={live} onDone={chooseWinners} />
      ) : points ? (
        <ScoreEntry outcome={outcome} onBack={() => setOutcome(undefined)} onSave={(s) => save(outcome, s)} />
      ) : (
        <ConfirmPairs outcome={outcome} onBack={() => setOutcome(undefined)} onSave={() => save(outcome)} />
      )}
      {!outcome && (
        <div className="row-end">
          <button className="btn" onClick={cancel}>Cancel game</button>
        </div>
      )}
    </Modal>
  );
}

function PickWinningSide({ game, onDone }: { game: Game; onDone: (o: Outcome) => void }) {
  const data = useData();
  const side = (winners: Id[], losers: Id[]) => (
    <button className="winner-btn" onClick={() => onDone({ winners, losers })}>
      <TeamNames data={data} ids={winners} />
    </button>
  );
  return (
    <>
      <p className="lead">Tap the winners.</p>
      <div className="winner-choice">
        {side(game.teamA, game.teamB)}
        <span className="vs">v</span>
        {side(game.teamB, game.teamA)}
      </div>
    </>
  );
}

/** Pairs were decided on court: tapping the two winners also logs who played with whom. */
function PickWinningPlayers({ game, onDone }: { game: Game; onDone: (o: Outcome) => void }) {
  const data = useData();
  const players = [...game.teamA, ...game.teamB];
  const [picked, setPicked] = useState<Id[]>([]);
  const toggle = (id: Id) => {
    const next = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
    if (next.length === 2) onDone({ winners: next, losers: players.filter((p) => !next.includes(p)) });
    else setPicked(next);
  };
  return (
    <>
      <p className="lead">Tap the two players who won. The other two are the losing pair; you’ll see both before saving.</p>
      <div className="tile-grid">
        {players.map((id) => (
          <button key={id} className={`tile ${picked.includes(id) ? 'selected' : ''}`} onClick={() => toggle(id)}>
            <span className="tile-name">{nameOf(data, id)}</span>
          </button>
        ))}
      </div>
    </>
  );
}

export function ScoreEntry({ outcome, onBack, onSave }: { outcome: Outcome; onBack: () => void; onSave: (s?: { winners: number; losers: number }) => void }) {
  const data = useData();
  const rules = data.settings.scoring;
  const [losers, setLosers] = useState('');
  const [winnersOverride, setWinnersOverride] = useState<string>();
  const [editing, setEditing] = useState<'winners' | 'losers'>('losers');

  const l = losers === '' ? undefined : Number(losers);
  const autoWinners = l != null ? winningScoreFor(l, rules) : rules.pointsToWin;
  const w = winnersOverride != null && winnersOverride !== '' ? Number(winnersOverride) : autoWinners;
  const check = l != null ? checkScore(w, l, rules) : undefined;
  const valid = check?.ok && check.winner === 'A';
  const message = !check ? 'Enter the losers’ score.' : !check.ok ? check.error : check.winner !== 'A' ? 'The winners need the higher score.' : 'Score looks right.';

  const type = (f: (v: string) => string) =>
    editing === 'losers' ? setLosers(f) : setWinnersOverride((v) => f(v ?? String(autoWinners)));

  return (
    <>
      <div className="result-layout">
        <div className="score-sides">
          <button className={`score-side winner ${editing === 'winners' ? 'active' : ''}`} onClick={() => setEditing('winners')}>
            <span>
              <small className="muted">Winners</small>
              <br />
              <TeamNames data={data} ids={outcome.winners} />
            </span>
            <span className="score-value">{w}</span>
          </button>
          <button className={`score-side ${editing === 'losers' ? 'active' : ''}`} onClick={() => setEditing('losers')}>
            <span>
              <small className="muted">Losers</small>
              <br />
              <TeamNames data={data} ids={outcome.losers} />
            </span>
            <span className="score-value">{losers || '–'}</span>
          </button>
          <div className={`score-check ${check && !valid ? 'bad' : ''}`}>{message}</div>
        </div>
        <NumberPad onDigit={(d) => type((v) => (v.length < 2 ? v + d : v))} onBack={() => type((v) => v.slice(0, -1))} onClear={() => type(() => '')} />
      </div>
      <div className="row-between">
        <div className="row">
          <button className="btn" onClick={onBack}><Icon name="back" /> Change winners</button>
          <button className="btn" onClick={() => onSave()}>Save without points</button>
        </div>
        <button className="btn btn-lg btn-primary" disabled={!valid} onClick={() => onSave({ winners: w, losers: l! })}>
          Save result
        </button>
      </div>
    </>
  );
}

/** Pairs decided on court: shows both sides before saving, so a mis-tap can be caught. */
function ConfirmPairs({ outcome, onBack, onSave }: { outcome: Outcome; onBack: () => void; onSave: () => void }) {
  const data = useData();
  return (
    <>
      <p className="lead">Check the pairs before saving.</p>
      <div className="score-sides">
        <div className="score-side winner">
          <span>
            <small className="muted">Winners</small>
            <br />
            <TeamNames data={data} ids={outcome.winners} />
          </span>
        </div>
        <div className="score-side">
          <span>
            <small className="muted">Losers</small>
            <br />
            <TeamNames data={data} ids={outcome.losers} />
          </span>
        </div>
      </div>
      <div className="row-end">
        <button className="btn btn-lg" onClick={onBack}>
          <Icon name="back" /> Change
        </button>
        <button className="btn btn-lg btn-primary" onClick={onSave}>
          Save result
        </button>
      </div>
    </>
  );
}
