import { useEffect, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Floppy from '../../components/ui/Floppy.jsx';
import PlanTerms from '../../components/requests/PlanTerms.jsx';
import { courseCell, dateCell, statusCell } from '../../components/requests/requestCells.jsx';
import { exitExamsApi } from '../../services/exitExamsApi.js';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import '../../components/requests/ReviewList.css';

const EXIT_COLUMNS = [
  { key: 'course', header: 'Course', width: 'minmax(0, 1fr)', render: (r) => courseCell(r.course) },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 0.9fr)', render: (r) => r.advisor?.fullName || '—' },
  { key: 'submitted', header: 'Submitted', width: '170px', render: (r) => dateCell(r.submittedAt) },
  { key: 'status', header: 'Status', width: '120px', render: (r) => statusCell(r.status) },
  {
    key: 'response',
    header: 'Coordinator response',
    width: 'minmax(0, 1.4fr)',
    render: (r) =>
      r.respondedAt ? (
        <>
          <span className="u-ws-pre-wrap u-ow-anywhere">{r.responseNote || 'No note'}</span>
          <span className="sub">
            {r.respondedBy?.fullName || 'Coordinator'} · {formatDate(r.respondedAt)}
          </span>
        </>
      ) : (
        <span className="mut">Waiting for the Coordinator</span>
      )
  }
];

function useLoad(loader) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [key, setKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading', data: null, error: '' });
    loader({ signal: controller.signal })
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setState({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [loader, key]);
  return [state, () => setKey((k) => k + 1)];
}

const loadPlan = (options) => graduationPlansApi.mine(options);
const loadExits = (options) => exitExamsApi.mine(options);

function Failed({ title, error, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-8">
        <b className="px">{title}</b>
        <span>{error}</span>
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

export default function GraduationPage() {
  const [plan, reloadPlan] = useLoad(loadPlan);
  const [exits, reloadExits] = useLoad(loadExits);
  const accepted = plan.status === 'ready' ? plan.data : null;
  const requests = exits.status === 'ready' ? exits.data.requests : [];
  const latest = requests[0];

  return (
    <Shell
      path={['ADVISING_STUDENT', 'ACADEMIC_HISTORY', 'GRADUATION_PLAN']}
      backTo="/advising/history"
      help="Your plan appears here once the Coordinator accepts it. Ask your advisor about any change."
    >
      <PageHead title="Graduation plan" subtitle="Your accepted plan to finish the remaining graduation requirements, and your exit-exam requests." />

      {plan.status === 'loading' && (
        <Window title="My graduation plan" icon="grad">
          <p className="px u-m-0 u-fs-13" role="status">
            Loading your plan
            <span className="cur u-ml-8" />
          </p>
        </Window>
      )}
      {plan.status === 'error' && <Failed title="Could not load your graduation plan" error={plan.error} onRetry={reloadPlan} />}
      {plan.status === 'ready' && !accepted && (
        <Window title="My graduation plan" icon="grad">
          <div className="col u-minh-220 u-jc-center u-ai-center u-ta-center u-gap-14">
            <Floppy size={96} />
            <b className="px u-fs-13">
              No accepted plan yet
            </b>
            <span className="u-maxw-520">
              Your advisor prepares your graduation plan and the Coordinator reviews it. It shows here as soon as the Coordinator accepts it.
            </span>
          </div>
        </Window>
      )}
      {accepted && (
        <>
          <div className="row wrap u-gap-14">
            <span className="stamp green">Accepted</span>
            <span className="mut">
              Accepted by {accepted.respondedBy?.fullName || 'the Coordinator'} on {formatDateTime(accepted.respondedAt)} · prepared by{' '}
              {accepted.advisor?.fullName || 'your advisor'}
            </span>
          </div>
          <div className="facts n3">
            <span>
              <span className="k">Courses left</span>
              <b className="v big">{accepted.courseCount}</b>
              <small className="sm">{accepted.totalHours} credit hours</small>
            </span>
            <span>
              <span className="k">Terms</span>
              <b className="v big">{accepted.byTerm.length}</b>
              <small className="sm">{accepted.terms.join(', ') || 'None'}</small>
            </span>
            <span>
              <span className="k">Exit exam</span>
              <b className="v big">{accepted.exitExamCourse ? accepted.exitExamCourse.courseCode : 'None'}</b>
              <small className="sm">{accepted.exitExamCourse ? 'Instead of repeating it' : 'Not part of the plan'}</small>
            </span>
          </div>
          <PlanTerms plan={accepted} />
          {accepted.responseNote && (
            <div className="alert ok" role="status">
              <i className="ic ic-check lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Coordinator note</b>
                <span className="u-ws-pre-wrap u-ow-anywhere">{accepted.responseNote}</span>
              </div>
            </div>
          )}
        </>
      )}

      {exits.status === 'error' && <Failed title="Could not load your exit-exam requests" error={exits.error} onRetry={reloadExits} />}
      {exits.status !== 'error' && (
        <Window
          title="My exit exam requests"
          icon="file"
          bodyClassName={null}
          footer={
            <span aria-live="polite">
              {exits.status === 'loading' ? 'Loading…' : `${requests.length} ${requests.length === 1 ? 'request' : 'requests'}`}
            </span>
          }
        >
          <DataTable
            label="My exit-exam requests"
            className="review-table"
            columns={EXIT_COLUMNS}
            rows={requests}
            getRowKey={(r) => r.id}
            loading={exits.status === 'loading'}
            emptyTitle="No exit-exam requests"
            emptyMessage="Your advisor has not requested an exit exam for you."
          />
        </Window>
      )}
    </Shell>
  );
}
