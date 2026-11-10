import { useEffect, useState } from 'react';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import './AdvisingSummary.css';

// What each advising reason means, in the Requirements sheet's words.
const REASON_TEXT = {
  Probation: 'On probation (GPA 3.70 or above on the GUC scale).',
  'More Than Two Failed Courses': 'Failed more than two courses in one season.',
  'Unattended Courses': 'Has courses they did not attend.',
  'Undeclared Major': 'Has not declared CS or DMET as a major yet.',
  Transfer: 'Transferred from another major or university.'
};

// The standard allowance table from the sheet. Semesters 1-2 have no figure in the sheet; the server uses 34, like 3-4.
const ALLOWANCE_ROWS = [
  { key: '1-4', label: 'Semesters 1–4', from: 1, to: 4, hours: 34 },
  { key: '5-6', label: 'Semesters 5–6', from: 5, to: 6, hours: 30 },
  { key: '7', label: 'Semester 7', from: 7, to: 7, hours: 28 },
  { key: '8+', label: 'Semester 8 and later', from: 8, to: Infinity, hours: 24 }
];

const COURSE_STATUS_CHIP = { Passed: 'green', Failed: 'red', Unattended: 'red', 'Not taken': 'amber' };
const courseChip = (status) => `chip ${COURSE_STATUS_CHIP[status] || ''}`.trim();
const hours = (n) => `${n} credit ${n === 1 ? 'hour' : 'hours'}`;

const UNFINISHED_COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0, 1fr)',
    render: (c) => (
      <>
        <b style={{ fontWeight: 400 }}>{c.courseCode}</b>
        <span className="sub">{c.courseName}</span>
      </>
    )
  },
  { key: 'semester', header: 'Semester', width: '110px', render: (c) => c.semester ?? '—' },
  { key: 'status', header: 'Status', width: '150px', render: (c) => <span className={courseChip(c.status)}>{c.status}</span> }
];

