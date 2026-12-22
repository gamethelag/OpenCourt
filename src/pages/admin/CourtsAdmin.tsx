import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { CourtMarkings } from '../../components/CourtMarkings';
import { Stepper } from '../../components/controls';
import { Icon } from '../../components/Icon';
import { askConfirm, askText } from '../../components/prompts';
import { releaseFlow, reserveFlow } from '../../components/reserve';
import type { Court, Id } from '../../domain/types';
import { useData } from '../../hooks/hooks';
import { addCourt, placeCourt, removeCourt, renumberCourts, setCourtLayout, updateCourt } from '../../store/actions';

const MAX = 10;

interface Drag {
  courtId: Id;
  name: string;
  /** Pointer position, for the floating copy. */
  x: number;
  y: number;
  /** Where the pointer went down; the drag starts once it has moved a little. */
  startX: number;
  startY: number;
  active: boolean;
  target?: { row: number; col: number };
}

/**
 * Layout editor: lay the courts out as they are in the hall. Drag a court to
 * another space (it snaps to the grid; dropping on a court swaps them). While
 * dragging, an extra row (bottom) and column (right) appear so the hall can grow;
 * rows and columns left empty are removed automatically.
 */
export function CourtsAdmin() {
  const data = useData();
  const { courtRows: rows, courtCols: cols } = data.settings;
  const [drag, setDrag] = useState<Drag>();
  const dragRef = useRef<Drag | undefined>(undefined);
  const at = (row: number, col: number) => data.courts.find((c) => c.row === row && c.col === col);

  const update = (d: Drag | undefined) => {
    dragRef.current = d;
    setDrag(d);
  };

  const resize = async (r: number, c: number) => {
    const lost = data.courts.filter((x) => x.row >= r || x.col >= c);
    if (lost.length) {
      const ok = await askConfirm({
        title: `Remove ${lost.map((x) => x.name).join(', ')}?`,
        message: 'Making the grid smaller removes the courts outside it. Any game on them moves to the front of Next up.',
        confirmLabel: 'Remove',
        danger: true,
      });
      if (!ok) return;
    }
    setCourtLayout(r, c);
  };

  // --- Dragging (pointer events, so it works with touch and mouse alike) ---
  const onPointerDown = (e: ReactPointerEvent, court: Court) => {
    if ((e.target as HTMLElement).closest('button, input')) return; // buttons keep working
    try {
      e.currentTarget.setPointerCapture(e.pointerId); // keep receiving moves even off the card
    } catch {
      /* some pointers (e.g. synthetic ones) can't be captured; dragging still works within the grid */
    }
    update({ courtId: court.id, name: court.name, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, active: false });
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const active = d.active || Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 8;
    let target: Drag['target'];
    if (active) {
      const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-cell]');
      if (cell) target = { row: Number(cell.dataset.row), col: Number(cell.dataset.col) };
    }
    update({ ...d, x: e.clientX, y: e.clientY, active, target });
  };

  const onPointerUp = () => {
    const d = dragRef.current;
    update(undefined);
    if (!d?.active || !d.target) return;
    const { row, col } = d.target;
    const court = data.courts.find((c) => c.id === d.courtId);
    if (!court || (court.row === row && court.col === col)) return;
    placeCourt(d.courtId, row, col); // grows the hall if needed and removes emptied rows/columns
  };

  const dragging = drag?.active;
  // A new row along the bottom and a new column on the right are always there (within the size limit):
  // tap a space in them to add a court, or drag a court onto them.
  const showRows = rows < MAX ? rows + 1 : rows;
  const showCols = cols < MAX ? cols + 1 : cols;
  const spaces = Array.from({ length: showRows * showCols }, (_, i) => ({ row: Math.floor(i / showCols), col: i % showCols }));

  return (
    <section>
      <div className="row-between">
        <div className="row">
          <Stepper label="Rows" value={rows} min={1} max={MAX} onChange={(r) => resize(r, cols)} />
          <Stepper label="Columns" value={cols} min={1} max={MAX} onChange={(c) => resize(rows, c)} />
        </div>
        <div className="row">
          <button className="btn" onClick={renumberCourts}>Number courts in order</button>
          <button className="btn" onClick={() => setCourtLayout(rows, cols, true)}>Fill every space with a court</button>
        </div>
      </div>
      <p className="muted">
        {dragging
          ? `Drop ${drag.name} in a space. Dropping on another court swaps them; the dashed row and column add space. Empty rows and columns are removed.`
          : `${data.courts.length} courts. Drag courts to lay them out as they are in the hall, seen from this screen. Tap an empty space (or the new row or column) to add a court there; tap a court’s name to rename it.`}
      </p>
      <div
        className={`layout-grid ${dragging ? 'is-dragging' : ''}`}
        style={{
          // The extra column and row are narrow strips, so the existing courts barely move when a drag starts.
          gridTemplateColumns: `repeat(${cols}, minmax(var(--court-min, 0px), 1fr))${showCols > cols ? ' var(--extra-col, 120px)' : ''}`,
          gridTemplateRows: `repeat(${rows}, minmax(var(--court-row, 150px), 1fr))${showRows > rows ? ' var(--extra-row, 100px)' : ''}`,
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => update(undefined)}
      >
        {spaces.map(({ row, col }) => {
          const court = at(row, col);
          const style: CSSProperties = { gridRow: row + 1, gridColumn: col + 1 };
          const isTarget = dragging && drag.target?.row === row && drag.target?.col === col;
          const extra = row >= rows || col >= cols;
          const cellProps = { 'data-cell': '', 'data-row': row, 'data-col': col };
          if (court) {
            return (
              <CourtCell
                key={court.id}
                court={court}
                style={style}
                cellProps={cellProps}
                lifted={dragging && drag.courtId === court.id}
                target={!!isTarget}
                onPointerDown={(e) => onPointerDown(e, court)}
              />
            );
          }
          return (
            <button
              key={`${row}-${col}`}
              {...cellProps}
              style={style}
              className={`layout-cell empty ${extra ? 'extra' : ''} ${isTarget ? 'target' : ''}`}
              onClick={() => !dragging && addCourt(row, col)}
            >
              {extra ? (
                <>
                  <Icon name="plus" size={18} /> {row >= rows && col >= cols ? 'Row and column' : row >= rows ? 'New row' : 'New column'}
                </>
              ) : dragging ? (
                ''
              ) : (
                <>
                  <Icon name="plus" /> Add court
                </>
              )}
            </button>
          );
        })}
      </div>
      {dragging && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>
          {drag.name}
        </div>
      )}
    </section>
  );
}

