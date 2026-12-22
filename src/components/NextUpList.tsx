import { waitingGames } from '../domain/queue';
import { Icon } from './Icon';
import { useData } from '../hooks/hooks';
import { cancelGame, moveWaiting } from '../store/actions';
import { GamePlayers } from './controls';
import { askConfirm } from './prompts';

export function NextUpList() {
  const data = useData();
  const waiting = waitingGames(data);

  return (
    <section className="next-up">
      <div className="row-between next-up-head">
        <h2>Next up</h2>
        {data.settings.prePick.enabled && (
          <span className="muted">
            {waiting.length} of {data.settings.prePick.maxWaiting} · called to the next free court, in this order
          </span>
        )}
      </div>
      {waiting.length === 0 ? (
        <p className="muted">No games waiting. Free courts are filled as soon as a game is picked.</p>
      ) : (
        <ol className="next-up-list">
          {waiting.map((g, i) => (
            <li key={g.id} className="next-up-game">
              <span className="next-up-pos">{i + 1}</span>
              <span className="next-up-teams">
                <GamePlayers data={data} game={g} />
              </span>
              <span className="next-up-actions">
                <button className="btn btn-icon" disabled={i === 0} onClick={() => moveWaiting(g.id, -1)} aria-label="Move up"><Icon name="up" /></button>
                <button className="btn btn-icon" disabled={i === waiting.length - 1} onClick={() => moveWaiting(g.id, 1)} aria-label="Move down"><Icon name="down" /></button>
                <button
                  className="btn btn-icon"
                  aria-label="Cancel game"
                  onClick={async () => {
                    if (await askConfirm({ title: 'Cancel this game?', message: 'The players go back to the front of the queue.', confirmLabel: 'Cancel game', danger: true })) {
                      cancelGame(g.id);
                    }
                  }}
                >
                  <Icon name="close" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
