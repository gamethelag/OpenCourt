import { useCallout } from '../callout/calloutQueue';

/** The large "go to court" notice. */
export function CalloutBanner() {
  const { current, dismiss } = useCallout();
  if (!current) return null;
  const names = (n: string[]) => n.join(' & ');
  return (
    <div className="callout" role="alert" onClick={dismiss}>
      <div className="callout-court">{current.courtName}</div>
      {current.pending ? (
        <div className="callout-teams">{[...current.teamA, ...current.teamB].join(', ')}</div>
      ) : (
        <div className="callout-teams">
          <div>{names(current.teamA)}</div>
          <div className="vs">v</div>
          <div>{names(current.teamB)}</div>
        </div>
      )}
      <div className="callout-hint">
        {current.courtName === 'You’re on' ? 'Please take the next free court' : `Please go to ${current.courtName}`} · tap to close
      </div>
    </div>
  );
}