// req 59: an advising student's advising reason, system-calculated credit-hour allowance, schedule status and
// bachelor-project eligibility (GET /api/users/:id/advising-summary). Everything is calculated by the server
// from the student's record and transcript when the page opens; nobody types these values in.
export default function AdvisingSummary({ studentId }) {
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: '' });
    studentsApi
      .advisingSummary(studentId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  if (view.status === 'loading') {
    return (
      <Window title="Advising summary" icon="grad">
        <p className="px as-loading" role="status">
          Calculating the allowance and bachelor-project eligibility
          <span className="cur" />
        </p>
      </Window>
    );
  }

  if (view.status === 'error') {
    return (
      <div className="alert" role="alert">
        <i className="ic ic-warn lg" aria-hidden="true" />
        <div className="col" style={{ gap: 8 }}>
          <b className="px">Could not load the advising summary</b>
          <span>{view.error}</span>
          <div>
            <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { student, advisingReason, allowance, workflow, bachelorProject: bp } = view.data;
  const currentRow = ALLOWANCE_ROWS.find((row) => allowance.semester >= row.from && allowance.semester <= row.to);

  return (
    <section className="col as-wrap" aria-label="Advising summary">
      <div className="g4">
        <div className="kpi">
          <span>Advising reason</span>
          <b className="as-kpi-text">{advisingReason || 'Not recorded'}</b>
          <small>{REASON_TEXT[advisingReason] || 'No advising reason is recorded for this student.'}</small>
        </div>
        <div className="kpi">
          <span>Credit-hour allowance</span>
          <b>{allowance.allowedHours ?? '—'}</b>
          <small>
            {allowance.allowedHours == null
              ? 'Semester not recorded'
              : allowance.onProbation
                ? `${allowance.standardHours} standard − ${allowance.reductionHours} for probation`
                : `Standard for semester ${allowance.semester}`}
          </small>
        </div>
        <div className="kpi">
          <span>Schedule status</span>
          <div>
            <span className={statusChipClass(workflow.status)}>{workflow.status}</span>
          </div>
          <small>{workflow.academicTerm || 'No current term'}</small>
        </div>
        <div className="kpi">
          <span>Bachelor project</span>
          <div>
            {bp ? (
              <span className={`chip ${bp.eligible ? 'green' : 'red'}`}>{bp.eligible ? 'Eligible' : 'Not eligible'}</span>
            ) : (
              <span className="chip">Cannot check</span>
            )}
          </div>
          <small>{bp ? 'Calculated from the transcript' : 'No CS or DMET major yet'}</small>
        </div>
      </div>

      <div className="g2">
        <Window title="Credit-hour allowance" icon="clock" bodyClassName="win-b col as-body">
          <dl className="dl">
            <dt>Semester</dt>
            <dd>{allowance.semester ?? '—'}</dd>
            <dt>Standard</dt>
            <dd>{allowance.standardHours != null ? hours(allowance.standardHours) : '—'}</dd>
            <dt>Probation</dt>
            <dd>
              {allowance.onProbation ? (
                <span className="chip red">Yes{Number.isFinite(student.gpa) ? ` · GPA ${student.gpa.toFixed(2)}` : ''}</span>
              ) : (
                <span className="chip green">No{Number.isFinite(student.gpa) ? ` · GPA ${student.gpa.toFixed(2)}` : ''}</span>
              )}
            </dd>
            <dt>Allowed</dt>
            <dd>
              <b className="as-allowed">{allowance.allowedHours != null ? hours(allowance.allowedHours) : '—'}</b>
            </dd>
            <dt>Increase</dt>
            <dd>
              {allowance.canIncrease
                ? `Extra hours can be requested, up to ${allowance.maxWithExtraHours ?? 34} hours in total.`
                : 'Not allowed while on probation.'}
            </dd>
          </dl>
          <p className="help as-rule">{allowance.rule}</p>
          <ul className="as-table" aria-label="Standard allowances">
            {ALLOWANCE_ROWS.map((row) => (
              <li key={row.key} className={row === currentRow ? 'on' : undefined} aria-current={row === currentRow ? 'true' : undefined}>
                <span>{row.label}</span>
                <b>{row.hours} h</b>
              </li>
            ))}
          </ul>
          <p className="help">Probation takes 25% off the standard allowance, rounded up, so 34 becomes 26 and 30 becomes 23.</p>
        </Window>

        <Window title="Bachelor-project eligibility" icon="grad" bodyClassName="win-b col as-body">
          {bp ? (
            <>
              <div className={`alert ${bp.eligible ? 'ok' : 'warn'}`} role="note">
                <i className={`ic ${bp.eligible ? 'ic-check' : 'ic-warn'} lg`} aria-hidden="true" />
                <span>{bp.summary}</span>
              </div>
              <div className="col as-english">
                <span className="lbl">English courses</span>
                <ul className="row wrap as-chips">
                  {bp.englishCourses.map((c) => (
                    <li key={c.courseCode}>
                      <span className={courseChip(c.status)} title={c.courseName}>
                        {c.courseCode} · {c.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="col as-unfinished">
                <span className="lbl">
                  Not passed from semesters 1–6
                  <b>{bp.unfinishedCourses.length}</b>
                </span>
                <DataTable
                  label="Courses of semesters 1 to 6 not passed yet"
                  className="as-courses"
                  columns={UNFINISHED_COLUMNS}
                  rows={bp.unfinishedCourses}
                  getRowKey={(c) => c.courseCode}
                  emptyTitle="Nothing left"
                  emptyMessage="Every course of semesters 1–6 is passed."
                />
              </div>
              <p className="help">
                Every course of semesters 1–6 and every English course, including RPW, must be passed. One or two failed courses from semesters 1–6
                are allowed when every English course is passed.
              </p>
            </>
          ) : (
            <div className="empty">
              <b className="px">Cannot check yet</b>
              <br />
              The student has no CS or DMET major yet, so there is no curriculum to check against.
            </div>
          )}
        </Window>
      </div>
    </section>
  );
}
