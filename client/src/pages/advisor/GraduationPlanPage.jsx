import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { academicHistoryApi } from '../../services/academicHistoryApi.js';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { normalizeHistory } from '../../utils/academicHistory.js';
import { termName } from '../../utils/academicTerms.js';
import { hoursByTerm, termsFor, upcomingTerms } from '../../utils/graduationPlan.js';
import './GraduationPlanPage.css';

// req 103 (Advisor): create a graduation plan for one advising student, assigning every remaining course to an
// upcoming Winter, Spring or Summer term. Remaining courses come from the academic history (req 54), the
// per-term credit-hour allowance from the advising summary (req 59), and the terms from the academic calendar.
// /advisor/students/:studentId/graduation-plan

const PREREQ_CHIP = { passed: 'green', taking: 'blue', missing: 'amber' };
const PREREQ_WORD = { passed: 'passed', taking: 'taking now', missing: 'still to take' };

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
        <b className="px">{title}</b>
        <span>{message}</span>
        <div>
          <button type="button" className="btn sm" onClick={onRetry}>
            <i className="ic ic-clock" aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}

export default function GraduationPlanPage() {
  const { studentId } = useParams();
  const [load, setLoad] = useState({ status: 'loading', history: null, summary: null, terms: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  // { [courseId]: termId } — the plan being built.
  const [assignments, setAssignments] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setLoad((prev) => ({ ...prev, status: 'loading', error: '' }));
    Promise.all([
      academicHistoryApi.get(studentId, { signal }),
      studentsApi.advisingSummary(studentId, { signal }),
      academicTermsApi.list({ signal })
    ])
      .then(([history, summary, terms]) =>
        setLoad({ status: 'ready', history: normalizeHistory(history), summary, terms: Array.isArray(terms) ? terms : [], error: '' })
      )
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setLoad({ status: 'error', history: null, summary: null, terms: [], error: err.message });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const remaining = load.history?.remaining || [];
  const terms = useMemo(() => upcomingTerms(load.terms), [load.terms]);
  const limit = load.summary?.allowance?.allowedHours ?? null;
  const student = load.summary?.student || load.history?.student || {};
  const totals = hoursByTerm(remaining, assignments);
  const assignedCount = remaining.filter((c) => assignments[c.id]).length;
  const remainingHours = remaining.reduce((sum, c) => sum + (c.hours || 0), 0);

  const assign = (courseId, termId) =>
    setAssignments((prev) => {
      const next = { ...prev };
      if (termId) next[courseId] = termId;
      else delete next[courseId];
      return next;
    });

  const columns = [
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(0,1.4fr)',
      render: (c) => (
        <>
          {c.code}
          <span className="sub">{c.name}</span>
          {c.lastAttempt && <span className="chip red plain gp-attempt">{c.lastAttempt}</span>}
        </>
      )
    },
    { key: 'hours', header: 'Hrs', width: '56px', render: (c) => c.hours ?? '—' },
    {
      key: 'seasons',
      header: 'Offered in',
      width: '150px',
      render: (c) => (c.seasons.length ? c.seasons.join(' · ') : <span className="mut">Any season</span>)
    },
    {
      key: 'prereq',
      header: 'Prerequisites',
      width: 'minmax(0,1fr)',
      render: (c) =>
        c.prerequisites.length ? (
          <span className="gp-prereqs">
            {c.prerequisites.map((p) => (
              <span key={p.id} className={`chip plain ${PREREQ_CHIP[p.status] || ''}`.trim()} title={PREREQ_WORD[p.status]}>
                {p.code} · {PREREQ_WORD[p.status]}
              </span>
            ))}
          </span>
        ) : (
          <span className="mut">None</span>
        )
    },
    {
      key: 'term',
      header: 'Term',
      width: '200px',
      render: (c) => {
        const options = termsFor(c, terms);
        return (
          <select
            id={`gp-course-${c.id}`}
            aria-label={`Term for ${c.code}`}
            value={assignments[c.id] || ''}
            onChange={(event) => assign(c.id, event.target.value)}
            disabled={options.length === 0}
          >
            <option value="">{options.length ? 'Choose a term' : 'No upcoming term offers it'}</option>
            {options.map((t) => (
              <option key={t._id} value={t._id}>
                {termName(t)}
              </option>
            ))}
          </select>
        );
      }
    }
  ];

  return (
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS', 'GRADUATION_PLAN']}
      backTo={`/advisor/students/${studentId}`}
      tip="Pick a term for every remaining course. Each term only lists the seasons the course is offered in."
      keybar={[
        { label: 'STUDENT', value: student.studentId || '–' },
        { label: 'ASSIGNED', value: load.status === 'ready' ? `${assignedCount} of ${remaining.length}` : '–' },
        { label: 'ALLOWANCE', value: Number.isFinite(limit) ? `${limit} hrs a term` : '–' }
      ]}
    >
      <PageHead
        title="New graduation plan"
        subtitle={
          student.fullName
            ? [student.fullName, student.studentId, student.major].filter(Boolean).join(' · ')
            : 'Assign every remaining course to an upcoming term.'
        }
        actions={
          <Link className="btn" to={`/advisor/students/${studentId}/history`}>
            <i className="ic ic-book" aria-hidden="true" />
            Academic history
          </Link>
        }
      />

      {load.status === 'error' && <ErrorAlert title="Could not load the plan data" message={load.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {load.status === 'loading' && (
        <Window title="Graduation plan" icon="grad">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {load.status === 'ready' && (
        <>
          <div className="g4">
            <div className="kpi">
              <span>Remaining courses</span>
              <b>{remaining.length}</b>
              <small>{remainingHours} credit hours</small>
            </div>
            <div className="kpi">
              <span>Assigned</span>
              <b>
                {assignedCount}/{remaining.length}
              </b>
              <small>{assignedCount === remaining.length ? 'Every course has a term' : 'Courses still to place'}</small>
            </div>
            <div className="kpi">
              <span>Allowance</span>
              <b>{Number.isFinite(limit) ? limit : '—'}</b>
              <small>{load.summary?.allowance?.rule || 'Credit hours per term'}</small>
            </div>
            <div className="kpi">
              <span>Upcoming terms</span>
              <b>{terms.length}</b>
              <small>{terms.length ? terms.map(termName).join(', ') : 'None created yet'}</small>
            </div>
          </div>

          {terms.length === 0 && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>There are no upcoming terms yet. The Administrator creates them under Academic terms (req 16).</div>
            </div>
          )}

          <Window title="Planned terms" icon="cal" bodyClassName="win-b">
            <div className="gp-terms">
              {terms.map((t) => {
                const hours = totals[t._id] || 0;
                const over = Number.isFinite(limit) && hours > limit;
                const courses = remaining.filter((c) => assignments[c.id] === t._id);
                return (
                  <section key={t._id} className="win in gp-term" aria-label={termName(t)}>
                    <div className="win-t">
                      <span className="t">{termName(t)}</span>
                    </div>
                    <div className="win-b col" style={{ gap: 10 }}>
                      <div className="row" style={{ gap: 8 }}>
                        <b className="px">
                          {hours}
                          {Number.isFinite(limit) ? ` / ${limit}` : ''} hrs
                        </b>
                        {over && <span className="chip red">Over the allowance</span>}
                      </div>
                      {Number.isFinite(limit) && (
                        <div className={`bar ${over ? 'd' : hours >= limit ? 'w' : ''}`.trim()} aria-hidden="true">
                          <i style={{ width: `${Math.min(100, (hours / limit) * 100)}%` }} />
                        </div>
                      )}
                      {courses.length ? (
                        <div className="row wrap" style={{ gap: 6 }}>
                          {courses.map((c) => (
                            <span key={c.id} className="tag">
                              {c.code}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="mut">No courses yet</span>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </Window>

          <Window
            title="Remaining courses"
            icon="book"
            bodyClassName="win-b col"
            footer={<span className="mut">{`${assignedCount} of ${remaining.length} courses assigned`}</span>}
          >
            <DataTable
              label="Remaining courses"
              className="gp-table"
              columns={columns}
              rows={remaining}
              getRowKey={(c) => c.id}
              emptyTitle="Nothing left"
              emptyMessage="This student has no remaining courses, so there is nothing to plan."
            />
          </Window>
        </>
      )}
    </Shell>
  );
}
