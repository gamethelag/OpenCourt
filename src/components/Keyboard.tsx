// On-screen keyboard and number pad, for a wall-mounted touchscreen with no physical keyboard.
import { Icon } from './Icon';

const ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

export function Keyboard({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  // Capitalise automatically at the start of each word.
  const shift = value.length === 0 || value.endsWith(' ') || value.endsWith('-');
  const type = (ch: string) => onChange(value + (shift ? ch.toUpperCase() : ch.toLowerCase()));
  return (
    <div className="keyboard">
      {ROWS.map((row, i) => (
        <div className="kb-row" key={row}>
          {row.split('').map((ch) => (
            <button key={ch} className="kb-key" onClick={() => type(ch)}>
              {shift || i === 0 ? ch : ch.toLowerCase()}
            </button>
          ))}
          {i === 3 && (
            <>
              <button className="kb-key" onClick={() => onChange(value + '-')}>-</button>
              <button className="kb-key" onClick={() => onChange(value + "'")}>'</button>
            </>
          )}
        </div>
      ))}
      <div className="kb-row">
        <button className="kb-key kb-wide" onClick={() => onChange(value.slice(0, -1))}>Delete</button>
        <button className="kb-key kb-space" onClick={() => onChange(value + ' ')}>Space</button>
        <button className="kb-key kb-wide" onClick={() => onChange('')}>Clear</button>
      </div>
    </div>
  );
}

export function NumberPad({ onDigit, onBack, onClear }: { onDigit: (d: string) => void; onBack: () => void; onClear: () => void }) {
  return (
    <div className="numpad">
      {'123456789'.split('').map((d) => (
        <button key={d} className="kb-key" onClick={() => onDigit(d)}>{d}</button>
      ))}
      <button className="kb-key" onClick={onClear}>Clear</button>
      <button className="kb-key" onClick={() => onDigit('0')}>0</button>
      <button className="kb-key" onClick={onBack} aria-label="Delete"><Icon name="backspace" /></button>
    </div>
  );
}
