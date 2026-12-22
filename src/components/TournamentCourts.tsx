import { useState } from 'react';
import type { Tournament } from '../domain/types';
import { useData } from '../hooks/hooks';
import { setTournamentCourts } from '../store/actions';
import { CourtPicker } from './CourtPicker';
import { Modal } from './Modal';
import { toast } from './Toast';

/**
 * Give courts to, or take them back from, a running tournament: e.g. once the
 * group stage is over, hand the spare courts back to the pegboard.
 */
export function TournamentCourts({ t, onClose }: { t: Tournament; onClose: () => void }) {
  const data = useData();
  const [chosen, setChosen] = useState<string[]>(t.courtIds);
  const usable = data.courts.filter((c) => c.enabled && !c.reservation);
  const tournamentGameOn = (courtId: string) =>
    data.games.some((g) => g.status === 'playing' && g.courtId === courtId && g.tournamentId === t.id);
  const pegboardGameOn = (courtId: string) =>
    data.games.some((g) => g.status === 'playing' && g.courtId === courtId && !g.tournamentId);

  const save = () => {
    if (setTournamentCourts(t.id, chosen)) {
      const back = t.courtIds.filter((id) => !chosen.includes(id)).length;
      const added = chosen.filter((id) => !t.courtIds.includes(id)).length;
      toast(
        [added && `${added} court${added === 1 ? '' : 's'} added`, back && `${back} given back to the pegboard`].filter(Boolean).join(', ') || 'No change.',
      );
      onClose();
    }
  };

  return (
    <Modal title={`Courts for ${t.name}`} onClose={onClose} wide>
      <p className="lead">Tap courts to give them to the tournament or back to the pegboard.</p>
      <CourtPicker
        selected={chosen}
        onToggle={(id) => setChosen((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))}
        note={(id) =>
          chosen.includes(id)
            ? tournamentGameOn(id)
              ? 'tournament match on'
              : 'tournament'
            : tournamentGameOn(id)
              ? 'back to pegboard after this match'
              : pegboardGameOn(id)
                ? 'pegboard game on; joins after it'
                : 'pegboard'
        }
      />
      <p className="muted">
        {chosen.length} for the tournament, {usable.length - chosen.length} for the pegboard. A match already on a court
        always finishes there first.
      </p>
      <div className="row-end">
        <button className="btn btn-lg" onClick={onClose}>Cancel</button>
        <button className="btn btn-lg btn-primary" disabled={!chosen.length} onClick={save}>Save</button>
      </div>
    </Modal>
  );
}
