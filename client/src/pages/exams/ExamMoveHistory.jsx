import { useEffect, useState } from 'react';
import { range12 } from '../../utils/appointments.js';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import { examPeriodsApi } from '../../services/examPeriodsApi.js';

// Exam timetabling, screen 5: the moves of one exam, newest first. Used on the move page (Coordinator) and on the
// history page (Administrator, Coordinator). reloadKey: change it to load again after a move.

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const dayText = (date) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}/${date.slice(0, 4)}`;
const stamp = (iso) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' });

function Place({ place }) {
  if (!place) return <div className="mut">Not placed</div>;
  return (
    <div>
      {place.weekday} {dayText(place.date)}, {range12(place.startTime, place.endTime)}
      {place.rooms?.length > 0 && <div className="cr-sub">{place.rooms.filter(Boolean).join(', ')}</div>}
    </div>
  );
}

// What the move did to the students, in a few words.
export function impactWords(impact = {}) {
  const parts = [];
  if (impact.newClashes) parts.push(`${plural(impact.newClashes, 'new clash', 'new clashes')}`);
  if (impact.newOverloads) parts.push(`${impact.newOverloads} over the daily limit`);
  if (impact.roomFit === false) parts.push('not enough seats');
  if (impact.newBackToBack) parts.push(`${impact.newBackToBack} back to back`);
  if (impact.newSecondChanceLoad) parts.push(`${impact.newSecondChanceLoad} second-chance load`);
  if (impact.resolvedClashes) parts.push(`fixed ${plural(impact.resolvedClashes, 'clash', 'clashes')}`);
  if (impact.resolvedOverloads) parts.push(`fixed ${impact.resolvedOverloads} over the limit`);
  return parts.length ? parts.join(' · ') : 'No new problems';
}

export default function ExamMoveHistory({ periodId, examId, reloadKey = 0 }) {
  const [view, setView] = useState({ status: 'loading', rows: [], error: null });
  const [again, setAgain] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView((prev) => (prev.status === 'ready' ? prev : { status: 'loading', rows: [], error: null }));
    examPeriodsApi
      .history(periodId, examId, { signal: controller.signal })
      .then((rows) => setView({ status: 'ready', rows, error: null }))
      .catch((err) => err.name !== 'AbortError' && setView({ status: 'error', rows: [], error: err }));
    return () => controller.abort();
  }, [periodId, examId, reloadKey, again]);

  if (view.status === 'loading') {
    return (
      <p className="px mh-pad" role="status">
        Loading the history…
      </p>
    );
  }
  if (view.status === 'error') {
    return (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setAgain((n) => n + 1)}>
            Try again
          </button>
        }
      >
        The history could not load. {view.error?.message}
      </S3State>
    );
  }
  if (view.rows.length === 0) {
    return <S3State title="Not moved yet">This exam is where the timetable generator put it. Moves by a coordinator are listed here.</S3State>;
  }
  return (
    <div className="tbl tt mh">
      <div className="th" role="row">
        <span>When</span>
        <span>From</span>
        <span>To</span>
        <span>Effect and reason</span>
      </div>
      <div className="tt-body">
        {view.rows.map((row) => (
          <div className="tr" key={row._id}>
            <div className="tt-nm">
              <b>{stamp(row.createdAt)}</b>
              <span>{row.by?.fullName || 'Unknown user'}</span>
            </div>
            <div className="tt-dl mh-from">
              <span className="tt-k">From</span>
              <Place place={row.from} />
            </div>
            <div className="tt-dl mh-to">
              <span className="tt-k">To</span>
              <Place place={row.to} />
            </div>
            <div className="mh-why">
              <span className="et-tags">
                {row.confirmed && <span className="chip red">Moved anyway</span>}
                <span className="cr-sub">{impactWords(row.impact)}</span>
              </span>
              <span>“{row.reason}”</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
