import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Modal from '../../components/ui/Modal.jsx';
import NoteField, { noteMissing } from '../../components/ui/NoteField.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Receipt from '../../components/paper/Receipt.jsx';
import Slip from '../../components/paper/Slip.jsx';
import WhatHappens from '../../components/paper/WhatHappens.jsx';
import { exitExamsApi } from '../../services/exitExamsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import './ExitExamPage.css';

const MAX = 1000;
const FIELD_ID = 'exit-justification';
const STAMP = { Pending: { tone: 'b', text: 'Pending' }, Approved: { tone: 'g', text: 'Approved' }, Rejected: { tone: 'r', text: 'Rejected' } };

const attemptText = (attempt) => `${attempt.season} ${attempt.academicYear}: ${attempt.grade}`;
const termText = (term) => `${term.season} ${term.year}`;

function placementNote(code, placement) {
  const offered = placement.terms.filter((term) => term.offered);
  const missing = placement.missingSeasons.length ? ` No upcoming ${placement.missingSeasons.join(' or ')} term is set up yet.` : '';
  if (offered.length === 0) return `${code} is not offered in any of the next ${placement.terms.length} terms.${missing}`;
  return `Offered in ${offered.map(termText).join(', ')}, so explain why it still can't go there.${missing}`;
}

// courseId (inside the graduation plan): only that course's exit exam; null means no course was put in the plan's
// Exit exam folder, so none is needed. Left out, the page covers the student's eligible course as before.
// onSent: told after a request is sent, so the graduation plan around it can update its submit rule.
export default function ExitExamPage({ courseId, onSent } = {}) {
  const scoped = courseId !== undefined;
  const { studentId } = useParams();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [justification, setJustification] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ status: current.data ? 'ready' : 'loading', data: current.data, error: '' }));
    exitExamsApi
      .eligibility(studentId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const data = view.data;
  const student = data?.student;
  const first = student?.fullName?.split(' ')[0] || 'the student';
  const course = data?.eligible && (!scoped || data.failedCourses[0]?.id === courseId) ? data.failedCourses[0] : null;
  const requests = (data?.requests || []).filter((r) => !scoped || (courseId && r.course?.id === courseId));
  const latest = requests[0] || null;
  const earlier = requests.slice(1);
  const missing = noteMissing(justification, true);
  const tooLong = justification.length > MAX;
  const sendWhy = missing ? `Write why ${course?.courseCode || 'the course'} can't be placed first.` : tooLong ? `Shorten the explanation to ${MAX} characters.` : '';

  const send = async () => {
    setBusy(true);
    setServerError('');
    try {
      await exitExamsApi.create({ studentId, courseId: course.id, justification: justification.trim() });
      setJustification('');
      setConfirming(false);
      setToast(`Exit-exam request for ${course.courseCode} sent. The coordinators were told.`);
      setReloadKey((key) => key + 1);
      onSent?.();
    } catch (err) {
      setServerError(cleanMessage(err.message));
      if (err.status === 409 || err.status === 400) setReloadKey((key) => key + 1);
    } finally {
      setBusy(false);
    }
  };

  const chip =
    view.status !== 'ready' ? null : latest && latest.status !== 'Rejected' ? (
      <span className={statusChipClass(latest.status)}>{latest.status}</span>
    ) : data.eligible ? (
      <span className="chip amber">Possible</span>
    ) : (
      <span className="chip red">Not possible</span>
    );

  return (
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS', 'EXIT_EXAM']}
      backTo={openedDirectly ? `/advisor/students/${studentId}` : undefined}
      help="An exit exam is only possible when the student has exactly one remaining failed course."
    >
      <PageHead title={student ? `Exit exam · ${student.fullName}` : 'Exit exam'} chip={chip} />

      {view.status === 'loading' && (
        <p className="px ee-wait" role="status">
          Checking {first}&apos;s failed courses
          <span className="cur" />
        </p>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col ee-g8">
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {view.status === 'ready' && scoped && !courseId && (
        <div className="col ee-body">
          <p className="ee-note mut">
            No exit exam is needed: no course is in the Exit exam folder.
            {data.eligible ? ` To use one, move ${data.failedCourses[0]?.courseCode || `${first}'s remaining failed course`} to Exit exam in step 1.` : ''}
          </p>
        </div>
      )}

      {view.status === 'ready' && !(scoped && !courseId) && (
        <div className="col ee-body">
          {latest && (
            <>
              <div className="ee-grid">
                <Receipt
                  title="Exit-exam request"
                  rows={[
                    ['Course', `${latest.course?.courseCode || 'Deleted course'}${latest.course?.courseName ? ` · ${latest.course.courseName}` : ''}`],
                    ['Sent by', latest.advisor?.fullName || 'an advisor'],
                    ['Sent', formatDateTime(latest.submittedAt)],
                    ...(latest.status !== 'Pending' && latest.respondedAt ? [[latest.status, formatDateTime(latest.respondedAt)]] : [])
                  ]}
                  signature={latest.status !== 'Pending' && latest.respondedBy?.fullName ? { name: latest.respondedBy.fullName, role: 'Coordinator' } : undefined}
                  stamp={STAMP[latest.status] ? { ...STAMP[latest.status], status: latest.status } : undefined}
                />
                <div className="ee-stk">
                  <Slip head={`Your explanation · ${formatDateTime(latest.submittedAt)}`}>{latest.justification}</Slip>
                  {latest.status !== 'Pending' && latest.responseNote && (
                    <Slip tone="rep" head={`Coordinator's note${latest.respondedAt ? ` · ${formatDateTime(latest.respondedAt)}` : ''}`} by={latest.respondedBy?.fullName ? { name: latest.respondedBy.fullName, rest: ' · Coordinator' } : undefined}>
                      {latest.responseNote}
                    </Slip>
                  )}
                </div>
              </div>
              {latest.status === 'Approved' && (
                <p className="ee-note">{first}&apos;s graduation plan can use an exit exam for {latest.course?.courseCode || 'the course'}, so it needs no term.</p>
              )}
              {latest.status === 'Rejected' && (
                <p className="ee-note">{latest.course?.courseCode || 'The course'} must be placed in a term before you submit the graduation plan.</p>
              )}
            </>
          )}

          {data.eligible && course && (
            <>
              {latest && <h3 className="ee-h">Send a new request</h3>}
              {/* Kept short: the course on one line, where it could go as one hint, then the explanation. */}
              <div className="col ee-new">
                <p className="ee-course">
                  <b>{course.courseCode}</b> {course.courseName} · {course.creditHours ?? '—'} h
                  <span className="mut"> · failed {course.attempts.map((a) => `${a.season} ${a.academicYear}`).join(', ')}</span>
                </p>
                {data.placement && <p className="mut ee-hint">{placementNote(course.courseCode, data.placement)}</p>}
                <NoteField
                  id={FIELD_ID}
                  label="Why it can't be placed"
                  required
                  maxLength={MAX}
                  rows={3}
                  value={justification}
                  onChange={setJustification}
                  placeholder={`For example: it is only offered in Winter, and ${first} graduates before the next Winter term.`}
                />
              </div>
              <div className="row wrap ee-foot">
                <span className="sp" />
                <button
                  type="button"
                  className="btn pri"
                  aria-haspopup="dialog"
                  disabled={Boolean(sendWhy)}
                  aria-describedby={tooLong ? 'ee-send-why' : undefined}
                  onClick={() => {
                    setServerError('');
                    setConfirming(true);
                  }}
                >
                  Request exit exam…
                </button>
              </div>
              {/* An empty explanation needs no warning: the field is marked Required and the button stays off. */}
              {tooLong && (
                <div className="ee-why">
                  <ReasonBox id="ee-send-why">{sendWhy}</ReasonBox>
                </div>
              )}
            </>
          )}

          {!data.eligible && !(latest && latest.status === 'Pending') && (
            <>
              {String(data.reason || '').trim() && <ReasonBox>{cleanMessage(data.reason)}</ReasonBox>}
              {data.failedCourses.length === 0 && !String(data.reason || '').trim() && (
                <p className="ee-note mut">No remaining failed course, so there is nothing for an exit exam to cover.</p>
              )}
              {data.failedCourses.length > 0 && (
                <ul className="ee-list" aria-label="Remaining failed courses">
                  {data.failedCourses.map((c) => (
                    <li key={c.id}>
                      <span className="nm">{c.courseCode}</span> · {c.courseName} · {c.creditHours ?? '—'} hours · {c.reasons.join(' and ').toLowerCase()} · offered in{' '}
                      {c.offeringSeason.join(', ') || 'no season'}
                      <span className="sub">Attempts: {c.attempts.map(attemptText).join('; ')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {earlier.length > 0 && (
            <div className="col ee-g8">
              <span className="lbl">Earlier requests</span>
              <ul className="ee-list">
                {earlier.map((request) => (
                  <li key={request.id}>
                    <span className={statusChipClass(request.status)}>{request.status}</span> {request.course?.courseCode || 'Deleted course'} · sent{' '}
                    {formatDateTime(request.submittedAt)} by {request.advisor?.fullName || 'an advisor'}
                    {request.responseNote && <span className="sub">Coordinator&apos;s note: {request.responseNote}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {confirming && course && (
        <Modal title="Send the exit-exam request?" icon="file" onClose={() => !busy && setConfirming(false)} busy={busy}>
          <dl className="dl">
            <dt>Course</dt>
            <dd>
              {course.courseCode} · {course.courseName}
            </dd>
            <dt>Student</dt>
            <dd>{[student?.fullName, student?.studentId].filter(Boolean).join(' · ')}</dd>
            <dt>Goes to</dt>
            <dd>Coordinators</dd>
          </dl>
          <WhatHappens
            items={[
              { kind: 'y', text: 'The coordinators get an alert and decide, with a note' },
              { kind: 'w', text: `You can't send another one for ${first} while this one waits` },
              { kind: 'y', text: `If it is approved, ${first}'s plan can use an exit exam for ${course.courseCode}` },
              { kind: 'n', text: `If it is rejected, ${course.courseCode} must be placed in a term before you submit the plan` }
            ]}
            footnote={`You can't take it back once it is sent. ${first} can see the request and the decision.`}
          />
          {serverError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col ee-g8">
                <b className="px">Could not send the request</b>
                <span>{serverError}</span>
                <span>Nothing was sent.</span>
              </div>
            </div>
          )}
          <div className="row ee-g12">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy} data-autofocus>
              Go back
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={send} disabled={busy}>
              {busy ? 'Sending…' : serverError ? 'Try again' : 'Send request'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
