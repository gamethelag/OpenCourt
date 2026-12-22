import { useState, type CSSProperties, type ReactNode } from 'react';
import { TournamentSetup } from '../../components/TournamentSetup';
import { describeGame } from '../../callout/calloutQueue';
import { playChime } from '../../callout/chime';
import { speak } from '../../callout/speech';
import { Segmented, Stepper, textOn, Toggle } from '../../components/controls';
import { Icon } from '../../components/Icon';
import { askPin } from '../../components/prompts';
import { toast } from '../../components/Toast';
import { BADMINTON_RULES } from '../../domain/scoring';
import type { Game } from '../../domain/types';
import { useData } from '../../hooks/hooks';
import { updateSettings } from '../../store/actions';
import { showError } from '../../store/store';

/** One card of settings: a title, a one-line purpose, then its controls. */
function Section({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <div className="settings-intro">
        <h2>{title}</h2>
        <p>{intro}</p>
      </div>
      <div className="settings-body">{children}</div>
    </section>
  );
}

/** A small heading inside a card. */
const Sub = ({ children }: { children: ReactNode }) => <h3 className="settings-sub">{children}</h3>;

/** Settings that only matter when the one above is on, shown indented beneath it. */
const Then = ({ show, children }: { show: boolean; children: ReactNode }) => (show ? <div className="settings-then">{children}</div> : null);

const COLOUR_KEYS = [
  ['maleMember', 'Male members'],
  ['maleGuest', 'Male guests'],
  ['femaleMember', 'Female members'],
  ['femaleGuest', 'Female guests'],
] as const;

