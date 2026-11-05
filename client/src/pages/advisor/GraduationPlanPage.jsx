import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Toast from '../../components/ui/Toast.jsx';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { autoPlace, checkPlan, planContext } from '../../utils/graduationPlan.js';
import { formatDate } from '../../utils/formatDate.js';
import './GraduationPlanPage.css';

const STATUS_CHIP = { Passed: 'green', 'In progress': 'blue', Failed: 'red', Unattended: 'red', 'Not taken': 'amber' };
const PLAN_CHIP = { Draft: 'blue', Submitted: 'amber', Accepted: 'green' };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const EXIT = 'exit';

function describeError(err) {
  if (err.status === 404 || err.status === 400) return { title: 'Student not found', text: 'This advising student does not exist.', retry: false };
  if (err.status === 409) return { title: 'No plan can be built', text: err.message, retry: false };
  return { title: 'Could not load the graduation plan', text: err.message, retry: true };
}

// Advisor "Graduation plan" (req 103): assign every remaining course of an advising student to the next Winter,
// Spring or Summer term. Offering seasons, prerequisite order and each term's credit-hour limit are checked while the
// Advisor places courses (utils/graduationPlan.js, the same rules as the server). An approved exit exam may replace
// the one failed course it covers. The plan is saved as a private draft; submitting it is req 107.
export default function GraduationPlanPage() {
  const { studentId } = useParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [placement, setPlacement] = useState({}); // courseId -> termId or 'exit'
  const [electives, setElectives] = useState([]); // elective course ids added to the plan
  const [pick, setPick] = useState('');
  const [submit, setSubmit] = useState({ status: 'idle', error: '' });
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const summaryRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: null });
    graduationPlansApi
      .builder(studentId, { signal: controller.signal })
      .then((data) => {
        setView({ status: 'ready', data, error: null });
        setPlacement(data.exitExamCourseId ? { [data.exitExamCourseId]: EXIT } : {});
        setElectives([]);
        setPick('');
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: describeError(err) });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const data = view.data;
  const ctx = useMemo(() => (data ? planContext(data) : null), [data]);
  const rows = useMemo(() => {
    if (!data) return [];
    const extra = data.electives.filter((c) => electives.includes(c.id)).map((c) => ({ ...c, elective: true }));
    return [...data.remainingCourses, ...extra];
  }, [data, electives]);
  const assignments = Object.entries(placement)
    .filter(([, termId]) => termId && termId !== EXIT)
    .map(([course, academicTerm]) => ({ course, academicTerm }));
  const result = ctx ? checkPlan(ctx, assignments) : null;
  const problems = result?.problems || [];
  const assignedCount = data ? data.remainingCourses.filter((c) => placement[c.id] && placement[c.id] !== EXIT).length : 0;
  const exitCourse = data?.exitExamCourseId ? data.courseIndex[data.exitExamCourseId] : null;
  const usingExit = Boolean(data?.exitExamCourseId) && placement[data.exitExamCourseId] === EXIT;
  const needed = data ? data.remainingCourses.length - (usingExit ? 1 : 0) : 0;
  const student = data?.student;

  const setTerm = (courseId, termId) => {
    setSubmit({ status: 'idle', error: '' });
    setPlacement((current) => ({ ...current, [courseId]: termId }));
  };
  const addElective = () => {
    if (!pick) return;
    setElectives((current) => [...current, pick]);
    setPick('');
  };
  const removeElective = (id) => {
    setElectives((current) => current.filter((e) => e !== id));
    setPlacement((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };
  const fillIn = () => {
    setSubmit({ status: 'idle', error: '' });
    setPlacement((current) =>
      autoPlace(
        ctx,
        current,
        rows.map((c) => c.id)
      )
    );
  };
  const clearAll = () => {
    setSubmit({ status: 'idle', error: '' });
    setPlacement(data.exitExamCourseId ? { [data.exitExamCourseId]: EXIT } : {});
  };

  const save = async () => {
    if (problems.length > 0 || submit.status === 'saving') return;
    setSubmit({ status: 'saving', error: '' });
    try {
      await graduationPlansApi.create({ student: student.id, assignments });
      setToast(`The graduation plan for ${student.fullName} was saved as your private draft.`);
      setSubmit({ status: 'idle', error: '' });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setSubmit({ status: 'idle', error: err.message });
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  const termOptions = (course) =>
    data.terms.map((t) => (
      <option key={t.id} value={t.id} disabled={!course.offeringSeason.includes(t.season)}>
        {t.label}
        {course.offeringSeason.includes(t.season) ? '' : ' (not offered)'}
      </option>
    ));

  const columns = [
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(0, 1.4fr)',
      render: (c) => (
        <>
          <b style={{ fontWeight: 400 }}>{c.courseCode}</b>
          <span className="sub">{c.courseName}</span>
        </>
      )
    },
    { key: 'hours', header: 'Hrs', width: '56px', render: (c) => c.creditHours },
    {
      key: 'status',
      header: 'Status',
      width: '130px',
      render: (c) =>
        c.elective ? <span className="chip violet">Elective</span> : <span className={`chip ${STATUS_CHIP[c.status] || ''}`.trim()}>{c.status}</span>
    },
    {
      key: 'offered',
      header: 'Offered',
      width: '150px',
      render: (c) => (
        <span className="row wrap gp-tags">
          {c.offeringSeason.map((s) => (
            <span key={s} className="tag">
              {s}
            </span>
          ))}
        </span>
      )
    },
    {
      key: 'needs',
      header: 'Needs first',
      width: 'minmax(0, 1fr)',
      render: (c) => {
        const open = c.prerequisites.filter((p) => !['Passed', 'In progress'].includes(data.courseIndex[p]?.status));
        if (c.prerequisites.length === 0) return <span className="mut">Nothing</span>;
        if (open.length === 0) return <span className="mut">Met</span>;
        return open.map((p) => data.courseIndex[p]?.courseCode || 'Unknown').join(', ');
      }
    },
    {
      key: 'term',
      header: 'Term',
      width: '200px',
      render: (c) => (
        <span className="row gp-term">
          <select
            className="gp-select"
            aria-label={`Term for ${c.courseCode}`}
            value={placement[c.id] || ''}
            onChange={(event) => setTerm(c.id, event.target.value)}
          >
            <option value="">Not assigned</option>
            {termOptions(c)}
            {c.id === data.exitExamCourseId && <option value={EXIT}>Exit exam</option>}
          </select>
          {c.elective && (
            <button type="button" className="btn sm" onClick={() => removeElective(c.id)} aria-label={`Remove ${c.courseCode} from the plan`}>
              <i className="ic ic-x" aria-hidden="true" />
            </button>
          )}
        </span>
      )
    }
  ];

  return (
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS', 'GRADUATION_PLAN']}
      tip="Every remaining course goes into the next Winter, Spring or Summer term, after its prerequisites and within the term's credit-hour limit."
      keybar={[
        { label: 'STUDENT', value: student ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–' },
        { label: 'ASSIGNED', value: data ? `${assignedCount} / ${data.remainingCourses.length}` : '–' },
        { label: 'PROBLEMS', value: data && data.canCreate ? `${problems.length}` : '–' }
      ]}
    >
      <PageHead
        title="Graduation plan"
        subtitle={
          student
            ? `${student.fullName} · ${student.studentId || ''} · semester ${student.currentSemester ?? '—'}`
            : 'Plan the remaining courses term by term.'
        }
      />
      <StudentRecordTabs studentId={studentId} current="plan" isAdvising />

      {view.status === 'loading' && (
        <Window title="Graduation plan" icon="grad">
          <p className="px gp-loading" role="status">
            Loading the remaining courses
            <span className="cur" />
          </p>
        </Window>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">{view.error.title}</b>
            <span>{view.error.text}</span>
            {view.error.retry && (
              <div>
                <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {view.status === 'ready' && (
        <>
          {data.plans.length > 0 && (
            <Window title="Plans for this student" icon="file" bodyClassName="win-b col gp-plans">
              {data.plans.map((plan) => (
                <section key={plan.id} className="col gp-plan" aria-label={`${plan.status} plan`}>
                  <div className="row wrap gp-plan-head">
                    <span className={`chip ${PLAN_CHIP[plan.status] || ''}`.trim()}>{plan.status}</span>
                    <span>
                      by {plan.createdBy?.fullName || 'an advisor'} · {formatDate(plan.createdAt)}
                    </span>
                    <span className="sp" />
                    <span className="mut">
                      {plural(plan.courseCount, 'course', 'courses')} · {plan.totalHours} credit hours
                    </span>
                  </div>
                  <div className="g3">
                    {plan.byTerm.map((group) => (
                      <div key={group.term?.id || 'none'} className="gp-plan-term">
                        <b className="px">{group.term?.label || 'No term'}</b>
                        <span className="mut">{group.hours} h</span>
                        <ul>
                          {group.courses.map((c) => (
                            <li key={c.id}>
                              {c.courseCode} <span className="mut">· {c.courseName}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  {plan.exitExamCourse && <span className="help">Exit exam replaces {plan.exitExamCourse.courseCode}.</span>}
                </section>
              ))}
            </Window>
          )}

          {!data.canCreate && (
            <div className="alert info" role="note">
              <i className="ic ic-grad lg" aria-hidden="true" />
              <span>{data.blockedReason}</span>
            </div>
          )}

          {data.canCreate && (
            <>
              <div className="g4">
                <div className="kpi">
                  <span>Remaining courses</span>
                  <b>{data.remainingCourses.length}</b>
                  <small>{data.remainingCourses.reduce((sum, c) => sum + c.creditHours, 0)} credit hours</small>
                </div>
                <div className="kpi">
                  <span>Assigned</span>
                  <b>
                    {assignedCount} / {needed}
                  </b>
                  <small>{usingExit ? 'plus 1 exit exam' : 'courses placed in a term'}</small>
                </div>
                <div className="kpi">
                  <span>Exit exam</span>
                  <b className="gp-kpi-text">{exitCourse ? exitCourse.courseCode : 'None'}</b>
                  <small>{exitCourse ? (usingExit ? 'Replaces the course' : 'Approved, not used') : 'No approved request'}</small>
                </div>
                <div className="kpi">
                  <span>Problems</span>
                  <b>{problems.length}</b>
                  <small>{problems.length === 0 ? 'Ready to save' : 'Fix them to save'}</small>
                </div>
              </div>

              <div className="g3 gp-terms">
                {result.byTerm.map((group) => {
                  const over = group.term.limitHours != null && group.hours > group.term.limitHours;
                  const pct = group.term.limitHours ? Math.min(100, Math.round((group.hours / group.term.limitHours) * 100)) : 0;
                  return (
                    <Window key={group.term.id} title={group.term.label} icon="cal" bodyClassName="win-b col gp-term-body">
                      <span className="help">
                        Semester {group.term.semester ?? '—'} · limit {group.term.limitHours ?? '—'} credit hours
                      </span>
                      <div
                        className={`gp-bar ${over ? 'over' : ''}`.trim()}
                        role="meter"
                        aria-label={`${group.term.label} credit hours`}
                        aria-valuemin={0}
                        aria-valuemax={group.term.limitHours || 0}
                        aria-valuenow={group.hours}
                      >
                        <span style={{ width: `${pct}%` }} />
                      </div>
                      <b className={`gp-hours ${over ? 'over' : ''}`.trim()}>
                        {group.hours} / {group.term.limitHours ?? '—'} h
                      </b>
                      {group.courseIds.length === 0 ? (
                        <span className="mut">No course yet.</span>
                      ) : (
                        <ul className="gp-term-list">
                          {group.courseIds.map((id) => (
                            <li key={id}>
                              <span>{ctx.courses[id].courseCode}</span>
                              <span className="mut">{ctx.courses[id].creditHours} h</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Window>
                  );
                })}
              </div>

              <Window
                title="Place the remaining courses"
                icon="list"
                bodyClassName="win-b col gp-place"
                footer={
                  <>
                    <button type="button" className="btn" onClick={clearAll}>
                      Clear all
                    </button>
                    <span className="sp" />
                    <button type="button" className="btn pri gp-save" onClick={save} disabled={problems.length > 0 || submit.status === 'saving'}>
                      <i className="ic ic-check" aria-hidden="true" />
                      {submit.status === 'saving'
                        ? 'Saving…'
                        : problems.length > 0
                          ? `Fix ${plural(problems.length, 'problem', 'problems')} to save`
                          : 'Save the plan as a draft'}
                    </button>
                  </>
                }
              >
                <ErrorSummary ref={summaryRef} title="The plan was not saved" messages={[submit.error]} />
                {exitCourse && (
                  <div className="alert info" role="note">
                    <i className="ic ic-book lg" aria-hidden="true" />
                    <span>
                      The coordinator approved an exit exam for {exitCourse.courseCode}, so it can stay out of the terms. Pick a term for it instead
                      if the student will retake it.
                    </span>
                  </div>
                )}
                <div className="row wrap gp-tools">
                  <button type="button" className="btn sm" onClick={fillIn}>
                    <i className="ic ic-grid" aria-hidden="true" />
                    Fill in the empty terms
                  </button>
                  <span className="help">
                    Puts each unassigned course in the first term that offers it, after its prerequisites and within the limit.
                  </span>
                </div>
                <DataTable
                  label="Remaining courses and their terms"
                  className="gp-table"
                  columns={columns}
                  rows={rows}
                  getRowKey={(c) => c.id}
                  emptyTitle="Nothing remaining"
                  emptyMessage="Every course of the student's major is passed or in progress."
                />
                <div className="row wrap gp-electives">
                  <label htmlFor="gp-elective" className="lbl">
                    Add an elective
                  </label>
                  <select id="gp-elective" value={pick} onChange={(event) => setPick(event.target.value)}>
                    <option value="">Choose an elective</option>
                    {data.electives
                      .filter((c) => !electives.includes(c.id))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.courseCode} · {c.courseName}
                        </option>
                      ))}
                  </select>
                  <button type="button" className="btn sm" onClick={addElective} disabled={!pick}>
                    <i className="ic ic-plus" aria-hidden="true" />
                    Add
                  </button>
                </div>
                {problems.length > 0 ? (
                  <div className="alert warn" role="status" aria-live="polite">
                    <i className="ic ic-warn lg" aria-hidden="true" />
                    <div className="col" style={{ gap: 6 }}>
                      <b className="px">Before this plan can be saved</b>
                      <ul className="gp-problems">
                        {problems.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className="alert ok" role="status">
                    <i className="ic ic-check lg" aria-hidden="true" />
                    <span>Every remaining course has a valid term. Save the plan as your private draft.</span>
                  </div>
                )}
              </Window>
            </>
          )}
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
