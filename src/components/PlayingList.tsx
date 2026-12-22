import { announceGame } from '../callout/calloutQueue';
import type { Game, Id } from '../domain/types';
import { minutesSince, useData, useNow } from '../hooks/hooks';
import { nameOf, tagStyle } from './controls';
import { Icon } from './Icon';
import { editReservationPlayers, releaseFlow, timeOfDay } from './reserve';

/**
 * Used when court numbers are hidden: every game on court as one list, in the
 * order they went on. The game that has been on longest is at the top, as it
 * is the most likely to come off next.
 */
export function PlayingList({ onResult }: { onResult: (game: Game) => void }) {
  const data = useData();
  const now = useNow();
  const games = data.games.filter((g) => g.status === 'playing').sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
  const courts = data.courts.filter((c) => c.enabled && !c.reservation).length;
  const reserved = data.courts.filter((c) => c.enabled && c.reservation);
  const tags = (ids: Id[]) =>
    ids.map((id) => (
      <span key={id} className="court-player" style={tagStyle(data, id)}>
        {nameOf(data, id)}
      </span>
    ));

  return (
    <section className="playing">
      <div className="row-between" style={{ marginBottom: 0 }}>
        <h2>Playing now</h2>
        <span className="muted">
          {games.length} of {courts} courts in use · longest on court at the top
        </span>
      </div>
      {reserved.map((c) => (
        <div key={c.id} className="reserved-note">
          <span>
            <strong>{c.name}: {c.reservation!.label}</strong> · not for regular play
            {c.reservation!.until ? ` · until ${timeOfDay(c.reservation!.until)}` : ''}
            {c.reservation!.players.length > 0 && (
              <span className="tag-row" style={{ marginTop: '0.3rem' }}>
                {c.reservation!.players.map((id) => (
                  <span key={id} className="name-tag" style={tagStyle(data, id)}>
                    {nameOf(data, id)}
                    {data.games.some((g) => g.status !== 'finished' && g.status !== 'cancelled' && [...g.teamA, ...g.teamB].includes(id)) && ' · playing'}
                  </span>
                ))}
              </span>
            )}
          </span>
          <span className="row">
            <button className="btn" onClick={() => editReservationPlayers(c.id)}>Edit players</button>
            <button className="btn" onClick={() => releaseFlow(c.id)}>Release</button>
          </span>
        </div>
      ))}
      {games.length === 0 ? (
        <p className="muted">No games on court.</p>
      ) : (
        <ol className="playing-list">
          {games.map((g, i) => (
            <li key={g.id} className="playing-game">
              <span className="playing-pos">{i + 1}</span>
              <span className="playing-teams">
                {g.teamsPending ? (
                  tags([...g.teamA, ...g.teamB])
                ) : (
                  <>
                    {tags(g.teamA)}
                    <span className="vs">v</span>
                    {tags(g.teamB)}
                  </>
                )}
              </span>
              <span className="playing-time">{minutesSince(g.startedAt, now)}</span>
              <button className="btn btn-icon" onClick={() => announceGame(data, g)} aria-label="Call these players again">
                <Icon name="speaker" />
              </button>
              <button className="btn btn-primary" onClick={() => onResult(g)}>
                Game over
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