function CourtCell({
  court,
  style,
  cellProps,
  lifted,
  target,
  onPointerDown,
}: {
  court: Court;
  style: CSSProperties;
  cellProps: Record<string, string | number>;
  lifted?: boolean;
  target?: boolean;
  onPointerDown: (e: ReactPointerEvent) => void;
}) {
  const rename = async () => {
    const name = await askText({ title: 'Court name', initial: court.name, confirmLabel: 'Save' });
    if (name) updateCourt(court.id, { name });
  };
  const remove = async () => {
    const ok = await askConfirm({
      title: `Remove ${court.name}?`,
      message: 'Any game on it moves to the front of Next up.',
      confirmLabel: 'Remove court',
      danger: true,
    });
    if (ok) removeCourt(court.id);
  };
  return (
    <div
      {...cellProps}
      className={`layout-cell court-cell ${court.enabled ? '' : 'closed'} ${lifted ? 'lifted' : ''} ${target ? 'target' : ''}`}
      style={style}
      onPointerDown={onPointerDown}
    >
      <CourtMarkings />
      <div className="court-cell-content">
        <button className="link-btn court-name-btn" onClick={rename}>{court.name}</button>
        <div className="row">
          <button className={`btn ${court.enabled ? '' : 'btn-accent'}`} onClick={() => updateCourt(court.id, { enabled: !court.enabled })}>
            {court.enabled ? 'Open' : 'Closed'}
          </button>
          {court.reservation ? (
            <button className="btn" onClick={() => releaseFlow(court.id)}>Release ({court.reservation.label})</button>
          ) : (
            <button className="btn" onClick={() => reserveFlow(court.id)}>Reserve</button>
          )}
          <button className="btn btn-danger" onClick={remove}>Remove</button>
        </div>
      </div>
      <span className="drag-hint" aria-hidden>
        <Icon name="move" size={18} /> drag
      </span>
    </div>
  );
}
