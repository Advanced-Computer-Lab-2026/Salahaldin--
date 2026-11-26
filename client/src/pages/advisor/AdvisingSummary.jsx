import { useEffect, useState } from 'react';
import Fold from '../../components/paper/Fold.jsx';
import IndexCard from '../../components/paper/IndexCard.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import './AdvisingSummary.css';

const REASON_TEXT = {
  Probation: 'On probation (GPA 3.70 or above on the GUC scale).',
  'More Than Two Failed Courses': 'Failed more than two courses in one season.',
  'Unattended Courses': 'Has courses they did not attend.',
  'Undeclared Major': 'Has not declared CS or DMET as a major yet.',
  Transfer: 'Transferred from another major or university.'
};

const ALLOWANCE_ROWS = [
  { key: '1-4', label: 'Semesters 1–4', from: 1, to: 4, hours: 34 },
  { key: '5-6', label: 'Semesters 5–6', from: 5, to: 6, hours: 30 },
  { key: '7', label: 'Semester 7', from: 7, to: 7, hours: 28 },
  { key: '8+', label: 'Semester 8 and later', from: 8, to: Infinity, hours: 24 }
];

const COURSE_STATUS_CHIP = { Passed: 'green', Failed: 'red', Unattended: 'red', 'Not taken': 'amber' };
const courseChip = (status) => `chip ${COURSE_STATUS_CHIP[status] || ''}`.trim();

const UNFINISHED_COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0, 1fr)',
    render: (c) => (
      <>
        <span className="nm">{c.courseCode}</span>
        <span className="sub">{c.courseName}</span>
      </>
    )
  },
  { key: 'semester', header: 'Semester', width: '110px', render: (c) => c.semester ?? '—' },
  { key: 'status', header: 'Status', width: '150px', render: (c) => <span className={courseChip(c.status)}>{c.status}</span> }
];

function allowanceText(allowance) {
  if (allowance.allowedHours == null) return 'Semester not recorded';
  const how = allowance.onProbation ? `${allowance.standardHours} standard − ${allowance.reductionHours} for probation` : 'standard';
  return `${allowance.allowedHours} h · ${how}`;
}

export function termSummary(data) {
  if (!data) return '';
  const { advisingReason, allowance, bachelorProject: bp } = data;
  return [
    advisingReason || 'No advising reason',
    allowance.allowedHours != null ? `${allowance.allowedHours} h allowed` : null,
    bp ? `bachelor project ${bp.eligible ? 'eligible' : 'not eligible'}` : null
  ]
    .filter(Boolean)
    .join(' · ');
}

export default function AdvisingSummary({ studentId, firstName = 'the student', mine = false }) {
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: '' });
    studentsApi
      .advisingSummary(studentId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const summary = view.status === 'ready' ? termSummary(view.data) : view.status === 'loading' ? 'Loading…' : 'Not loaded';

  return (
    <Fold id="overview.term" level="h2" title="Advising this term" summary={summary}>
      {view.status === 'loading' && (
        <p className="px asum-wait" role="status">
          Calculating the allowance and bachelor-project eligibility
          <span className="cur" />
        </p>
      )}
      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col asum-gap">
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
      )}
      {view.status === 'ready' && <TermCard data={view.data} firstName={firstName} mine={mine} />}
    </Fold>
  );
}

function TermCard({ data, firstName, mine }) {
  const { student, advisingReason, allowance, workflow, bachelorProject: bp } = data;
  const currentRow = ALLOWANCE_ROWS.find((row) => allowance.semester >= row.from && allowance.semester <= row.to);
  const gpa = Number.isFinite(student?.gpa) ? ` · GPA ${student.gpa.toFixed(2)}` : '';
  const waiting = mine && /Draft|Not Started|Reopened/.test(workflow.status || '');

  return (
    <div className="col asum-body">
      <IndexCard
        title={`${workflow.academicTerm || 'This term'} advising`}
        number={allowance.semester != null ? `Semester ${allowance.semester}` : undefined}
        rows={[
          ['Advising reason', advisingReason || 'Not recorded'],
          ['Allowance', <b key="a" className="asum-n">{allowanceText(allowance)}</b>],
          [
            'Schedule',
            <span key="s">
              <span className={statusChipClass(workflow.status)}>{workflow.status}</span>
              {waiting ? ' waiting on you' : ''}
            </span>
          ],
          ['Bachelor project', bp ? (bp.eligible ? 'Eligible' : 'Not eligible') : 'Cannot check']
        ]}
        wide={[
          ['Why this reason', REASON_TEXT[advisingReason] || 'No advising reason is recorded.'],
          bp ? [bp.eligible ? 'Why eligible' : 'Why not eligible', bp.summary] : ['Why not', `${firstName} has no CS or DMET major yet, so there is no curriculum to check against.`]
        ]}
        stamp={bp ? (bp.eligible ? 'Eligible' : undefined) : undefined}
      />

      <div className="g2 asum-more">
        <div className="col asum-gap">
          <span className="lbl">How the allowance is set</span>
          <dl className="dl">
            <dt>Standard</dt>
            <dd>{allowance.standardHours != null ? `${allowance.standardHours} h` : '—'}</dd>
            <dt>Probation</dt>
            <dd>
              <span className={`chip ${allowance.onProbation ? 'red' : 'green'}`}>
                {allowance.onProbation ? 'Yes' : 'No'}
                {gpa}
              </span>
            </dd>
            <dt>Increase</dt>
            <dd>
              {allowance.canIncrease
                ? `Extra hours can be requested, up to ${allowance.maxWithExtraHours ?? 34} hours in total.`
                : 'Not allowed while on probation.'}
            </dd>
          </dl>
          {allowance.rule && <p className="help">{allowance.rule}</p>}
          <ul className="asum-tbl" aria-label="Standard allowances">
            {ALLOWANCE_ROWS.map((row) => (
              <li key={row.key} className={row === currentRow ? 'on' : undefined} aria-current={row === currentRow ? 'true' : undefined}>
                <span>{row.label}</span>
                <b>{row.hours} h</b>
              </li>
            ))}
          </ul>
          <p className="help">Probation takes 25% off the standard allowance, rounded up, so 34 becomes 26 and 30 becomes 23.</p>
        </div>

        {bp && (
          <div className="col asum-gap">
            <span className="lbl">English courses</span>
            <ul className="row wrap asum-chips">
              {bp.englishCourses.map((c) => (
                <li key={c.courseCode}>
                  <span className={courseChip(c.status)} title={c.courseName}>
                    {c.courseCode} · {c.status}
                  </span>
                </li>
              ))}
            </ul>
            <span className="lbl">Not passed from semesters 1–6</span>
            <DataTable
              label="Courses of semesters 1 to 6 not passed yet"
              className="asum-courses"
              columns={UNFINISHED_COLUMNS}
              rows={bp.unfinishedCourses}
              getRowKey={(c) => c.courseCode}
              emptyTitle="Nothing left"
              emptyMessage="Every course of semesters 1–6 is passed."
            />
            <p className="help">
              Every course of semesters 1–6 and every English course, including RPW, must be passed. One or two failed courses from semesters 1–6 are
              allowed when every English course is passed.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
