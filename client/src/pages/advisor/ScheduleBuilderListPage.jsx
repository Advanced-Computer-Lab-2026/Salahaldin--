import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { fetchAdvisingStudents } from '../../services/advisingStudentsApi.js';
import { BLOCKER_TONES, splitBlockingStep } from '../../config/advisingWorkflow.js';
import { EDITABLE } from '../../utils/draftSchedule.js';
import { termName } from '../../utils/academicTerms.js';
import { statusChipClass } from '../../utils/statusChips.js';
import './ScheduleBuilderListPage.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

const COLUMNS = [
  {
    key: 'student',
    header: 'Student',
    width: 'minmax(0, 1.2fr)',
    render: (student) => (
      <>
        <b style={{ fontWeight: 400 }}>{student.fullName}</b>
        <span className="sub">{student.advisingReason || 'No advising reason'}</span>
      </>
    )
  },
  { key: 'studentId', header: 'Student ID', width: '150px' },
  {
    key: 'status',
    header: 'Schedule status',
    width: '260px',
    render: (student) => <span className={statusChipClass(student.workflowStatus)}>{student.workflowStatus || '—'}</span>
  },
  {
    key: 'step',
    header: 'Blocking step',
    width: 'minmax(0, 1fr)',
    render: (student) => {
      const step = splitBlockingStep(student.blockingStep);
      return (
        <span className="row wrap" style={{ gap: 8 }}>
          {step.who && <span className={`chip plain ${BLOCKER_TONES[step.who]}`}>{step.who}</span>}
          <span className={step.who ? '' : 'mut'}>{step.action}</span>
        </span>
      );
    }
  },
  {
    key: 'open',
    header: '',
    width: '150px',
    render: (student) => (
      <span className="row sbl-open">
        {EDITABLE.includes(student.workflowStatus) ? 'Continue' : 'Open builder'}
      </span>
    )
  }
];

export default function ScheduleBuilderListPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const yourTurn = searchParams.get('view') === 'turn';
  const term = useCurrentTerm();
  const [list, setList] = useState({ status: 'loading', students: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setList({ status: 'loading', students: [], error: '' });
    fetchAdvisingStudents({ advisor: 'me' }, { signal: controller.signal })
      .then(({ students }) => setList({ status: 'ready', students, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setList({ status: 'error', students: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const drafts = list.students.filter((student) => EDITABLE.includes(student.workflowStatus)).length;
  const rows = yourTurn ? list.students.filter((student) => splitBlockingStep(student.blockingStep).who === 'Advisor') : list.students;

  return (
    <Shell
      path={['ADVISOR', 'SCHEDULE_BUILDER']}
      help="Open a student to build or continue their draft schedule."
    >
      <PageHead
        title="Schedule builder"
        subtitle={`${term ? `${termName(term)} · ` : ''}your assigned advising students and where each schedule stands.`}
      />

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load your students</b>
            <span>{list.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {list.status !== 'error' && (
        <Window
          title="MY_STUDENTS.DB"
          icon="cal"
          footer={
            <>
              <span aria-live="polite">{list.status === 'ready' ? plural(list.students.length, 'assigned student', 'assigned students') : 'Loading…'}</span>
              <span className="sp" />
              {list.status === 'ready' && <span className="mut">{plural(drafts, 'open draft', 'open drafts')}</span>}
            </>
          }
        >
          <DataTable
            label="My assigned advising students"
            className="sbl-table"
            columns={COLUMNS}
            rows={rows}
            loading={list.status === 'loading'}
            getRowKey={(student) => student.id}
            onRowClick={(student) => navigate(`/advisor/students/${student.id}/builder`)}
            getRowLabel={(student) => `Open the schedule builder for ${student.fullName}`}
            emptyTitle={yourTurn && list.students.length > 0 ? 'Nothing waiting on you' : 'No assigned students'}
            emptyMessage={
              yourTurn && list.students.length > 0
                ? 'None of your students is waiting for you right now.'
                : 'No advising student is assigned to you yet. A coordinator assigns them on Assign advisor.'
            }
          />
        </Window>
      )}
    </Shell>
  );
}