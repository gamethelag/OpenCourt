import { announceGame } from '../callout/calloutQueue';
import { Icon } from './Icon';
import type { Court, Game, Id } from '../domain/types';
import { minutesSince, useData, useNow } from '../hooks/hooks';
import { nameOf, tagStyle } from './controls';
import { CourtMarkings } from './CourtMarkings';
import { roundName } from '../domain/tournament';
import type { Tournament } from '../domain/types';
import { editReservationPlayers, releaseFlow, reserveFlow, timeOfDay } from './reserve';

export function CourtGrid({ onResult }: { onResult: (game: Game) => void }) {
  const data = useData();
  const now = useNow();
  const { courtRows, courtCols } = data.settings;
  // In hall order, as phones list the courts one after another.
  const courts = [...data.courts].sort((a, b) => a.row - b.row || a.col - b.col);
  const playing = new Map(data.games.filter((g) => g.status === 'playing').map((g) => [g.courtId, g]));

  return (
    <div className="court-grid" style={{ gridTemplateColumns: `repeat(${courtCols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${courtRows}, minmax(0, 1fr))` }}>
      {courts.map((court) => (
        <CourtCard key={court.id} court={court} game={playing.get(court.id)} now={now} onResult={onResult} />
      ))}
    </div>
  );
}

function CourtCard({ court, game, now, onResult }: { court: Court; game?: Game; now: number; onResult: (g: Game) => void }) {
  const data = useData();
  const tournament = data.tournaments.find((t) => t.status === 'running' && t.courtIds.includes(court.id));
  const names = (ids: Id[]) =>
    ids.map((id) => (
      <div key={id} className="court-player" style={tagStyle(data, id)}>
        {nameOf(data, id)}
      </div>
    ));

  return (
    <section className={`court ${game ? 'busy' : 'free'} ${court.enabled ? '' : 'closed'} ${court.reservation && !game ? 'reserved' : ''}`} style={{ gridRow: court.row + 1, gridColumn: court.col + 1 }}>
      <header className="court-head">
        <h3>{court.name}</h3>
        {tournament && (
          <span className="tag tag-tournament" title={tournament.name}>
            {game ? matchLabel(tournament, game.id) : 'Tournament'}
          </span>
        )}
        {court.reservation && !game && (
          <>
            <button className="btn" onClick={() => editReservationPlayers(court.id)}>
              Edit players
            </button>
            <button className="btn" onClick={() => releaseFlow(court.id)}>
              Release
            </button>
          </>
        )}
        {!court.reservation && court.enabled && !tournament && (
          <button className="btn btn-quiet" onClick={() => reserveFlow(court.id)} title={game ? 'Hold this court once this game ends' : undefined}>
            Reserve
          </button>
        )}
        {game && (
          <>
            <span className="court-time">{minutesSince(game.startedAt, now)}</span>
            <button className="btn btn-icon" onClick={() => announceGame(data, game)} aria-label="Call these players again" title="Call again">
              <Icon name="speaker" />
            </button>
            <button className="btn btn-primary" onClick={() => onResult(game)}>
              Game over
            </button>
          </>
        )}
      </header>
      <div className="court-surface">
        <CourtMarkings />
        {court.reservation && !game ? (
          <div className="court-reserved">
            <strong>{court.reservation.label}</strong>
            <span>Not for regular play{court.reservation.until ? ` · until ${timeOfDay(court.reservation.until)}` : ''}</span>
            {court.reservation.players.length > 0 && (
              <div className="reserved-players">
                {court.reservation.players.map((id) => {
                  const playing = data.games.some((g) => (g.status === 'playing' || g.status === 'waiting') && [...g.teamA, ...g.teamB].includes(id));
                  return (
                    <span key={id} className={`court-player ${playing ? 'still-playing' : ''}`} style={tagStyle(data, id)} title={playing ? 'Still playing, joins after their game' : undefined}>
                      {nameOf(data, id)}
                      {playing && ' · playing'}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        ) : !court.enabled ? (
          <div className="court-label">Closed</div>
        ) : !game ? (
          <div className="court-label">{tournament ? 'Tournament' : 'Free'}</div>
        ) : game.teamsPending ? (
          <div className="court-players pending">
            {names([...game.teamA, ...game.teamB])}
            <small className="court-note">pairs decided on court</small>
          </div>
        ) : (
          <div className="court-players">
            <div className="court-side">{names(game.teamA)}</div>
            <div className="court-side">{names(game.teamB)}</div>
          </div>
        )}
        {court.reservation && game && (
          <div className="court-reserved-next">
            <span>
              <strong>Reserved next: {court.reservation.label}</strong>
              {court.reservation.players.length > 0 && ` · ${court.reservation.players.length} players`}
              {court.reservation.until ? ` · ${Math.round((court.reservation.until - court.reservation.from) / 60000)} min` : ''}
            </span>
            <button className="btn" onClick={() => editReservationPlayers(court.id)}>
              Edit
            </button>
            <button className="btn" onClick={() => releaseFlow(court.id)}>
              Cancel
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/** "Group B · Round 2", or the knockout round ("Semi-finals"). */
function matchLabel(t: Tournament, gameId: string): string {
  const m = t.matches.find((x) => x.gameId === gameId);
  if (!m) return t.name;
  const group = t.groups?.find((g) => g.id === m.groupId);
  return group ? `${group.name} · ${roundName(t, m.round, 'group')}` : roundName(t, m.round, m.stage);
}
