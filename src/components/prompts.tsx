// Touch-friendly replacements for prompt() and confirm(), usable from anywhere:
//   const name = await askText({ title: 'Guest name' });
//   if (await askConfirm({ title: 'End the night?' })) ...
import { useState, type CSSProperties } from 'react';
import { create } from 'zustand';
import { useIsPhone } from '../hooks/hooks';
import { Keyboard, NumberPad } from './Keyboard';
import { Modal } from './Modal';

type Prompt =
  | { kind: 'text'; title: string; initial: string; placeholder?: string; confirmLabel: string; resolve: (v?: string) => void }
  | { kind: 'number'; title: string; initial: string; resolve: (v?: string) => void }
  | { kind: 'confirm'; title: string; message?: string; confirmLabel: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: 'choice'; title: string; message?: string; options: { value: string; label: string }[]; resolve: (v?: string) => void }
  | { kind: 'players'; title: string; message?: string; candidates: PlayerOption[]; initial: string[]; resolve: (v?: string[]) => void };

export interface PlayerOption {
  id: string;
  label: string;
  note?: string;
  style?: CSSProperties;
}

const usePrompt = create<{ prompt?: Prompt; key: number }>(() => ({ key: 0 }));
const show = (prompt: Prompt) => {
  // A new prompt replaces any open one, which counts as cancelled.
  const old = usePrompt.getState().prompt;
  if (old?.kind === 'confirm') old.resolve(false);
  else old?.resolve(undefined);
  usePrompt.setState((s) => ({ prompt, key: s.key + 1 }));
};

export function askText(o: { title: string; initial?: string; placeholder?: string; confirmLabel?: string }) {
  return new Promise<string | undefined>((resolve) =>
    show({ kind: 'text', initial: '', confirmLabel: 'Done', ...o, resolve }),
  );
}

export function askNumber(o: { title: string; initial?: number }) {
  return new Promise<number | undefined>((resolve) =>
    show({
      kind: 'number',
      title: o.title,
      initial: o.initial != null ? String(o.initial) : '',
      resolve: (v) => resolve(v === undefined || v === '' ? undefined : Number(v)),
    }),
  );
}

/** Asks for a PIN; resolves to the digits typed (as a string, to keep leading zeros). */
export function askPin(title: string) {
  return new Promise<string | undefined>((resolve) =>
    show({ kind: 'number', title, initial: '', resolve }),
  );
}

/** Asks the user to tap any number of players. Resolves to their ids, or undefined if closed. */
export function askPlayers(o: { title: string; message?: string; candidates: PlayerOption[]; initial?: string[] }) {
  return new Promise<string[] | undefined>((resolve) => show({ kind: 'players', initial: [], ...o, resolve }));
}

/** Asks the user to tap one of a few options. Resolves to its value, or undefined if closed. */
export function askChoice<T extends string>(o: { title: string; message?: string; options: { value: T; label: string }[] }) {
  return new Promise<T | undefined>((resolve) => show({ kind: 'choice', ...o, resolve: (v) => resolve(v as T | undefined) }));
}

export function askConfirm(o: { title: string; message?: string; confirmLabel?: string; danger?: boolean }) {
  return new Promise<boolean>((resolve) =>
    show({ kind: 'confirm', confirmLabel: 'Yes', ...o, resolve }),
  );
}

export function PromptHost() {
  const { prompt, key } = usePrompt();
  // A new key per prompt gives each one fresh state.
  return prompt ? <PromptView key={key} prompt={prompt} /> : null;
}

function PromptView({ prompt }: { prompt: Prompt }) {
  const phone = useIsPhone(); // phones have their own keyboard
  const [value, setValue] = useState(prompt.kind === 'text' || prompt.kind === 'number' ? prompt.initial : '');

  const close = (result?: string | boolean | string[]) => {
    usePrompt.setState({ prompt: undefined });
    if (prompt.kind === 'confirm') prompt.resolve(result === true);
    else if (prompt.kind === 'players') prompt.resolve(Array.isArray(result) ? result : undefined);
    else prompt.resolve(typeof result === 'string' ? result : undefined);
  };

  if (prompt.kind === 'players') return <PlayersView prompt={prompt} onDone={close} />;

  if (prompt.kind === 'choice') {
    return (
      <Modal title={prompt.title} onClose={() => close()}>
        {prompt.message && <p className="lead">{prompt.message}</p>}
        <div className="stack">
          {prompt.options.map((o) => (
            <button key={o.value} className="btn btn-lg btn-block" onClick={() => close(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      </Modal>
    );
  }

  if (prompt.kind === 'confirm') {
    return (
      <Modal title={prompt.title} onClose={() => close(false)}>
        {prompt.message && <p className="lead">{prompt.message}</p>}
        <div className="row-end">
          <button className="btn btn-lg" onClick={() => close(false)}>No, go back</button>
          <button className={`btn btn-lg ${prompt.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)}>
            {prompt.confirmLabel}
          </button>
        </div>
      </Modal>
    );
  }

  if (prompt.kind === 'number') {
    return (
      <Modal title={prompt.title} onClose={() => close()}>
        <div className="big-display">{value || '\u00a0'}</div>
        <NumberPad
          onDigit={(d) => setValue((v) => (v.length < 8 ? v + d : v))}
          onBack={() => setValue((v) => v.slice(0, -1))}
          onClear={() => setValue('')}
        />
        <div className="row-end">
          <button className="btn btn-lg" onClick={() => close()}>Cancel</button>
          <button className="btn btn-lg btn-primary" onClick={() => close(value)}>OK</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={prompt.title} onClose={() => close()} wide>
      <input
        className="text-display"
        value={value}
        placeholder={prompt.placeholder}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && value.trim() && close(value)}
        inputMode={phone ? 'text' : 'none'}
        autoCapitalize="words"
        autoFocus
      />
      {!phone && <Keyboard value={value} onChange={setValue} />}
      <div className="row-end">
        <button className="btn btn-lg" onClick={() => close()}>Cancel</button>
        <button className="btn btn-lg btn-primary" disabled={!value.trim()} onClick={() => close(value)}>
          {prompt.confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

function PlayersView({ prompt, onDone }: { prompt: Extract<Prompt, { kind: 'players' }>; onDone: (r?: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>(prompt.initial);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <Modal title={prompt.title} onClose={() => onDone()} wide>
      {prompt.message && <p className="lead">{prompt.message}</p>}
      <div className="tile-grid players-grid">
        {prompt.candidates.map((c) => (
          <button key={c.id} className={`tile ${picked.includes(c.id) ? 'selected' : ''}`} onClick={() => toggle(c.id)}>
            <span className="tile-name">
              <span className="name-tag" style={c.style}>{c.label}</span>
            </span>
            {c.note && <small>{c.note}</small>}
          </button>
        ))}
      </div>
      <div className="row-end">
        <span className="muted">{picked.length} chosen</span>
        <button className="btn btn-lg" onClick={() => onDone()}>Cancel</button>
        <button className="btn btn-lg btn-primary" onClick={() => onDone(picked)}>Done</button>
      </div>
    </Modal>
  );
}
