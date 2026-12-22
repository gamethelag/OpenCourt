import { useState } from 'react';
import { CheckInOverlay } from '../components/CheckInOverlay';
import { CourtGrid } from '../components/CourtGrid';
import { PlayingList } from '../components/PlayingList';
import { useData } from '../hooks/hooks';
import { NextUpList } from '../components/NextUpList';
import { PickGameDialog } from '../components/PickGameDialog';
import { QueuePanel } from '../components/QueuePanel';
import { ResultDialog } from '../components/ResultDialog';
import type { Game } from '../domain/types';

/** The main screen: courts on the left, queue and attendees on the right. */
export function Board() {
  const [picking, setPicking] = useState(false);
  const [checkIn, setCheckIn] = useState<'arrive' | 'leave'>();
  const [resultFor, setResultFor] = useState<Game>();
  const showCourts = useData().settings.showCourts;

  return (
    <div className="board">
      <div className="board-main">
        <NextUpList />
        {showCourts ? <CourtGrid onResult={setResultFor} /> : <PlayingList onResult={setResultFor} />}
      </div>
      <QueuePanel onPick={() => setPicking(true)} onCheckIn={() => setCheckIn('arrive')} onLeave={() => setCheckIn('leave')} />

      {picking && <PickGameDialog onClose={() => setPicking(false)} />}
      {checkIn && <CheckInOverlay mode={checkIn} onClose={() => setCheckIn(undefined)} />}
      {resultFor && <ResultDialog key={resultFor.id} game={resultFor} onClose={() => setResultFor(undefined)} />}
    </div>
  );
}
