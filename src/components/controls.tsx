import { useState, type CSSProperties, type ReactNode } from 'react';
import type { AppState, Game, Id } from '../domain/types';

export function nameOf(data: AppState, id: Id): string {
  return data.members.find((m) => m.id === id)?.name ?? 'Unknown';
}

/** Black or white, whichever reads better on the given colour. */
export function textOn(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? '#14211b' : '#ffffff';
}

/** A player's colour (by gender and member/guest), if colours are on and their gender is set. */
export function playerColour(data: AppState, id: Id): string | undefined {
  const c = data.settings.colours;
  const m = data.members.find((x) => x.id === id);
  if (!c.enabled || !m?.gender) return undefined;
  if (m.gender === 'male') return m.guest ? c.maleGuest : c.maleMember;
  return m.guest ? c.femaleGuest : c.femaleMember;
}

/** CSS variables that colour a name tag or chip for this player. */
export function tagStyle(data: AppState, id: Id): CSSProperties {
  const bg = playerColour(data, id);
  return bg ? ({ '--tag-bg': bg, '--tag-fg': textOn(bg) } as CSSProperties) : {};
}

/** A small coloured badge with M or F for a player, or nothing if they have no colour. */
export function Chip({ data, id }: { data: AppState; id: Id }) {
  if (!playerColour(data, id)) return null;
  const gender = data.members.find((m) => m.id === id)?.gender;
  return (
    <span className="chip" style={tagStyle(data, id)} title={gender === 'female' ? 'Female' : 'Male'}>
      {gender === 'female' ? 'F' : 'M'}
    </span>
  );
}

/** A player's name as a tag: in their colour, or plain white with a border if they have none. */
export function NameTag({ data, id, short }: { data: AppState; id: Id; short?: boolean }) {
  const coloured = !!playerColour(data, id);
  const name = nameOf(data, id);
  return (
    <span className={`name-tag ${coloured ? '' : 'plain'}`} style={coloured ? tagStyle(data, id) : undefined} title={name}>
      {short ? name.split(' ')[0] : name}
    </span>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode }) {
  return (
    <button className={`toggle ${checked ? 'on' : ''}`} role="switch" aria-checked={checked} onClick={() => onChange(!checked)}>
      <span className="toggle-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <span className="toggle-track">
        <span className="toggle-thumb" />
      </span>
    </button>
  );
}

export function Stepper({ label, value, min, max, onChange, format }: { label: ReactNode; value: number; min: number; max: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  return (
    <div className="stepper">
      <span>{label}</span>
      <div className="stepper-controls">
        <button className="btn" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="Less">−</button>
        <output>{format ? format(value) : value}</output>
        <button className="btn" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="More">+</button>
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? 'active' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A game's players: "A & B v C & D", or a plain list when pairs are decided on court. */
export function GamePlayers({ data, game }: { data: AppState; game: Game }) {
  if (game.teamsPending) {
    return (
      <span className="team-names">
        {[...game.teamA, ...game.teamB].map((id, i) => (
          <span key={id}>
            {i > 0 && ', '}
            <NameTag data={data} id={id} />
          </span>
        ))}
        <span className="tag">pairs on court</span>
      </span>
    );
  }
  return (
    <>
      <TeamNames data={data} ids={game.teamA} />
      <span className="vs">v</span>
      <TeamNames data={data} ids={game.teamB} />
    </>
  );
}

/** Player names for one side, e.g. "Alice & Bob". */
export function TeamNames({ data, ids }: { data: AppState; ids: Id[] }) {
  return (
    <span className="team-names">
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 && <span className="amp"> & </span>}
          <NameTag data={data} id={id} />
        </span>
      ))}
    </span>
  );
}

/** A small ⓘ button that shows an explanation on hover, or on tap (touchscreens have no hover). */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="info-tip" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" className="info-tip-btn" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)}>
        i
      </button>
      {open && (
        <span className="info-tip-pop" role="tooltip">
          {children}
        </span>
      )}
    </span>
  );
}
