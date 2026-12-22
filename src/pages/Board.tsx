import { useState } from 'react';
import { CheckInOverlay } from '../components/CheckInOverlay';
import { CourtGrid } from '../components/CourtGrid';
import { PlayingList } from '../components/PlayingList';
import { TournamentUpNext } from '../components/TournamentUpNext';
import { useData } from '../hooks/hooks';
import { NextUpList } from '../components/NextUpList';
import { PickGameDialog } from '../components/PickGameDialog';
import { QueuePanel } from '../components/QueuePanel';
import { ResultDialog } from '../components/ResultDialog';
import { TournamentResultDialog } from '../components/TournamentResultDialog';
import type { Game } from '../domain/types';

/** The main screen: courts on the left, queue and attendees on the right. */
export function Board() {
  const [picking, setPicking] = useState(false);
  const [checkIn, setCheckIn] = useState<'arrive' | 'leave'>();
  const [resultFor, setResultFor] = useState<Game>();
  const data = useData();
  const showCourts = data.settings.showCourts;
  // Phones only have room for one side at a time; phone.css hides the other.
  const [view, setView] = useState<'courts' | 'queue'>(data.currentSessionId ? 'courts' : 'queue');

  return (
    <div className={`board show-${view}`}>
      <div className="board-tabs">
        <button className={view === 'courts' ? 'active' : ''} onClick={() => setView('courts')}>
          Courts
        </button>
        <button className={view === 'queue' ? 'active' : ''} onClick={() => setView('queue')}>
          Queue ({data.presence.queue.length})
        </button>
      </div>
      <div className="board-main">
        <div className="next-up-stack">
          <NextUpList />
          <TournamentUpNext />
        </div>
        {showCourts ? <CourtGrid onResult={setResultFor} /> : <PlayingList onResult={setResultFor} />}
      </div>
      <QueuePanel onPick={() => setPicking(true)} onCheckIn={() => setCheckIn('arrive')} onLeave={() => setCheckIn('leave')} />

      {picking && <PickGameDialog onClose={() => setPicking(false)} />}
      {checkIn && <CheckInOverlay mode={checkIn} onClose={() => setCheckIn(undefined)} />}
      {resultFor &&
        (resultFor.tournamentId ? (
          <TournamentResultDialog
            key={resultFor.id}
            tournamentId={resultFor.tournamentId}
            matchId={resultFor.id.replace(/-game$/, '')}
            onClose={() => setResultFor(undefined)}
          />
        ) : (
          <ResultDialog key={resultFor.id} game={resultFor} onClose={() => setResultFor(undefined)} />
        ))}
    </div>
  );
}
