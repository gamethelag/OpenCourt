import { roundName, upcomingMatches, entryOf } from '../domain/tournament';
import { useData } from '../hooks/hooks';
import { TeamNames } from './controls';

/** On the Courts page: the tournament matches waiting for a court, in the order they'll go on. */
export function TournamentUpNext() {
  const data = useData();
  const t = data.tournaments.find((x) => x.status === 'running');
  if (!t) return null;
  const upcoming = upcomingMatches(t);
  const courts = t.courtIds.map((id) => data.courts.find((c) => c.id === id)?.name).filter(Boolean);
  const label = (groupId?: string) => t.groups?.find((g) => g.id === groupId)?.name;
  return (
    <section className="next-up tournament-next">
      <div className="row-between next-up-head">
        <h2>{t.name}: next matches</h2>
        <span className="muted">
          {upcoming.length ? `${upcoming.length} waiting` : 'none waiting'} · on {courts.join(', ')}
        </span>
      </div>
      {upcoming.length === 0 ? (
        <p className="muted">Every ready match is on court. More appear as results come in.</p>
      ) : (
        <ol className="next-up-list">
          {upcoming.slice(0, 4).map((m, i) => (
            <li key={m.id} className="next-up-game">
              <span className="next-up-pos">{i + 1}</span>
              <span className="tag tag-tournament">
                {label(m.groupId) ? `${label(m.groupId)} · ` : ''}
                {roundName(t, m.round, m.stage)}
              </span>
              <span className="next-up-teams">
                <TeamNames data={data} ids={entryOf(t, m.entryA)!.players} />
                <span className="vs">v</span>
                <TeamNames data={data} ids={entryOf(t, m.entryB)!.players} />
              </span>
            </li>
          ))}
          {upcoming.length > 4 && <li className="muted small">and {upcoming.length - 4} more on the Tournament page</li>}
        </ol>
      )}
    </section>
  );
}