export function SettingsAdmin() {
  const data = useData();
  const s = data.settings;
  const [setup, setSetup] = useState(false);
  const running = data.tournaments.find((t) => t.status === 'running');
  const f = s.features;

  const testCallout = async () => {
    const sample: Game = { id: 'test', sessionId: '', mode: 'doubles', teamA: [], teamB: [], status: 'playing', courtId: data.courts[0]?.id, createdAt: 0 };
    const c = describeGame(data, sample);
    if (s.callout.chime) await playChime();
    if (s.callout.voice) await speak(`${c.courtName}. This is a test call-out.`);
  };

  const setPin = async () => {
    const pin = await askPin('New admin PIN (4–8 digits)');
    if (pin === undefined) return;
    if (pin.length < 4) return showError('Use at least 4 digits.');
    const again = await askPin('Type the PIN again');
    if (again !== pin) return showError('The PINs did not match.');
    if (updateSettings({ adminPin: pin })) toast('Admin PIN set.');
  };

  return (
    <div className="settings">
      {/* Left: the night and the board. Middle: making games. Right: after each game. */}
      <div className="settings-col">
        <Section title="The evening" intro="The pegboard runs every night; a tournament can use some or all of the courts alongside it.">
          <div className="settings-actions">
            {running ? (
              <button className="btn btn-primary" onClick={() => (window.location.hash = 'tournament')}>
                Open {running.name}
              </button>
            ) : (
              <button className="btn btn-accent" disabled={!data.currentSessionId} onClick={() => setSetup(true)}>
                Set up a tournament
              </button>
            )}
            {!data.currentSessionId && <span className="muted small">Starts once the club night is running.</span>}
          </div>
          {setup && (
            <TournamentSetup
              onClose={() => setSetup(false)}
              onStarted={() => {
                setSetup(false);
                window.location.hash = 'tournament';
              }}
            />
          )}
        </Section>

        <Section title="Players on the board" intro="How names and games look on the big screen.">
          <Toggle
            label="Player colours"
            hint="By male/female and member/guest, like coloured pegs."
            checked={s.colours.enabled}
            onChange={(enabled) => updateSettings({ colours: { ...s.colours, enabled } })}
          />
          <Then show={s.colours.enabled}>
            <div className="colour-grid">
              {COLOUR_KEYS.map(([key, label]) => (
                <label key={key} className="colour-field">
                  <span className="court-player" style={{ '--tag-bg': s.colours[key], '--tag-fg': textOn(s.colours[key]) } as CSSProperties}>
                    {label}
                  </span>
                  <input type="color" value={s.colours[key]} onChange={(e) => updateSettings({ colours: { ...s.colours, [key]: e.target.value } })} />
                </label>
              ))}
            </div>
          </Then>
          <Toggle
            label="Show court numbers"
            hint="Off: games are one list, called to “the next free court”."
            checked={s.showCourts}
            onChange={(showCourts) => updateSettings({ showCourts })}
          />
        </Section>

        <Section title="Court reservations" intro="E.g. team practice. Court layout is in the Courts tab.">
          <Toggle
            label="Ask how long reservations last"
            hint="Off: reserved until someone taps Release."
            checked={s.askReservationLength}
            onChange={(askReservationLength) => updateSettings({ askReservationLength })}
          />
          <Then show={s.askReservationLength}>
            <div className="field inline-field">
              <span>Slot length</span>
              <Segmented
                value={String(s.slotMinutes) as '30' | '40' | '45' | '60'}
                onChange={(v) => updateSettings({ slotMinutes: Number(v) })}
                options={[
                  { value: '30', label: '30' },
                  { value: '40', label: '40' },
                  { value: '45', label: '45' },
                  { value: '60', label: '60 min' },
                ]}
              />
            </div>
          </Then>
        </Section>

        <Section title="Admin lock" intro="A simple lock so players can’t change settings by accident.">
          <div className="settings-actions">
            <button className="btn" onClick={setPin}>
              <Icon name="lock" /> {s.adminPin ? 'Change PIN' : 'Set a PIN'}
            </button>
            {s.adminPin && (
              <button className="btn btn-danger" onClick={() => updateSettings({ adminPin: '' })}>
                Remove PIN
              </button>
            )}
          </div>
        </Section>
      </div>

      <div className="settings-col">
        <Section title="Who gets picked" intro="The picking mode itself (Pick, Random, Balanced) is switched on the board.">
          <Toggle
            label="Put the next players in the queue first"
            hint="Off: everyone waiting is shown equally."
            checked={s.pickWindowEnabled}
            onChange={(pickWindowEnabled) => updateSettings({ pickWindowEnabled })}
          />
          <Then show={s.pickWindowEnabled}>
            <Stepper label="How many players" value={s.pickWindowSize} min={1} max={40} onChange={(pickWindowSize) => updateSettings({ pickWindowSize })} />
            <Toggle
              label="Strict limit"
              hint="Players further back can’t be picked."
              checked={s.pickWindowStrict}
              onChange={(pickWindowStrict) => updateSettings({ pickWindowStrict })}
            />
          </Then>
          <Toggle
            label="Gender-balanced games"
            hint="Random: all-male, all-female or mixed v mixed only."
            checked={s.genderBalance}
            onChange={(genderBalance) => updateSettings({ genderBalance })}
          />
          <AutoPickControl />
        </Section>

        <Section title="Games and Next up" intro="How games are put together and queued.">
          <Sub>Format</Sub>
          <Toggle label="Allow singles games" hint="Off: every game is doubles." checked={s.allowSingles} onChange={(allowSingles) => updateSettings({ allowSingles })} />
          <Then show={s.allowSingles}>
            <div className="field inline-field">
              <span>Default format</span>
              <Segmented
                value={s.mode}
                onChange={(mode) => updateSettings({ mode })}
                options={[
                  { value: 'doubles', label: 'Doubles' },
                  { value: 'singles', label: 'Singles' },
                ]}
              />
            </div>
          </Then>
          <Sub>Pairs</Sub>
          <Toggle
            label="Suggest even teams"
            hint="Pick mode pre-selects the most even pairing."
            checked={s.autoBalance}
            onChange={(autoBalance) => updateSettings({ autoBalance })}
          />
          <Toggle
            label="Decide pairs on court"
            hint="Default for new games; pairs are logged at Game over."
            checked={s.pairsOnCourt}
            onChange={(pairsOnCourt) => updateSettings({ pairsOnCourt })}
          />
          <Sub>Next up</Sub>
          <Toggle
            label="Pre-pick games"
            hint="Pick games while courts are busy."
            checked={s.prePick.enabled}
            onChange={(enabled) => updateSettings({ prePick: { ...s.prePick, enabled } })}
          />
          <Then show={s.prePick.enabled}>
            <Stepper
              label="Most games waiting"
              value={s.prePick.maxWaiting}
              min={1}
              max={20}
              onChange={(maxWaiting) => updateSettings({ prePick: { ...s.prePick, maxWaiting } })}
            />
          </Then>
        </Section>
      </div>

      <div className="settings-col">
        <Section title="Results" intro="What happens when a game ends.">
          <Toggle
            label="Record winners"
            hint="Off: Game over just frees the court."
            checked={f.results}
            onChange={(results) => updateSettings({ features: { ...f, results } })}
          />
          <Then show={f.results}>
            <Toggle
              label="Also record points"
              hint="Type the losers’ score; the rest fills in."
              checked={f.points}
              onChange={(points) => updateSettings({ features: { ...f, points } })}
            />
            <Then show={f.points}>
              <Toggle
                label="Check scores against the rules"
                hint="Off: any score is accepted."
                checked={s.scoring.strict}
                onChange={(strict) => updateSettings({ scoring: { ...s.scoring, strict } })}
              />
              <div className="score-rules">
                <Stepper
                  label="To"
                  value={s.scoring.pointsToWin}
                  min={1}
                  max={99}
                  onChange={(pointsToWin) => updateSettings({ scoring: { ...s.scoring, pointsToWin, cap: s.scoring.cap && Math.max(s.scoring.cap, pointsToWin) } })}
                />
                <Stepper label="Win by" value={s.scoring.winBy} min={1} max={5} onChange={(winBy) => updateSettings({ scoring: { ...s.scoring, winBy } })} />
                <Stepper
                  label="Cap"
                  value={s.scoring.cap}
                  min={0}
                  max={99}
                  format={(v) => (v === 0 ? 'none' : String(v))}
                  onChange={(cap) => {
                    // Below "points to win" a cap makes no sense: step straight between "none" and points to win.
                    const next = cap === 0 || cap >= s.scoring.pointsToWin ? cap : s.scoring.cap === 0 ? s.scoring.pointsToWin : 0;
                    updateSettings({ scoring: { ...s.scoring, cap: next } });
                  }}
                />
                <button className="btn reset-rules" onClick={() => updateSettings({ scoring: { ...BADMINTON_RULES } })} title="Badminton rules: 21, win by 2, cap 30">
                  Reset
                </button>
              </div>
            </Then>
          </Then>
        </Section>

        <Section title="Ratings and rankings" intro="How players are doing over time.">
          <Toggle label="Rankings page" hint="Games, wins and partners." checked={f.stats} onChange={(stats) => updateSettings({ features: { ...f, stats } })} />
          <Toggle
            label="Elo ratings"
            hint={f.results ? 'Balance games from wins and losses.' : 'Needs “Record winners”.'}
            checked={f.ratings && f.results}
            onChange={(ratings) => (f.results ? updateSettings({ features: { ...f, ratings } }) : showError('Turn on “Record winners” first.'))}
          />
        </Section>

        <Section title="Call-outs" intro="How players are told to go on court.">
          <div className="callout-toggles">
            <Toggle label="Chime" checked={s.callout.chime} onChange={(chime) => updateSettings({ callout: { ...s.callout, chime } })} />
            <Toggle label="Voice" checked={s.callout.voice} onChange={(voice) => updateSettings({ callout: { ...s.callout, voice } })} />
          </div>
          <div className="row-tight">
            <Stepper
              label="Banner"
              value={s.callout.bannerSeconds}
              min={3}
              max={60}
              format={(v) => `${v} s`}
              onChange={(bannerSeconds) => updateSettings({ callout: { ...s.callout, bannerSeconds } })}
            />
            <button className="btn" onClick={testCallout}>
              <Icon name="speaker" /> Test
            </button>
          </div>
        </Section>
      </div>
    </div>
  );
}

