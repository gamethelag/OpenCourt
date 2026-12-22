import { useLayoutEffect, useRef, useState } from 'react';
import { NameTag, Segmented } from '../components/controls';
import { Icon } from '../components/Icon';
import { askConfirm } from '../components/prompts';
import { TournamentResultDialog } from '../components/TournamentResultDialog';
import { TournamentCourts } from '../components/TournamentCourts';
import { TournamentSetup } from '../components/TournamentSetup';
import { bestOf, entryOf, isKnockout, isRoundRobin, placeholder, roundName, shortName, spreadOrder, standings, upcomingMatches } from '../domain/tournament';
import type { AppState, Tournament as T, TournamentMatch } from '../domain/types';
import { useData } from '../hooks/hooks';
import { endTournament, setRoundLength } from '../store/actions';

/** The tournament running tonight (or the last one), with its bracket or standings. */
export function currentTournament(data: AppState): T | undefined {
  return data.tournaments.find((t) => t.status === 'running') ?? [...data.tournaments].reverse().find((t) => t.sessionId === data.currentSessionId);
}

export function Tournament() {
  const data = useData();
  const t = currentTournament(data);
  const [setup, setSetup] = useState(false);
  const [resultFor, setResultFor] = useState<string>();
  const [view, setView] = useState<'overview' | 'schedule' | 'knockout'>('overview');
  const [courts, setCourts] = useState(false);
  const [groupFilter, setGroupFilter] = useState<string>('all');

  if (!t) {
    return (
      <div className="page center">
        <h1>Tournament</h1>
        <p className="lead">No tournament tonight yet.</p>
        <button className="btn btn-xl btn-accent" disabled={!data.currentSessionId} onClick={() => setSetup(true)}>
          Set up a tournament
        </button>
        {!data.currentSessionId && <p className="muted">Start the club night first (players check in).</p>}
        {setup && <TournamentSetup onClose={() => setSetup(false)} onStarted={() => setSetup(false)} />}
      </div>
    );
  }

  const end = async () => {
    const ok = await askConfirm({
      title: `End ${t.name}?`,
      message: 'Matches on court are cancelled without a result, and everyone goes back to the pegboard queue.',
      confirmLabel: 'End tournament',
      danger: true,
    });
    if (ok) endTournament(t.id);
  };

  const champion = t.status === 'finished' ? winnerOf(t) : undefined;
  const courtsText = t.courtIds.map((id) => data.courts.find((c) => c.id === id)?.name).filter(Boolean).join(', ');

  return (
    <div className="page tournament-page">
      <div className="row-between">
        <div>
          <h1>{t.name}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {t.format === 'knockout'
              ? 'Knockout'
              : t.format === 'swiss'
                ? `Swiss, ${t.rounds} rounds`
                : `${t.groups?.length} groups, ${t.rounds} rounds each, top ${t.advance} through to the knockout`}{' '}
            · {lengthSummary(t)} ·{' '}
            {t.entries.length} {t.mode === 'doubles' ? 'pairs' : 'players'} · {courtsText}
          </p>
        </div>
        <div className="row">
          {t.format !== 'knockout' && (
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: 'overview', label: t.format === 'groups' ? 'Groups' : 'Standings' },
                { value: 'schedule', label: 'Match order' },
                ...(t.format === 'groups' ? [{ value: 'knockout' as const, label: 'Knockout' }] : []),
              ]}
            />
          )}
          {t.status === 'running' ? (
            <>
              <button className="btn" onClick={() => setCourts(true)}>Change courts</button>
              <button className="btn btn-danger" onClick={end}>End tournament</button>
            </>
          ) : (
            <button className="btn btn-accent" disabled={!data.currentSessionId} onClick={() => setSetup(true)}>New tournament</button>
          )}
        </div>
      </div>

      {t.endedEarly && <p className="note">This tournament was ended before it finished, so there are no winners.</p>}
      {champion && (
        <div className="champion">
          <span className="champion-label">Winners</span>
          <span className="tag-row">{champion.map((p) => <NameTag key={p} data={data} id={p} />)}</span>
        </div>
      )}

      {view === 'schedule' && t.format !== 'knockout' ? (
        <>
          {t.groups && t.groups.length > 1 && (
            <div className="schedule-filter">
              <Segmented
                value={groupFilter}
                onChange={setGroupFilter}
                options={[{ value: 'all', label: 'All groups' }, ...t.groups.map((g) => ({ value: g.id, label: g.name }))]}
              />
            </div>
          )}
          <div
            className={`schedule-grid ${t.groups && groupFilter === 'all' ? 'compact' : ''}`}
            style={t.groups && groupFilter === 'all' ? { gridTemplateColumns: `repeat(${t.groups.length}, minmax(0, 1fr))` } : undefined}
          >
            {(t.groups ?? [undefined])
              .filter((g) => !g || groupFilter === 'all' || g.id === groupFilter)
              .map((g) => (
                <Schedule key={g?.id ?? 'all'} t={t} groupId={g?.id} onResult={setResultFor} compact={!!t.groups && groupFilter === 'all'} />
              ))}
          </div>
        </>
      ) : view === 'knockout' && t.format === 'groups' ? (
        <>
          <RoundLengths t={t} />
          <div className="ko-layout">
            <Bracket t={t} onResult={setResultFor} />
            <Schedule t={t} groupId="ko" onResult={setResultFor} />
          </div>
        </>
      ) : t.format === 'knockout' ? (
        <>
          <RoundLengths t={t} />
          <div className="ko-layout">
            <Bracket t={t} onResult={setResultFor} />
            <Schedule t={t} groupId="ko" onResult={setResultFor} />
          </div>
        </>
      ) : t.format === 'groups' ? (
        <div className="groups-grid">
          {(t.groups ?? []).map((g) => (
            <GroupCard key={g.id} t={t} groupId={g.id} onResult={setResultFor} />
          ))}
        </div>
      ) : (
        <div className="swiss">
          <div className="swiss-rounds">
            {[...new Set(t.matches.map((m) => m.round))]
              .sort((a, b) => b - a)
              .map((round) => (
                <section key={round}>
                  <h2>
                    {roundName(t, round)} <span className="muted small">of {t.rounds}</span>
                  </h2>
                  <div className="swiss-matches">
                    {t.matches
                      .filter((m) => m.round === round)
                      .sort((a, b) => a.slot - b.slot)
                      .map((m) => (
                        <MatchCard key={m.id} t={t} m={m} onResult={() => setResultFor(m.id)} />
                      ))}
                  </div>
                </section>
              ))}
          </div>
          <section className="swiss-table">
            <h2>Standings</h2>
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t.mode === 'doubles' ? 'Pair' : 'Player'}</th>
                  <th>Won</th>
                  <th>Lost</th>
                  <th>Points +/−</th>
                  {anyMulti(t) && <th>Games +/−</th>}
                </tr>
              </thead>
              <tbody>
                {standings(t).map((st, i) => (
                  <tr key={st.entryId}>
                    <td>{i + 1}</td>
                    <td>
                      <span className="tag-row" style={{ justifyContent: 'flex-start' }}>
                        {entryOf(t, st.entryId)!.players.map((p) => <NameTag key={p} data={data} id={p} />)}
                      </span>
                    </td>
                    <td>{st.wins}</td>
                    <td>{st.losses}</td>
                    <td>{signed(st.pointsFor - st.pointsAgainst)}</td>
                    {anyMulti(t) && <td>{signed(st.gamesFor - st.gamesAgainst)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {resultFor && <TournamentResultDialog tournamentId={t.id} matchId={resultFor} onClose={() => setResultFor(undefined)} />}
      {setup && <TournamentSetup onClose={() => setSetup(false)} onStarted={() => setSetup(false)} />}
      {courts && <TournamentCourts t={t} onClose={() => setCourts(false)} />}
    </div>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

const lengthLabel = (n: number) => (n === 1 ? 'one game' : `best of ${n}`);

/** "one game", or e.g. "one game; Semi-finals best of 3, Final best of 5". */
function lengthSummary(t: T): string {
  const base = lengthLabel(bestOf(t, { ...t.matches[0], stage: 'group' } as TournamentMatch));
  const rounds = Object.entries(t.roundBestOf ?? {})
    .filter(([, n]) => n !== (t.bestOf ?? 1))
    .map(([r, n]) => `${roundName(t, Number(r), 'knockout')} ${lengthLabel(n)}`);
  return rounds.length ? `${base}; ${rounds.join(', ')}` : base;
}

const anyMulti = (t: T) => t.matches.some((m) => bestOf(t, m) > 1);

/** Knockout tab: games per match for each round, changeable until the round starts. */
function RoundLengths({ t }: { t: T }) {
  const ko = t.matches.filter((m) => isKnockout(t, m));
  const rounds = [...new Set(ko.map((m) => m.round))].sort((a, b) => a - b);
  return (
    <div className="round-lengths">
      {rounds.map((r) => {
        const sample = ko.find((m) => m.round === r)!;
        const started = ko.some((m) => m.round === r && !m.bye && (m.status !== 'pending' || m.games.length));
        return (
          <div key={r} className="round-length">
            <span>{roundName(t, r, 'knockout')}</span>
            {started || t.status !== 'running' ? (
              <strong>{lengthLabel(bestOf(t, sample))}</strong>
            ) : (
              <Segmented
                value={String(bestOf(t, sample)) as '1' | '3' | '5'}
                onChange={(v) => setRoundLength(t.id, r, Number(v))}
                options={[
                  { value: '1', label: '1 game' },
                  { value: '3', label: 'Best of 3' },
                  { value: '5', label: 'Best of 5' },
                ]}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function winnerOf(t: T) {
  if (t.endedEarly) return undefined;
  if (t.format === 'swiss') return entryOf(t, standings(t)[0]?.entryId)?.players;
  const final = t.matches.find((m) => isKnockout(t, m) && m.round === (t.format === 'groups' ? t.koRounds : t.rounds));
  if (!final || final.status !== 'done') return undefined;
  return entryOf(t, final.winner === 'A' ? final.entryA : final.entryB)?.players;
}

function MatchCard({ t, m, onResult, order }: { t: T; m: TournamentMatch; onResult: () => void; order?: number }) {
  const data = useData();
  const court = data.courts.find((c) => c.id === data.games.find((g) => g.id === m.gameId)?.courtId)?.name;
  const side = (key: 'A' | 'B') => {
    const entry = entryOf(t, key === 'A' ? m.entryA : m.entryB);
    const won = m.status === 'done' && m.winner === key;
    const lost = m.status === 'done' && !m.bye && m.winner !== key;
    const games = m.games.filter((g) => g.winner === key).length;
    return (
      <div className={`match-side ${won ? 'won' : ''} ${lost ? 'lost' : ''}`}>
        {entry ? (
          <>
            <span className="seed">{entry.seed}</span>
            <span className="tag-row" style={{ justifyContent: 'flex-start' }}>
              {entry.players.map((p) => <NameTag key={p} data={data} id={p} />)}
            </span>
          </>
        ) : (
          <span className="placeholder">{placeholder(t, m, key)}</span>
        )}
        {/* Score: points for a one-game match (if recorded), games won for best of three. */}
        {!m.bye &&
          (bestOf(t, m) > 1 ? m.status !== 'pending' : m.status === 'done' && m.games[0]?.scoreA != null) && (
          <span className="match-score">
            {bestOf(t, m) === 1 && m.games[0]?.scoreA != null ? (key === 'A' ? m.games[0].scoreA : m.games[0].scoreB) : games}
          </span>
        )}
        {won && <Icon name="check" size={18} />}
      </div>
    );
  };
  return (
    <div className={`match-card match-${m.status}`} data-match={m.id}>
      <div className="match-main">
        {order !== undefined && (
          <div className="match-order" title="Play order">
            {order}
          </div>
        )}
        <div className="match-sides">
          {side('A')}
          {side('B')}
        </div>
      </div>
      {m.status === 'playing' && (
        <div className="match-foot">
          <span>On {court ?? 'court'}</span>
          <button className="btn btn-primary" onClick={onResult}>Game over</button>
        </div>
      )}
      {m.status === 'pending' && m.entryA && m.entryB && <div className="match-foot muted">Waiting for a court</div>}
    </div>
  );
}

function Bracket({ t, onResult }: { t: T; onResult: (matchId: string) => void }) {
  const ko = t.matches.filter((m) => isKnockout(t, m));
  const rounds = Math.max(...ko.map((m) => m.round));
  // Play order: round by round, alternating halves of the draw (QF1, QF3, QF2, QF4, ...); byes aren't played.
  const perRound = new Map<number, number>();
  for (const m of ko) perRound.set(m.round, (perRound.get(m.round) ?? 0) + 1);
  const playOrder = new Map(
    ko
      .filter((m) => !m.bye)
      .sort((a, b) => a.round - b.round || spreadOrder(a.slot, perRound.get(a.round)!) - spreadOrder(b.slot, perRound.get(b.round)!))
      .map((m, i) => [m.id, i + 1]),
  );
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  // Connector lines from each match to the side of the next-round match its winner goes to.
  // Measured from the cards on screen, so they line up at any size; redrawn when the layout changes.
  useLayoutEffect(() => {
    const el = box.current;
    const lines = svg.current;
    if (!el || !lines) return;
    const draw = () => {
      const box = el.getBoundingClientRect();
      const origin = { left: box.left - el.scrollLeft, top: box.top - el.scrollTop };
      const card = (id?: string) => (id ? el.querySelector<HTMLElement>(`[data-match="${id}"]`) : null);
      let paths = '';
      for (const m of ko) {
        for (const [from, i] of [[m.fromA, 0], [m.fromB, 1]] as const) {
          const a = card(from);
          const b = card(m.id);
          if (!a || !b) continue;
          const ra = a.getBoundingClientRect();
          const side = b.querySelectorAll<HTMLElement>('.match-side')[i] ?? b;
          const rb = side.getBoundingClientRect();
          const x1 = ra.right - origin.left;
          const y1 = ra.top + ra.height / 2 - origin.top;
          const x2 = b.getBoundingClientRect().left - origin.left;
          const y2 = rb.top + rb.height / 2 - origin.top;
          const mid = x1 + (x2 - x1) / 2;
          const feeder = t.matches.find((x) => x.id === from);
          const decided = feeder?.status === 'done';
          paths += `<path d="M${x1} ${y1} H${mid} V${y2} H${x2}" class="bracket-line ${decided ? 'decided' : ''}" />`;
        }
      }
      lines.innerHTML = paths;
      lines.setAttribute('width', String(el.scrollWidth));
      lines.setAttribute('height', String(el.scrollHeight));
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => observer.disconnect();
  });

  return (
    <div ref={box} className="bracket" style={{ gridTemplateColumns: `repeat(${rounds}, minmax(220px, 1fr))` }}>
      <svg ref={svg} className="bracket-lines" aria-hidden />
      {Array.from({ length: rounds }, (_, i) => i + 1).map((round) => (
        <div key={round} className="bracket-round">
          <h2>{roundName(t, round, 'knockout')}</h2>
          <div className="bracket-matches">
            {ko
              .filter((m) => m.round === round)
              .sort((a, b) => a.slot - b.slot)
              .map((m) => (
                <MatchCard key={m.id} t={t} m={m} order={playOrder.get(m.id)} onResult={() => onResult(m.id)} />
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** One group: its standings (qualifying places marked) and its matches, latest round first. */
function GroupCard({ t, groupId, onResult }: { t: T; groupId: string; onResult: (matchId: string) => void }) {
  const data = useData();
  const group = t.groups!.find((g) => g.id === groupId)!;
  const table = standings(t, groupId);
  const ms = t.matches.filter((m) => m.groupId === groupId);
  // The current round is the earliest with a match still to play (round robins are drawn in full up front).
  const unfinished = ms.filter((m) => !m.bye && m.status !== 'done');
  const current = unfinished.length ? Math.min(...unfinished.map((m) => m.round)) : Math.max(0, ...ms.map((m) => m.round));
  // Matches still to play in the current round, plus any later ones already on court; the standings tell the rest.
  const live = unfinished.filter((m) => m.round === current || m.status === 'playing');
  return (
    <section className="group-card">
      <h2>
        {group.name} <span className="muted small">round {current} of {t.rounds}</span>
      </h2>
      <table className="table group-table">
        <thead>
          <tr>
            <th />
            <th>{t.mode === 'doubles' ? 'Pair' : 'Player'}</th>
            <th>W–L</th>
            <th>+/−</th>
          </tr>
        </thead>
        <tbody>
          {table.map((st, i) => (
            <tr key={st.entryId} className={i < (t.advance ?? 2) ? 'qualifies' : ''}>
              <td>{i + 1}</td>
              <td>
                <span className="tag-row" style={{ justifyContent: 'flex-start' }}>
                  {entryOf(t, st.entryId)!.players.map((p) => <NameTag key={p} data={data} id={p} />)}
                </span>
              </td>
              <td title="won–lost">
                {st.wins}–{st.losses}
              </td>
              <td className="diff" title="points difference (the tiebreak)">
                {signed(st.pointsFor - st.pointsAgainst)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="group-matches">
        {live.map((m) => (
          <MatchCard key={m.id} t={t} m={m} onResult={() => onResult(m.id)} />
        ))}
      </div>
    </section>
  );
}

/**
 * The play order for a group (or a whole Swiss event): every match numbered in
 * the order it's played, with its score once done, its court while on, or its
 * place in line. Later Swiss rounds, drawn from results, show as still to come.
 */
function Schedule({ t, groupId, onResult, compact }: { t: T; groupId?: string; onResult: (matchId: string) => void; compact?: boolean }) {
  const data = useData();
  const group = t.groups?.find((g) => g.id === groupId);
  const knockout = groupId === 'ko';
  const perRound = new Map<number, number>();
  for (const m of t.matches) if (isKnockout(t, m)) perRound.set(m.round, (perRound.get(m.round) ?? 0) + 1);
  // Knockout matches in the order they're played (alternating halves of the draw); groups in round order.
  const ms = t.matches
    .filter((m) => (knockout ? isKnockout(t, m) : groupId ? m.groupId === groupId : !isKnockout(t, m) || t.format === 'swiss'))
    .sort((a, b) =>
      knockout
        ? a.round - b.round || spreadOrder(a.slot, perRound.get(a.round) ?? 1) - spreadOrder(b.slot, perRound.get(b.round) ?? 1)
        : a.round - b.round || a.slot - b.slot,
    );
  const short = (m: TournamentMatch) => shortName(t, m);
  const side = (m: TournamentMatch, key: 'A' | 'B') => {
    const id = key === 'A' ? m.entryA : m.entryB;
    return id ? names(id) : <span className="placeholder">{placeholder(t, m, key)}</span>;
  };
  const line = upcomingMatches(t).map((m) => m.id);
  const teams = knockout ? 0 : group ? group.entryIds.length : t.entries.length;
  const drawn = Math.max(0, ...ms.map((m) => m.round));
  const toCome = knockout || isRoundRobin(t, teams) ? 0 : Math.max(0, t.rounds - drawn);
  const numbers = new Map(ms.filter((m) => !m.bye).map((m, i) => [m.id, i + 1]));
  const courtOf = (gameId?: string) => data.courts.find((c) => c.id === data.games.find((g) => g.id === gameId)?.courtId)?.name;
  const names = (id?: string) => (
    <span className="tag-row" style={{ justifyContent: 'flex-start' }}>
      {entryOf(t, id)?.players.map((p) => <NameTag key={p} data={data} id={p} short={compact} />)}
    </span>
  );
  return (
    <section className="schedule card">
      <h2>{knockout ? 'Knockout' : (group?.name ?? 'Match order')}</h2>
      <table className="table schedule-table">
        <thead>
          <tr>
            <th>#</th>
            <th>{knockout ? 'Match' : 'Round'}</th>
            <th>Match</th>
            <th>Result</th>
          </tr>
        </thead>
        <tbody>
          {ms.map((m) => {
            if (m.bye && knockout) return null;
            if (m.bye) {
              return (
                <tr key={m.id} className="bye-row">
                  <td />
                  <td>{m.round}</td>
                  <td>{names(m.entryA)}</td>
                  <td className="muted">sits out</td>
                </tr>
              );
            }
            const g = m.games;
            const score =
              m.status === 'done'
                ? bestOf(t, m) === 1 && g[0]?.scoreA != null
                  ? `${g[0].scoreA}–${g[0].scoreB}`
                  : `${g.filter((x) => x.winner === 'A').length}–${g.filter((x) => x.winner === 'B').length}`
                : undefined;
            const place = line.indexOf(m.id);
            return (
              <tr key={m.id} className={`sched-${m.status}`}>
                <td>{numbers.get(m.id)}</td>
                <td>{knockout ? short(m) : m.round}</td>
                <td>
                  <div className={`sched-match ${m.winner ? `won-${m.winner}` : ''}`}>
                    <div className="sched-team">{side(m, 'A')}</div>
                    <div className="sched-team">
                      <span className="vs">v</span>
                      {side(m, 'B')}
                    </div>
                  </div>
                </td>
                <td className="sched-result">
                  {m.status === 'done' ? (
                    <strong>{score}</strong>
                  ) : m.status === 'playing' ? (
                    <button className="btn btn-primary" onClick={() => onResult(m.id)}>
                      {courtOf(m.gameId) ?? 'On court'} · Game over
                    </button>
                  ) : place >= 0 ? (
                    <span className="tag tag-good">{place === 0 ? 'Next up' : `${place + 1}th in line`.replace(/^2th/, '2nd').replace(/^3th/, '3rd')}</span>
                  ) : (
                    <span className="muted">{m.entryA && m.entryB ? 'Waiting' : '—'}</span>
                  )}
                </td>
              </tr>
            );
          })}
          {Array.from({ length: toCome }, (_, i) => (
            <tr key={`tbc-${i}`} className="muted">
              <td />
              <td>{drawn + i + 1}</td>
              <td colSpan={2}>Drawn after round {drawn + i}, from the results</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
