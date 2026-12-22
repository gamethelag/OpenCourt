import { useMemo, useState } from 'react';
import { nameOf } from '../../components/controls';
import { Icon } from '../../components/Icon';
import { attendanceByNight, attendanceCsv, nightsAttended } from '../../domain/stats';
import type { Id } from '../../domain/types';
import { useData } from '../../hooks/hooks';

const time = (t?: number) => (t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
const date = (t: number) => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function downloadCsv(text: string) {
  const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }); // BOM so Excel reads names correctly
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `opencourt-attendance-${new Date().toLocaleDateString('en-CA')}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Who came on which club night, and when they arrived and left. */
export function AttendanceAdmin() {
  const data = useData();
  const nights = useMemo(() => attendanceByNight(data), [data]);
  const counts = useMemo(() => nightsAttended(data), [data]);
  const [nightId, setNightId] = useState<Id | undefined>(nights[0]?.sessionId);
  const night = nights.find((n) => n.sessionId === nightId);

  const totals = data.members
    .filter((m) => !m.archived)
    .map((m) => ({ m, n: counts.get(m.id) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.m.name.localeCompare(b.m.name));

  if (!nights.length) return <p className="lead">No club nights yet. Attendance is logged when players tap “Attending”.</p>;

  return (
    <div className="stats-columns">
      <section>
        <div className="row-between">
          <h2 style={{ margin: 0 }}>Club nights</h2>
          <button className="btn" onClick={() => downloadCsv(attendanceCsv(data))}>
            <Icon name="download" /> Download attendance (CSV)
          </button>
        </div>
        <div className="night-list">
          {nights.map((n) => (
            <button key={n.sessionId} className={`btn ${n.sessionId === nightId ? 'btn-primary' : ''}`} onClick={() => setNightId(n.sessionId)}>
              {date(n.startedAt)} · {new Set(n.visits.map((v) => v.memberId)).size} attended
              {n.sessionId === data.currentSessionId && ' (tonight)'}
            </button>
          ))}
        </div>
        {night && (
          <table className="table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Arrived</th>
                <th>Left</th>
              </tr>
            </thead>
            <tbody>
              {night.visits.map((v, i) => (
                <tr key={i}>
                  <td>
                    {nameOf(data, v.memberId)}
                    {data.members.find((m) => m.id === v.memberId)?.guest && <span className="tag">guest</span>}
                  </td>
                  <td>{time(v.inAt)}</td>
                  <td>{v.outAt ? time(v.outAt) : <span className="tag tag-good">still here</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section>
        <h2>Nights attended</h2>
        <table className="table">
          <tbody>
            {totals.map(({ m, n }) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>{n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
