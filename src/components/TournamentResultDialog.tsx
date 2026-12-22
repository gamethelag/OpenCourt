import { useState } from 'react';
import { bestOf, entryOf, roundName, winsToTake } from '../domain/tournament';
import type { Side, Tournament, TournamentMatch } from '../domain/types';
import { useData } from '../hooks/hooks';
import { recordTournamentGame } from '../store/actions';
import { TeamNames } from './controls';
import { Modal } from './Modal';
import { ScoreEntry, type Outcome } from './ResultDialog';

/**
 * Game over for a tournament match: tap the winners (and type the losers’ score
 * if the club records points). Best of three stays open for the next game until
 * one side has won two.
 */
export function TournamentResultDialog({ tournamentId, matchId, onClose }: { tournamentId: string; matchId: string; onClose: () => void }) {
  const data = useData();
  const t = data.tournaments.find((x) => x.id === tournamentId) as Tournament | undefined;
  const m = t?.matches.find((x) => x.id === matchId) as TournamentMatch | undefined;
  const [winner, setWinner] = useState<Side>();
  if (!t || !m || m.status !== 'playing') return null;

  const a = entryOf(t, m.entryA)!.players;
  const b = entryOf(t, m.entryB)!.players;
  const gamesA = m.games.filter((g) => g.winner === 'A').length;
  const gamesB = m.games.filter((g) => g.winner === 'B').length;
  const games = bestOf(t, m);
  const multi = games > 1;
  const need = winsToTake(games);
  const court = data.courts.find((c) => c.id === data.games.find((g) => g.id === m.gameId)?.courtId)?.name ?? 'Court';
  // Tournaments always ask for the score: ties are decided on points difference.
  const points = true;

  const save = (side: Side, scores?: { winners: number; losers: number }) => {
    const ok = recordTournamentGame(t.id, m.id, {
      winner: side,
      scoreA: scores ? (side === 'A' ? scores.winners : scores.losers) : undefined,
      scoreB: scores ? (side === 'A' ? scores.losers : scores.winners) : undefined,
    });
    if (!ok) return;
    setWinner(undefined);
    // Best of 3 or 5: until one side has won enough games, stay open for the next game.
    const wonA = gamesA + (side === 'A' ? 1 : 0);
    const wonB = gamesB + (side === 'B' ? 1 : 0);
    if (!multi || Math.max(wonA, wonB) >= need) onClose();
  };

  const outcome: Outcome | undefined = winner ? { winners: winner === 'A' ? a : b, losers: winner === 'A' ? b : a } : undefined;

  return (
    <Modal title={`${court}: ${t.groups?.find((g) => g.id === m.groupId)?.name ? `${t.groups.find((g) => g.id === m.groupId)!.name} · ` : ''}${roundName(t, m.round, m.stage)}${multi ? ` · game ${m.games.length + 1}` : ''}`} onClose={onClose} wide>
      {multi && (
        <p className="lead">
          Best of {games} · games so far <strong>{gamesA}–{gamesB}</strong>
        </p>
      )}
      {!outcome ? (
        <>
          <p className="lead">{multi ? 'Who won this game?' : 'Tap the winners.'}</p>
          <div className="winner-choice">
            <button className="winner-btn" onClick={() => (points ? setWinner('A') : save('A'))}>
              <TeamNames data={data} ids={a} />
            </button>
            <span className="vs">v</span>
            <button className="winner-btn" onClick={() => (points ? setWinner('B') : save('B'))}>
              <TeamNames data={data} ids={b} />
            </button>
          </div>
        </>
      ) : (
        <ScoreEntry outcome={outcome} onBack={() => setWinner(undefined)} onSave={(s) => save(winner!, s)} />
      )}
    </Modal>
  );
}