const AUTO_LENGTHS = [
  { value: '30', label: '30 min' },
  { value: '60', label: '1 hour' },
  { value: '120', label: '2 hours' },
  { value: 'open', label: 'Until stopped' },
] as const;

/** Auto-pick: games are made automatically (Random or Balanced) whenever a court comes free. */
function AutoPickControl() {
  const data = useData();
  const auto = data.settings.autoPick;
  const [method, setMethod] = useState<'random' | 'balanced'>(auto?.method ?? 'balanced');
  const [length, setLength] = useState<(typeof AUTO_LENGTHS)[number]['value']>('open');
  const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const start = () => {
    const from = Date.now();
    updateSettings({ autoPick: { method, from, until: length === 'open' ? undefined : from + Number(length) * 60_000 } });
  };
  return (
    <>
      <Toggle
        label="Auto-pick"
        hint={
          auto
            ? `On: ${auto.method === 'balanced' ? 'Balanced' : 'Random'} games ${auto.until ? `until ${clock(auto.until)}` : 'until stopped'}.`
            : 'Games are made automatically whenever a court comes free.'
        }
        checked={!!auto}
        onChange={(on) => (on ? start() : updateSettings({ autoPick: undefined }))}
      />
      {!auto && (
        <Then show>
          <div className="field">
            <span>Games</span>
            <Segmented
              value={method}
              onChange={setMethod}
              options={[
                { value: 'balanced', label: 'Balanced' },
                { value: 'random', label: 'Random' },
              ]}
            />
          </div>
          <div className="field">
            <span>For</span>
            <Segmented value={length} onChange={setLength} options={[...AUTO_LENGTHS]} />
          </div>
        </Then>
      )}
      {auto && (
        <Then show>
          <div className="settings-actions">
            {auto.until && (
              <button className="btn" onClick={() => updateSettings({ autoPick: { ...auto, until: auto.until! + 30 * 60_000 } })}>
                +30 min
              </button>
            )}
            <button className="btn" onClick={() => updateSettings({ autoPick: { ...auto, method: auto.method === 'random' ? 'balanced' : 'random' } })}>
              Switch to {auto.method === 'random' ? 'Balanced' : 'Random'}
            </button>
            <button className="btn btn-danger" onClick={() => updateSettings({ autoPick: undefined })}>
              Stop auto-pick
            </button>
          </div>
        </Then>
      )}
    </>
  );
}
