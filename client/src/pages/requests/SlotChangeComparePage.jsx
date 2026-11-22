import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { LoadingWindow } from '../../components/requests/RequestParts.jsx';
import SlotChangeDecisionPanel, { SlotChangeDecisionResult } from '../../components/requests/SlotChangeDecisionPanel.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { slotChangeReviewApi } from '../../services/requestsApi.js';
import { SLOT_STYLE } from '../../utils/offerings.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime, formatTime } from '../../utils/formatDate.js';
import './SlotChangeComparePage.css';

/*
 * req 47: compare an advising student's current slot with the other groups of the same type, their remaining seats
 * and the clashes each would make with the student's timetable. For the Advisor (own students) and the Coordinator
 * (any student). Opened from a Pending request in the slot-change list (req 43); the server compares Pending
 * requests only.
 * req 48: under the comparison, the Advisor or Coordinator approves (picking the replacement group) or rejects the
 * request with an optional note (components/requests/SlotChangeDecisionPanel.jsx). After the decision the page shows
 * it instead of the comparison, because the server only compares Pending requests.
 * GET /api/slotChangeRequests/:id/alternatives (services/requestsApi.js).
 */

const VIEWERS = {
  coordinator: {
    path: ['COORDINATOR', 'REQUESTS_INBOX', 'SLOT_CHANGES', 'COMPARE_SLOTS'],
    back: '/coordinator/inbox/slot-changes',
    backLabel: 'Slot-change requests'
  },
  advisor: {
    path: ['ADVISOR', 'PLANS_AND_REQUESTS', 'SLOT_CHANGES', 'COMPARE_SLOTS'],
    back: '/advisor/plans/slot-changes',
    backLabel: 'Slot-change requests'
  }
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const groupName = (type, n) => `${type} ${n ?? '?'}`;
const sessionTime = (s) => `${s.day} ${s.startTime}–${s.endTime}`;
// "CSEN 501 lecture 2 · Sun 08:30–10:00"
const clashText = (c) =>
  `${[c.courseCode || 'Another course', String(c.type || '').toLowerCase(), c.groupNumber].filter((part) => part != null && part !== '').join(' ')} · ${sessionTime(c)}`;

// Why an alternative can't be picked, in the order the student would meet them.
function reasons(group) {
  const list = [];
  if (group.isFull) list.push('No seats left');
  if (group.clashes?.length) list.push(`Clashes with ${plural(group.clashes.length, 'session', 'sessions')}`);
  if (group.attachedGroups?.length) {
    const held = group.attachedGroups.map((g) => groupName(g.type, g.groupNumber)).join(', ');
    list.push(`The student's ${held} belong to another lecture group`);
  }
  return list;
}

function GroupCell(row) {
  const style = SLOT_STYLE[row.type];
  return (
    <>
      <span className={`chip ${style?.chip || ''}`.trim()}>{groupName(row.type, row.groupNumber)}</span>
      {row.lectureGroup != null && <span className="sub">Lecture group {row.lectureGroup}</span>}
    </>
  );
}

function SessionsCell(row) {
  if (!row.sessions?.length) return <span className="mut">No sessions</span>;
  return (
    <ul className="scp-list">
      {row.sessions.map((s) => (
        <li key={String(s.slotId)}>
          {sessionTime(s)}
          {s.room ? ` · ${s.room}` : ''}
          <span className="sub">
            {s.remainingCapacity ?? '?'} of {s.maxCapacity ?? '?'} seats left
          </span>
        </li>
      ))}
    </ul>
  );
}

function SeatsCell(row) {
  if (row.remainingCapacity == null) return <span className="mut">Unknown</span>;
  if (row.isFull) return <span className="chip red">Full</span>;
  return <b className="scp-num">{row.remainingCapacity}</b>;
}

function ClashesCell(row) {
  if (!row.clashes?.length) return <span className="scp-ok">✓ No clash</span>;
  return (
    <ul className="scp-list scp-bad">
      {row.clashes.map((c, i) => (
        <li key={`${c.courseId}-${c.type}-${c.groupNumber}-${i}`}>✕ {clashText(c)}</li>
      ))}
    </ul>
  );
}

function ResultCell(row) {
  if (row.isCurrent) return <span className="chip blue">Student's slot now</span>;
  if (row.isAvailable) return <span className="chip green">Available</span>;
  return (
    <>
      <span className="chip red">Not available</span>
      {reasons(row).map((text) => (
        <span key={text} className="sub">
          {text}
        </span>
      ))}
    </>
  );
}

const COLUMNS = [
  { key: 'group', header: 'Group', width: 'minmax(150px, 0.9fr)', render: GroupCell },
  { key: 'sessions', header: 'Sessions', width: 'minmax(190px, 1.3fr)', render: SessionsCell },
  { key: 'seats', header: 'Seats left', width: '120px', render: SeatsCell },
  { key: 'clashes', header: 'Timetable clashes', width: 'minmax(190px, 1.3fr)', render: ClashesCell },
  { key: 'result', header: 'Can move here', width: 'minmax(160px, 1fr)', render: ResultCell }
];

// The page's error states: the request is not Pending any more (409), it is missing (400/404), or the server failed.
function CompareError({ error, onRetry, backTo, backLabel }) {
  const missing = error.status === 404 || error.status === 400;
  const closed = error.status === 409;
  const title = closed
    ? 'Nothing to compare'
    : missing
      ? 'Not found'
      : error.status === 403
        ? 'You cannot open this'
        : 'Could not load the slots';
  const text = closed
    ? `${error.message}. Go back to the list to see its status.`
    : missing
      ? 'This request does not exist or you are not allowed to see it. Go back and pick one from the list.'
      : error.message;
  return (
    <div className={`alert ${closed ? 'info' : ''}`.trim()} role="alert">
      <i className={`ic ${closed ? 'ic-clock' : 'ic-warn'} lg`} aria-hidden="true" />
      <div className="col scp-alert">
        <b className="px">{title}</b>
        <span>{text}</span>
        <div className="row">
          {!missing && !closed && error.status !== 403 && (
            <button type="button" className="btn sm" onClick={onRetry}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          )}
          <Link className="btn sm" to={backTo}>
            <i className="ic ic-left" aria-hidden="true" />
            {backLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function SlotChangeComparePage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [cameFromApp] = useState(location.key !== 'default');
  const [view, setView] = useState({ status: 'loading', data: null, error: null, loadedAt: null });
  const [loadKey, setLoadKey] = useState(0);
  const [decided, setDecided] = useState(null);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) =>
      current.status === 'ready' ? { ...current, status: 'refreshing' } : { status: 'loading', data: null, error: null, loadedAt: null }
    );
    slotChangeReviewApi
      .alternatives(id, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: null, loadedAt: new Date() }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err, loadedAt: null });
      });
    return () => controller.abort();
  }, [id, loadKey]);

  const retry = () => setLoadKey((k) => k + 1);
  const onDecided = (row, movedTo) => {
    setDecided(row);
    const who = view.data?.student?.fullName?.split(' ')[0] || 'The student';
    setToast(
      row?.status === 'Approved'
        ? `Approved. ${who} now has ${view.data?.course?.courseCode || 'the course'} ${movedTo} and was told about it.`
        : `Rejected. ${who} was told about it.`
    );
  };
  const data = view.data;
  const ready = view.status === 'ready' || view.status === 'refreshing';
  const status = decided?.status || (ready ? data.request?.status : null);
  const type = data?.type;
  const alternatives = Array.isArray(data?.alternatives) ? data.alternatives : [];
  const available = alternatives.filter((g) => g.isAvailable).length;
  const rows = data?.current ? [{ ...data.current, isCurrent: true }, ...alternatives] : alternatives;
  const student = data?.student;
  const course = data?.course;
  const current = data?.current;
  const availableGroups = alternatives.filter((g) => g.isAvailable).map((g) => g.groupNumber);
  const typeWord = String(type || 'slot').toLowerCase();

  const subtitle = ready
    ? [
        student ? `${student.fullName} · ${student.studentId || 'no student ID'}` : 'Unknown student',
        course ? `${course.courseCode} ${course.courseName}` : null,
        data.academicTerm?.label
      ]
        .filter(Boolean)
        .join(' · ')
    : "An advising student's slot-change request.";

  const footer = ready && (
    <>
      <span>
        {view.status === 'refreshing'
          ? 'Loading…'
          : `Current ${typeWord} and ${plural(alternatives.length, 'alternative', 'alternatives')}`}
      </span>
      <span className="sp" />
      {view.loadedAt && <span className="mut">Updated {formatTime(view.loadedAt)}</span>}
      <button type="button" className="btn sm" onClick={retry} disabled={view.status === 'refreshing'}>
        <i className="ic ic-clock" aria-hidden="true" />
        Refresh
      </button>
    </>
  );

  return (
    <Shell path={viewer.path} backTo={viewer.back} onBack={(goToList) => (cameFromApp ? navigate(-1) : goToList())}>
      <PageHead
        title="Compare slots"
        subtitle={subtitle}
        actions={status ? <span className={statusChipClass(status)}>{status}</span> : null}
      />

      {view.status === 'loading' && <LoadingWindow title="Slot-change request" text="Loading the slots" />}

      {view.status === 'error' && <CompareError error={view.error} onRetry={retry} backTo={viewer.back} backLabel={viewer.backLabel} />}

      {ready && (
        <>
          <Window title="Slot-change request" icon="file" bodyClassName="win-b col scp-request">
            {/* After a decision the groups it shows are out of date, so it is left out. */}
            {!decided && (
              <div className="ticket scp-ticket" role="group" aria-label={`The student's ${typeWord} and the groups it can change to`}>
                <div className="tk-s">
                  <small>Student has now</small>
                  <b>{current?.groupNumber ?? '—'}</b>
                  <small>{current ? groupName(type, current.groupNumber) : 'Group not set'}</small>
                </div>
                <div className="tk-x" aria-hidden="true">
                  →
                </div>
                <div className="tk-s get">
                  <small>Available to move to</small>
                  <span className="tk-gs">{availableGroups.length ? availableGroups.map((g) => <b key={g}>{g}</b>) : <b>—</b>}</span>
                  <small>
                    {alternatives.length
                      ? `${available} of ${plural(alternatives.length, 'alternative', 'alternatives')} available`
                      : 'No alternatives'}
                  </small>
                </div>
              </div>
            )}

            <dl className="dl">
              <dt>Student</dt>
              <dd>{student ? `${student.fullName} · ${student.studentId || 'no student ID'}` : 'Unknown student'}</dd>
              <dt>Course</dt>
              <dd>{course ? `${course.courseCode} · ${course.courseName}` : 'Course not found'}</dd>
              <dt>Slot to change</dt>
              <dd>
                {current ? groupName(type, current.groupNumber) : '—'}
                {current?.sessions?.length ? ` · ${current.sessions.map(sessionTime).join(', ')}` : ''}
              </dd>
              <dt>Term</dt>
              <dd>{data.academicTerm?.label || '—'}</dd>
              <dt>Submitted</dt>
              <dd>{data.request?.submittedAt ? formatDateTime(data.request.submittedAt) : '—'}</dd>
              <dt>Student note</dt>
              <dd className="scp-note">{data.request?.preferenceNote || 'No note'}</dd>
            </dl>
          </Window>

          {decided && <SlotChangeDecisionResult request={decided} />}

          {!decided && (
            <Window title={`Current ${typeWord} and alternatives`} icon="list" bodyClassName={null} footer={footer}>
              <div className="rescap" aria-live="polite">
                <b>
                  {plural(alternatives.length, 'alternative', 'alternatives')} · {available} available
                </b>
                <span className="mut">Seats left of a group = its fullest session</span>
              </div>
              <DataTable
                label={`The student's ${typeWord} and the other ${typeWord} groups`}
                className="scp-table"
                columns={COLUMNS}
                rows={rows}
                getRowKey={(row) => `${row.isCurrent ? 'current' : 'alt'}-${row.type}-${row.groupNumber}`}
                loading={view.status === 'refreshing'}
                emptyTitle="No groups"
                emptyMessage="This course has no groups of this type open to the student."
              />
              {alternatives.length === 0 && (
                <div className="win-b">
                  <div className="alert info" role="status">
                    <i className="ic ic-clock lg" aria-hidden="true" />
                    <div className="col scp-alert">
                      <b className="px">No alternatives</b>
                      <span>
                        No other {typeWord} group of {course?.courseCode || 'this course'} is open to this student
                        {type !== 'Lecture' && current?.lectureGroup != null ? ` in lecture group ${current.lectureGroup}` : ''}.
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </Window>
          )}

          {!decided && data.request?.status === 'Pending' && (
            <SlotChangeDecisionPanel data={data} onDecided={onDecided} onStale={retry} />
          )}
        </>
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
