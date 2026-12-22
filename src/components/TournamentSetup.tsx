import { useMemo, useState } from 'react';
import { playerStrength } from '../domain/elo';
import { activeGameOf, isCheckedIn } from '../domain/queue';
import { reservationOf } from '../domain/reducer';
import { formPairs, knockoutRounds, roundRobinRounds, suggestedSwissRounds } from '../domain/tournament';
import type { Id, Mode, PairingMethod, TournamentFormat } from '../domain/types';
import { useData } from '../hooks/hooks';
import { startTournament } from '../store/actions';
import { NameTag, nameOf, Segmented, Stepper } from './controls';
import { Icon } from './Icon';
import { CourtPicker } from './CourtPicker';
import { Modal } from './Modal';
import { askText } from './prompts';
import { toast } from './Toast';

type Step = 'details' | 'players' | 'teams' | 'courts';

/**
 * Setting up a tournament in four steps: the details, who's playing, the
 * partnerships (doubles), and which courts it uses. Courts not chosen keep
 * running the normal pegboard.
 */
export function TournamentSetup({ onClose, onStarted }: { onClose: () => void; onStarted: () => void }) {
  const data = useData();
  const strengthOf = useMemo(() => playerStrength(data), [data]);
  const [step, setStep] = useState<Step>('details');
  const [name, setName] = useState(() => `Club tournament ${new Date().toLocaleDateString([], { day: 'numeric', month: 'short' })}`);
  const [format, setFormat] = useState<TournamentFormat>('knockout');
  const [bestOf, setBestOf] = useState(1);
  const [roundBestOf, setRoundBestOf] = useState<Record<number, number>>({});
  const [mode, setMode] = useState<Mode>('doubles');

  // Who can play: checked in, not in a game, not on a reserved court.
  const available = useMemo(
    () =>
      data.members
        .filter((m) => isCheckedIn(data, m.id) && !activeGameOf(data, m.id) && !reservationOf(data, m.id))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((m) => m.id),
    [data],
  );
  const [chosen, setChosen] = useState<Id[]>(available);
  const players = chosen.filter((p) => available.includes(p));

  const [pairing, setPairing] = useState<PairingMethod>('balanced');
  const [shuffle, setShuffle] = useState(0);
  const [manualPairs, setManualPairs] = useState<Id[][]>([]);
  const [waitingFor, setWaitingFor] = useState<Id>();

  const teams: Id[][] = useMemo(() => {
    if (mode === 'singles') return players.map((p) => [p]);
    if (pairing === 'choice') return manualPairs.filter((pair) => pair.every((p) => players.includes(p)));
    if (players.length % 2) return [];
    void shuffle; // a new random draw each time "Shuffle again" is pressed
    return formPairs(players, pairing, strengthOf);
  }, [mode, pairing, manualPairs, players, strengthOf, shuffle]);

  const usableCourts = data.courts.filter((c) => c.enabled && !c.reservation);
  const [courtIds, setCourtIds] = useState<Id[]>(usableCourts.map((c) => c.id));

  const entries = teams.length;
  const [swissRounds, setSwissRounds] = useState<number>();
  // Groups: how many, how many go through, and rounds within each group (default: everyone plays everyone).
  const [groupCountChoice, setGroupCount] = useState<number>();
  const [advanceChoice, setAdvance] = useState(2);
  const groupCount = Math.max(2, Math.min(groupCountChoice ?? Math.max(2, Math.round(entries / 6)), Math.floor(entries / 2)));
  const smallestGroup = Math.floor(entries / groupCount);
  const largestGroup = Math.ceil(entries / groupCount);
  const advance = Math.max(1, Math.min(advanceChoice, smallestGroup));
  const groupRoundsMax = roundRobinRounds(Math.max(2, largestGroup));
  const rounds =
    format === 'knockout'
      ? knockoutRounds(entries)
      : format === 'swiss'
        ? (swissRounds ?? suggestedSwissRounds(Math.max(2, entries)))
        : Math.min(swissRounds ?? roundRobinRounds(Math.max(2, smallestGroup)), groupRoundsMax);

  const unpaired = players.filter((p) => !manualPairs.some((pair) => pair.includes(p)));
  const teamsReady =
    mode === 'singles' ? players.length >= 2 : pairing === 'choice' ? unpaired.length === 0 && teams.length >= 2 : players.length >= 4 && players.length % 2 === 0;

  const tapForPair = (id: Id) => {
    if (!waitingFor) return setWaitingFor(id);
    if (waitingFor === id) return setWaitingFor(undefined);
    setManualPairs((ps) => [...ps, [waitingFor, id]]);
    setWaitingFor(undefined);
  };

  const start = () => {
    const ok = startTournament({
      name,
      format,
      mode,
      bestOf,
      roundBestOf: format === 'swiss' ? undefined : roundBestOf,
      pairing: mode === 'singles' ? 'choice' : pairing,
      courtIds,
      teams,
      rounds: format === 'knockout' ? undefined : rounds,
      groupCount: format === 'groups' ? groupCount : undefined,
      advance: format === 'groups' ? advance : undefined,
    });
    if (ok) {
      toast(`${name} has started.`);
      onStarted();
    }
  };

  const stepNames: Record<Step, string> = { details: 'Details', players: 'Players', teams: mode === 'doubles' ? 'Partnerships' : 'Entries', courts: 'Courts' };
  const steps: Step[] = ['details', 'players', 'teams', 'courts'];

  return (
    <Modal title="Set up a tournament" onClose={onClose} wide>
      <ol className="wizard-steps">
        {steps.map((s, i) => (
          <li key={s} className={s === step ? 'current' : steps.indexOf(step) > i ? 'done' : ''}>
            {i + 1}. {stepNames[s]}
          </li>
        ))}
      </ol>

      {step === 'details' && (
        <div className="wizard-body">
          <div className="field inline-field">
            <span>Name</span>
            <button
              className="btn"
              onClick={async () => {
                const n = await askText({ title: 'Tournament name', initial: name, confirmLabel: 'Save' });
                if (n) setName(n.trim());
              }}
            >
              {name}
            </button>
          </div>
          <div className="field inline-field">
            <span>Format</span>
            <Segmented
              value={format}
              onChange={setFormat}
              options={[
                { value: 'knockout', label: 'Knockout' },
                { value: 'swiss', label: 'Swiss' },
                { value: 'groups', label: 'Groups + knockout' },
              ]}
            />
          </div>
          <p className="muted small">
            {format === 'knockout' &&
              'Lose and you’re out; the top seeds get byes if the numbers don’t fill the draw. Knocked-out players go back to the pegboard queue.'}
            {format === 'swiss' && 'Everyone plays every round. Each round pairs teams on the same score who haven’t met yet. Most wins takes it.'}
            {format === 'groups' &&
              'Teams are split into balanced groups, each playing its own Swiss rounds (or a full round robin). The top teams from every group go through to a knockout; group winners meet another group’s runner-up.'}
          </p>
          <div className="field inline-field">
            <span>{format === 'groups' ? 'Group matches' : format === 'knockout' ? 'Each match (default)' : 'Each match'}</span>
            <Segmented
              value={String(bestOf) as '1' | '3' | '5'}
              onChange={(v) => setBestOf(Number(v))}
              options={[
                { value: '1', label: 'One game' },
                { value: '3', label: 'Best of 3' },
                { value: '5', label: 'Best of 5' },
              ]}
            />
          </div>
          {data.settings.allowSingles && (
            <div className="field inline-field">
              <span>Format</span>
              <Segmented
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'doubles', label: 'Doubles' },
                  { value: 'singles', label: 'Singles' },
                ]}
              />
            </div>
          )}
        </div>
      )}

      {step === 'players' && (
        <div className="wizard-body">
          <div className="row-between">
            <p className="lead" style={{ margin: 0 }}>
              {players.length} of {available.length} players in. Tap to leave someone out.
            </p>
            <div className="row">
              <button className="btn" onClick={() => setChosen(available)}>Everyone</button>
              <button className="btn" onClick={() => setChosen([])}>No one</button>
            </div>
          </div>
          <div className="tile-grid players-grid">
            {available.map((id) => (
              <button
                key={id}
                className={`tile ${players.includes(id) ? 'selected' : ''}`}
                onClick={() => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))}
              >
                <span className="tile-name"><NameTag data={data} id={id} /></span>
              </button>
            ))}
          </div>
          {mode === 'doubles' && players.length % 2 === 1 && (
            <p className="hint">Doubles needs an even number: leave one more out, or add someone.</p>
          )}
          {available.length === 0 && <p className="muted">Nobody is free to play. Players in a game or on a reserved court can’t be entered.</p>}
        </div>
      )}

      {step === 'teams' && (
        <div className="wizard-body">
          {mode === 'doubles' ? (
            <>
              <div className="row-between">
                <Segmented
                  value={pairing}
                  onChange={(p) => {
                    setPairing(p);
                    setWaitingFor(undefined);
                  }}
                  options={[
                    { value: 'balanced', label: 'Balanced' },
                    { value: 'random', label: 'Random' },
                    { value: 'choice', label: 'By choice' },
                  ]}
                />
                {pairing === 'random' && (
                  <button className="btn" onClick={() => setShuffle((n) => n + 1)}>
                    <Icon name="shuffle" /> Shuffle again
                  </button>
                )}
                {pairing === 'choice' && manualPairs.length > 0 && (
                  <button className="btn" onClick={() => setManualPairs([])}>Clear pairs</button>
                )}
              </div>
              <p className="muted small">
                {pairing === 'balanced' && 'Strongest with weakest, by rating or skill level, so every pair is roughly equal.'}
                {pairing === 'random' && 'Partners drawn at random.'}
                {pairing === 'choice' && (waitingFor ? `Now tap ${nameOf(data, waitingFor)}’s partner.` : 'Tap two players to pair them. Tap a pair to split it.')}
              </p>
              {pairing === 'choice' && unpaired.length > 0 && (
                <div className="tile-grid">
                  {unpaired.map((id) => (
                    <button key={id} className={`tile ${waitingFor === id ? 'selected' : ''}`} onClick={() => tapForPair(id)}>
                      <span className="tile-name"><NameTag data={data} id={id} /></span>
                    </button>
                  ))}
                </div>
              )}
              <div className="pair-list">
                {teams.map((team) => (
                  <button
                    key={team.join()}
                    className="pair"
                    disabled={pairing !== 'choice'}
                    onClick={() => setManualPairs((ps) => ps.filter((p) => p.join() !== team.join()))}
                  >
                    {team.map((p) => <NameTag key={p} data={data} id={p} />)}
                  </button>
                ))}
              </div>
              {players.length % 2 === 1 && <p className="hint">Doubles needs an even number of players. Go back and leave one out.</p>}
            </>
          ) : (
            <p className="lead">{players.length} singles entries, seeded by rating.</p>
          )}
          {entries >= 2 && format !== 'groups' && (
            <p className="muted">
              {entries} {mode === 'doubles' ? 'pairs' : 'players'} ·{' '}
              {format === 'knockout'
                ? `${rounds} rounds${2 ** rounds > entries ? `, ${2 ** rounds - entries} bye${2 ** rounds - entries === 1 ? '' : 's'} in round 1` : ''}`
                : `${rounds} Swiss rounds${rounds >= roundRobinRounds(entries) ? ' (everyone plays everyone)' : ''}`}
            </p>
          )}
          {format !== 'swiss' && entries >= 2 && (
            <div className="round-lengths">
              {(() => {
                const ko = format === 'knockout' ? knockoutRounds(entries) : knockoutRounds(groupCount * advance);
                return Array.from({ length: ko }, (_, i) => i + 1).map((r) => {
                  const left = ko - r;
                  const label = left === 0 ? 'Final' : left === 1 ? 'Semi-finals' : left === 2 ? 'Quarter-finals' : `Round of ${2 ** (left + 1)}`;
                  return (
                    <div key={r} className="round-length">
                      <span>{label}</span>
                      <Segmented
                        value={String(roundBestOf[r] ?? bestOf) as '1' | '3' | '5'}
                        onChange={(v) => setRoundBestOf((x) => ({ ...x, [r]: Number(v) }))}
                        options={[
                          { value: '1', label: '1' },
                          { value: '3', label: 'Bo3' },
                          { value: '5', label: 'Bo5' },
                        ]}
                      />
                    </div>
                  );
                });
              })()}
            </div>
          )}
          {format === 'swiss' && entries >= 2 && (
            <Stepper label="Swiss rounds" value={rounds} min={1} max={roundRobinRounds(entries)} onChange={setSwissRounds} />
          )}
          {format === 'groups' && entries >= 4 && (
            <>
              <Stepper label="Groups" value={groupCount} min={2} max={Math.max(2, Math.floor(entries / 2))} onChange={setGroupCount} />
              <Stepper label="Through from each group" value={advance} min={1} max={smallestGroup} onChange={setAdvance} />
              <Stepper
                label={rounds >= roundRobinRounds(smallestGroup) ? 'Rounds in each group (everyone plays everyone)' : 'Swiss rounds in each group'}
                value={rounds}
                min={1}
                max={groupRoundsMax}
                onChange={setSwissRounds}
              />
              <p className="muted">
                {groupCount} groups of {smallestGroup === largestGroup ? smallestGroup : `${smallestGroup}–${largestGroup}`} ·{' '}
                {rounds} round{rounds === 1 ? '' : 's'} each · top {advance} from each group →{' '}
                {(() => {
                  const ko = knockoutRounds(groupCount * advance);
                  return ko === 1 ? 'a final' : ko === 2 ? 'semi-finals' : ko === 3 ? 'quarter-finals' : `a round of ${2 ** ko}`;
                })()}
              </p>
            </>
          )}
        </div>
      )}

      {step === 'courts' && (
        <div className="wizard-body">
          <p className="lead">Which courts does the tournament use? The rest keep running the pegboard.</p>
          <CourtPicker
            selected={courtIds}
            onToggle={(id) => setCourtIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))}
            note={(id) => (courtIds.includes(id) ? 'tournament' : 'pegboard')}
          />
          <p className="muted">
            {courtIds.length} court{courtIds.length === 1 ? '' : 's'} for the tournament
            {usableCourts.length - courtIds.length > 0 ? `, ${usableCourts.length - courtIds.length} left for the pegboard` : ''}.
          </p>
        </div>
      )}

      <div className="row-end">
        {step !== 'details' && (
          <button className="btn btn-lg" onClick={() => setStep(steps[steps.indexOf(step) - 1])} style={{ marginRight: 'auto' }}>
            <Icon name="back" /> Back
          </button>
        )}
        {step !== 'courts' ? (
          <button
            className="btn btn-lg btn-primary"
            disabled={(step === 'players' && players.length < (mode === 'doubles' ? 4 : 2)) || (step === 'teams' && (!teamsReady || (format === 'groups' && entries < 4)))}
            onClick={() => setStep(steps[steps.indexOf(step) + 1])}
          >
            Next <Icon name="next" />
          </button>
        ) : (
          <button className="btn btn-lg btn-accent" disabled={!courtIds.length || !teamsReady} onClick={start}>
            Start tournament
          </button>
        )}
      </div>
    </Modal>
  );
}
