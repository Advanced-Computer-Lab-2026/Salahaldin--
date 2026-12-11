import { useCallback, useEffect, useState } from 'react';
import { range12 } from '../../utils/appointments.js';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Confirm from '../../components/s3/Confirm.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './ExamTimetablePage.css';
import './ExamClashesPage.css';
import './ExamMovePage.css';
import './ExamSecondChancePage.css';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { examPeriodsApi } from '../../services/examPeriodsApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { STATUS_CHIP, hasSecondChance, periodName } from '../../utils/examPeriods.js';

// Exam timetabling, screen 6 (Coordinator, Administrator): the second-chance midterm list of one exam. Students who
// missed the course's midterm sit it on the final's day, in the second-chance session paired with the final's session.
// Find a student by name or ID and add them, with an optional reason; take them off again. Only Final periods of
// Winter and Spring terms have second-chance midterms. The server checks the student is enrolled in the course.
// Only the Coordinator adds and removes students; the Administrator sees the list read-only.
//   /admin/exams/periods/:periodId/exams/:examId/second-chance   ·   /coordinator/exams/:periodId/exams/:examId/second-chance

const VIEWERS = {
  coordinator: { segment: 'COORDINATOR', list: '/coordinator/exams', canEdit: true },
  administrator: { segment: 'ADMINISTRATOR', list: '/admin/exams/periods', canEdit: false }
};
const MAX_REASON = 200;
const RESULTS = 8;

