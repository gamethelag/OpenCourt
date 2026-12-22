import type { Id } from '../domain/types';
import { useData } from '../hooks/hooks';

/**
 * Courts laid out as they are in the hall (same rows and columns as the Courts
 * page), each a tile to tap on or off. Closed and reserved courts aren't offered.
 */
export function CourtPicker({ selected, onToggle, note }: { selected: Id[]; onToggle: (id: Id) => void; note?: (id: Id) => string | undefined }) {
  const data = useData();
  const { courtRows, courtCols } = data.settings;
  return (
    <div className="court-picker" style={{ gridTemplateColumns: `repeat(${courtCols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${courtRows}, auto)` }}>
      {data.courts.map((c) => {
        const usable = c.enabled && !c.reservation;
        return (
          <button
            key={c.id}
            className={`tile court-pick ${selected.includes(c.id) ? 'selected' : ''}`}
            style={{ gridRow: c.row + 1, gridColumn: c.col + 1 }}
            disabled={!usable}
            onClick={() => onToggle(c.id)}
          >
            <span className="tile-name">{c.name}</span>
            <small>{!usable ? (c.reservation ? c.reservation.label : 'closed') : note?.(c.id)}</small>
          </button>
        );
      })}
    </div>
  );
}
