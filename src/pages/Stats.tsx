import { useMemo, useState } from 'react';
import { nameOf, Segmented, TeamNames, InfoTip } from '../components/controls';
import { Modal } from '../components/Modal';
import { computeRatings, SETTLED_GAMES } from '../domain/elo';
import { computeStats, gamesForMember, rankPlayers, topCounts } from '../domain/stats';
import type { Game, Id } from '../domain/types';
import { useData } from '../hooks/hooks';

type Scope = 'night' | 'all';

export function Stats() {
  const data = useData();
  const [scope, setScope] = useState<Scope>(data.currentSessionId ? 'night' : 'all');
  const [selected, setSelected] = useState<Id>();
  const sessionId = scope === 'night' ? data.currentSessionId ?? data.sessions.at(-1)?.id : undefined;

  const showRatings = data.settings.features.ratings && data.settings.features.results;
  const ratings = useMemo(() => computeRatings(data), [data]);
  const ranked = useMemo(() => {
    const list = rankPlayers([...computeStats(data, sessionId).values()], scope === 'night' ? 1 : 3);
    // All time with ratings on: rank by Elo rating.
    if (showRatings && scope === 'all') list.sort((a, b) => (ratings.get(b.memberId)?.rating ?? 0) - (ratings.get(a.memberId)?.rating ?? 0));
    return list;
  }, [data, sessionId, scope, showRatings, ratings]);
  const history = useMemo(
    () =>
      data.games
        .filter((g) => g.status === 'finished' && (!sessionId || g.sessionId === sessionId))
        .sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
        .slice(0, 60),
    [data.games, sessionId],
  );

  if (!data.settings.features.stats) {
    return (
      <div className="page">
        <h1>Stats</h1>
        <p className="lead">Stats and rankings are switched off. An admin can turn them on in Admin → Club settings.</p>
      </div>
    );
  }

  const resultsOn = data.settings.features.results;

  return (
    <div className="page stats-page">
      <div className="row-between">
        <h1>{resultsOn ? 'Rankings' : 'Games played'}</h1>
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'night', label: data.currentSessionId ? 'Tonight' : 'Last club night' },
            { value: 'all', label: 'All time' },
          ]}
        />
      </div>
      <div className="stats-columns">
        <table className="table">
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              {showRatings && (
                <th>
                  Rating{' '}
                  <InfoTip label="How ratings work">
                    <strong>How the rating works (Elo)</strong>
                    <span>Everyone starts at 1000, or 100 more or less for each skill level above or below 3.</span>
                    <span>
                      After every game the winners gain points and the losers lose the same number. Beating a stronger pair earns
                      more than beating a weaker one.
                    </span>
                    <span className="info-tip-eg">
                      Two even pairs: the winners gain <b>16</b>.<br />
                      A 1100 pair beats a 900 pair: <b>+8</b> (expected).<br />
                      The 900 pair wins instead: <b>+24</b> (an upset).
                    </span>
                    <span>In doubles a pair counts as the average of its two players, and both partners move by the same amount.</span>
                    <span>Only who won counts, not the score. A rating settles after about {SETTLED_GAMES} games.</span>
                  </InfoTip>
                </th>
              )}
              <th>Played</th>
              {resultsOn && (
                <>
                  <th>Won</th>
                  <th className="hide-phone">Lost</th>
                  <th>Win %</th>
                  <th className="hide-phone">Points +/−</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {ranked.length === 0 && (
              <tr>
                <td colSpan={8} className="muted">No finished games yet.</td>
              </tr>
            )}
            {ranked.map((s, i) => (
              <tr key={s.memberId} onClick={() => setSelected(s.memberId)}>
                <td>{i + 1}</td>
                <td>{nameOf(data, s.memberId)}</td>
                {showRatings && <td><strong>{Math.round(ratings.get(s.memberId)?.rating ?? 0) || '–'}</strong></td>}
                <td>{s.played}</td>
                {resultsOn && (
                  <>
                    <td>{s.won}</td>
                    <td className="hide-phone">{s.lost}</td>
                    <td>{s.decided ? Math.round(s.winRate * 100) + '%' : '–'}</td>
                    <td className="hide-phone">{s.pointsFor - s.pointsAgainst > 0 ? '+' : ''}{s.pointsFor - s.pointsAgainst}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <section>
          <h2>Recent games</h2>
          <ul className="history">
            {history.length === 0 && <li className="muted">None yet.</li>}
            {history.map((g) => (
              <GameLine key={g.id} game={g} />
            ))}
          </ul>
        </section>
      </div>
      {selected && <PlayerDetail id={selected} onClose={() => setSelected(undefined)} />}
    </div>
  );
}

function GameLine({ game }: { game: Game }) {
  const data = useData();
  const court = data.courts.find((c) => c.id === game.courtId)?.name;
  const score = game.scoreA != null ? `${game.scoreA}–${game.scoreB}` : game.winner ? 'no score' : '';
  return (
    <li className="history-line">
      <span className={game.winner === 'A' ? 'won' : ''}><TeamNames data={data} ids={game.teamA} /></span>
      <span className="vs">v</span>
      <span className={game.winner === 'B' ? 'won' : ''}><TeamNames data={data} ids={game.teamB} /></span>
      <span className="history-score">{score}</span>
      <span className="muted small">
        {court} · {new Date(game.endedAt ?? game.createdAt).toLocaleDateString()}
      </span>
    </li>
  );
}

function PlayerDetail({ id, onClose }: { id: Id; onClose: () => void }) {
  const data = useData();
  const s = computeStats(data).get(id);
  const games = gamesForMember(data, id).slice(0, 10);
  const list = (m: Map<Id, number> | undefined) =>
    m && m.size ? topCounts(m).map(([p, n]) => `${nameOf(data, p)} (${n})`).join(', ') : '–';

  return (
    <Modal title={nameOf(data, id)} onClose={onClose} wide>
      {s ? (
        <>
          <div className="stat-row">
            <div><div className="stat-big">{s.played}</div><div className="muted">played</div></div>
            {data.settings.features.results && (
              <>
                <div><div className="stat-big">{s.won}</div><div className="muted">won</div></div>
                <div><div className="stat-big">{s.decided ? Math.round(s.winRate * 100) + '%' : '–'}</div><div className="muted">win rate</div></div>
              </>
            )}
          </div>
          <p><strong>Plays most with:</strong> {list(s.partners)}</p>
          <p><strong>Plays most against:</strong> {list(s.opponents)}</p>
          <h3>Last {games.length} games</h3>
          <ul className="history">
            {games.map((g) => (
              <GameLine key={g.id} game={g} />
            ))}
          </ul>
        </>
      ) : (
        <p className="lead">No games yet.</p>
      )}
    </Modal>
  );
}