const dayText = (date) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}/${date.slice(0, 4)}`;
const addedText = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Africa/Cairo' });

export default function ExamSecondChancePage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const { periodId, examId } = useParams();
  const location = useLocation();
  const timetableTo = `${viewer.list}/${periodId}`;
  const [view, setView] = useState({ status: 'loading', data: null, period: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const [q, setQ] = useState('');
  const [found, setFound] = useState({ status: 'idle', rows: [], total: 0, error: null });
  const [reason, setReason] = useState('');
  const [adding, setAdding] = useState(''); // the student id being added
  const [addError, setAddError] = useState(null); // { id, text }
  const [removing, setRemoving] = useState(null); // the student row to take off
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([examPeriodsApi.secondChance(periodId, examId, { signal }), examPeriodsApi.get(periodId, { signal })])
      .then(([data, period]) => setView({ status: 'ready', data, period, error: null }))
      .catch((err) => err.name !== 'AbortError' && setView({ status: 'error', data: null, period: null, error: err }));
    return () => controller.abort();
  }, [periodId, examId, reloadKey]);

  // Student search, a moment after typing stops.
  const needle = q.trim();
  useEffect(() => {
    if (needle.length < 2) {
      setFound({ status: 'idle', rows: [], total: 0, error: null });
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setFound((prev) => ({ ...prev, status: 'loading' }));
      studentsApi
        .list({ search: needle, limit: RESULTS }, { signal: controller.signal })
        .then((res) => setFound({ status: 'ready', rows: res.students, total: res.total, error: null }))
        .catch((err) => err.name !== 'AbortError' && setFound({ status: 'error', rows: [], total: 0, error: err }));
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [needle]);

  const { data, period } = view;
  const code = data?.course?.courseCode || 'This course';
  const onList = new Set((data?.students || []).map((s) => String(s._id)));
  const reasonText = reason.trim();
  const reasonTooLong = reasonText.length > MAX_REASON;
  const published = period?.status === 'Published';

  const add = async (student) => {
    if (reasonTooLong) return;
    setAdding(student.id);
    setAddError(null);
    try {
      const next = await examPeriodsApi.addSecondChance(periodId, examId, { student: student.id, ...(reasonText ? { reason: reasonText } : {}) });
      setView((prev) => ({ ...prev, data: next }));
      setReason('');
      setToast(`${student.fullName} added to the ${code} second-chance list.${published ? ' They were notified.' : ''}`);
    } catch (err) {
      setAddError({ id: student.id, text: err.message });
    } finally {
      setAdding('');
    }
  };

  const remove = async () => {
    setBusy(true);
    setRemoveError('');
    try {
      const next = await examPeriodsApi.removeSecondChance(periodId, examId, removing._id);
      setView((prev) => ({ ...prev, data: next }));
      setToast(`${removing.fullName || 'The student'} was taken off the list.`);
      setRemoving(null);
    } catch (err) {
      setRemoveError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const allowed = period ? hasSecondChance(period.academicTerm?.season, period.kind) : true;
  const sitting =
    data && (data.date ? `${data.weekday} ${dayText(data.date)}, ${range12(data.startTime, data.endTime)}` : data.finalStatus === 'Scheduled' ? 'Set once a student is on the list' : 'Not set: its final has no day yet');
  const rooms = data?.rooms?.length ? data.rooms.map((r) => `${r.room?.code || 'Room'} (${r.seats})`).join(', ') : 'None yet';

  let body;
  if (view.status === 'error') {
    const missing = [400, 404].includes(view.error?.status);
    body = (
      <S3State
        title={missing ? 'Exam not found' : undefined}
        mood={missing ? undefined : 'worried'}
        action={
          missing ? (
            <Link className="btn" to={viewer.list}>
              Back to exam periods
            </Link>
          ) : (
            <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
              Try again
            </button>
          )
        }
      >
        {missing ? 'This exam is not in this exam period, or the link is wrong.' : `The second-chance list could not load. ${view.error?.message}`}
      </S3State>
    );
  } else if (view.status === 'loading') {
    body = (
      <p className="px" role="status">
        Loading the second-chance list…
      </p>
    );
  } else if (!allowed) {
    body = (
      <S3State
        title="No second-chance midterms here"
        action={
          <Link className="btn" to={timetableTo}>
            Back to the timetable
          </Link>
        }
      >
        Second-chance midterms are sat during the Final period of a Winter or Spring term. {periodName(period)} has none.
      </S3State>
    );
  } else {
    body = (
      <>
        {data.finalStatus === 'NoExam' && (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            {code} has no exam in this period, so nobody can be added. The Coordinator can give it an exam again from the timetable.
          </div>
        )}
        {viewer.canEdit && published && data.finalStatus !== 'NoExam' && (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            This timetable is published: a student you add is notified of their sitting straight away.
          </div>
        )}

        <section className="win" aria-labelledby="sc-sit">
          <div className="win-t wt">
            <span className="t" id="sc-sit">
              The sitting
            </span>
          </div>
          <dl className="dl sc-dl">
            <dt>When</dt>
            <dd>{sitting}</dd>
            <dt>Rooms</dt>
            <dd>{rooms}</dd>
            <dt>Rule</dt>
            <dd>Students who missed the {code} midterm sit it on the day of its final, in the second-chance session nearest the final. If the final moves, the sitting moves with it.</dd>
          </dl>
        </section>

        {viewer.canEdit && data.finalStatus !== 'NoExam' && (
          <section className="win" aria-labelledby="sc-add">
            <div className="win-t wt">
              <span className="t" id="sc-add">
                Add a student
              </span>
            </div>
            <div className="sc-add">
              <div className="ltb-q sc-q">
                <i className="ic ic-search" aria-hidden="true" />
                <label className="vh" htmlFor="sc-search">
                  Find a student by name, student ID or email
                </label>
                <input id="sc-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, student ID or email" autoComplete="off" />
              </div>
              <Field
                id="sc-reason"
                label="Reason (optional)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Sick leave on the midterm day"
                autoComplete="off"
                maxLength={MAX_REASON + 20}
                help={`Kept with the student on the list. ${reasonText.length}/${MAX_REASON} characters.`}
                error={reasonTooLong ? `Keep it to ${MAX_REASON} characters.` : ''}
              />
            </div>
            <div aria-live="polite">
              {needle.length < 2 ? (
                <p className="mv-pad u-m-0 mut">Type at least 2 characters. Only students enrolled in {code} this term can be added.</p>
              ) : found.status === 'loading' && found.rows.length === 0 ? (
                <p className="px mv-pad" role="status">
                  Searching…
                </p>
              ) : found.status === 'error' ? (
                <div className="alert" role="alert">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <span>The search failed. {found.error?.message}</span>
                </div>
              ) : found.rows.length === 0 ? (
                <p className="mv-pad u-m-0">No student matches “{needle}”.</p>
              ) : (
                <div className="tbl tt sc-res">
                  <div className="tt-body">
                    {found.rows.map((s) => {
                      const already = onList.has(String(s.id));
                      const err = addError?.id === s.id ? addError.text : '';
                      return (
                        <div className="tr" key={s.id}>
                          <div className="tt-nm">
                            <b>{s.fullName}</b>
                            <span>
                              {s.studentId || 'No student ID'}
                              {s.major ? ` · ${s.major}${s.currentSemester ? ` semester ${s.currentSemester}` : ''}` : ''}
                            </span>
                          </div>
                          <div className="sc-act">
                            {err && (
                              <span className="msg-err" role="alert">
                                <i className="ic ic-warn" aria-hidden="true" />
                                {err}
                              </span>
                            )}
                            {already ? (
                              <span className="chip green">On the list</span>
                            ) : (
                              <button type="button" className="btn sm pri" disabled={Boolean(adding) || reasonTooLong} onClick={() => add(s)} aria-label={`Add ${s.fullName}`}>
                                <i className="ic ic-plus" aria-hidden="true" />
                                {adding === s.id ? 'Adding…' : 'Add'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {found.total > found.rows.length && <p className="help mv-pad u-m-0">Showing {found.rows.length} of {found.total}. Type more of the name or ID to narrow it down.</p>}
                </div>
              )}
            </div>
          </section>
        )}

        <section className="win" aria-labelledby="sc-list">
          <div className="win-t wt">
            <span className="t" id="sc-list">
              On the list ({data.students.length})
            </span>
          </div>
          {data.students.length === 0 ? (
            <S3State title="Nobody yet">Nobody sits the {code} midterm again.{viewer.canEdit ? ' Add a student who missed it above.' : ''}</S3State>
          ) : (
            <div className="tbl tt sc-tbl">
              <div className="th" role="row">
                <span>Student</span>
                <span>Reason</span>
                <span>Added</span>
                <span />
              </div>
              <div className="tt-body">
                {data.students.map((s) => (
                  <div className="tr" key={s._id}>
                    <div className="tt-nm">
                      <b>{s.fullName || 'Unknown student'}</b>
                      <span>{s.studentId || 'No student ID'}</span>
                    </div>
                    <div className="tt-dl">
                      <span className="tt-k">Reason</span>
                      {s.reason ? <div>{s.reason}</div> : <div className="mut">No reason given</div>}
                    </div>
                    <div className="tt-dl">
                      <span className="tt-k">Added</span>
                      <div>
                        {s.addedAt ? addedText(s.addedAt) : '—'}
                        {s.addedBy?.fullName && <div className="cr-sub">by {s.addedBy.fullName}</div>}
                      </div>
                    </div>
                    <div className="sc-act">
                      {viewer.canEdit && (
                        <button
                          type="button"
                          className="btn sm dan"
                          onClick={() => {
                            setRemoveError('');
                            setRemoving(s);
                          }}
                          aria-label={`Take ${s.fullName || 'this student'} off the list`}
                        >
                          <i className="ic ic-x" aria-hidden="true" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </>
    );
  }

  return (
    <Shell
      path={[viewer.segment, 'EXAMS', 'SECOND_CHANCE']}
      backTo={location.state?.back || timetableTo}
      help={
        viewer.canEdit
          ? "Add each student who missed this course's midterm. They sit it on the final's day, in the paired second-chance session."
          : "The students who missed this course's midterm. They sit it on the final's day, in the paired second-chance session."
      }
    >
      <div className="s3">
        <PageHead
          title={data?.course && allowed ? `${code}: second-chance midterm` : 'Second-chance midterm'}
          chip={period ? <span className={`chip ${STATUS_CHIP[period.status] || ''}`.trim()}>{periodName(period)}</span> : undefined}
          subtitle={data?.course && allowed ? `${data.course.courseName || ''} · ${data.students.length} on the list` : 'The students who sit a missed midterm in the Final period.'}
          actions={
            data && (
              <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <Link className="btn" to={`${timetableTo}?exam=${examId}`}>
                  <i className="ic ic-cal" aria-hidden="true" />
                  Timetable
                </Link>
                {viewer.canEdit && allowed && data.finalStatus !== 'NoExam' && (
                  <Link className="btn" to={`${timetableTo}?move=${examId}`}>
                    <i className="ic ic-grid" aria-hidden="true" />
                    {data.finalStatus === 'Scheduled' ? 'Move its final' : 'Place its final'}
                  </Link>
                )}
              </div>
            )
          }
        />
        {body}
      </div>

      {removing && (
        <Confirm
          title={`Take ${removing.fullName || 'this student'} off the list?`}
          keepLabel="Keep them"
          doLabel="Take off the list"
          danger
          busy={busy}
          error={removeError}
          onKeep={() => !busy && setRemoving(null)}
          onDo={remove}
        >
          <p className="u-m-0">They no longer sit the {code} midterm in this period. You can add them again later.</p>
        </Confirm>
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
