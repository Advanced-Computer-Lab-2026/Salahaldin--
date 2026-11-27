import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { ResultCaption } from '../../components/ui/FilterBar.jsx';
import { Empty } from '../../components/paper/NextBox.jsx';
import PlansTabs, { usePlansCounts } from '../../components/requests/PlansTabs.jsx';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDate } from '../../utils/formatDate.js';
import { firstName } from '../../utils/statusSentence.js';
import '../../components/status/StatusCell.css';
import './AdvisorPlansPage.css';

const STATES = ['Submitted', 'Returned', 'Accepted'];

const stateOf = (plan) => (plan.status === 'Draft' ? 'Returned' : plan.status);
const compact = (text) =>
  String(text || '')
    .replace(/[\s-]+/g, '')
    .toLowerCase();
const when = (plan) => Date.parse(plan.submittedAt || plan.respondedAt || plan.updatedAt) || 0;

function nextStep(plan) {
  const state = stateOf(plan);
  if (state === 'Returned') return { mine: true, text: "fix it with the coordinator's note and submit again." };
  if (state === 'Submitted') return { mine: false, text: 'Waiting for a coordinator.' };
  return { mine: false, text: `${firstName(plan.student?.fullName) || 'The student'} can see it.` };
}

function planText(plan) {
  const terms = plan.terms?.length || 0;
  const head = terms ? `${terms} ${terms === 1 ? 'term' : 'terms'}` : 'No term yet';
  return plan.exitExamCourse ? `${head} + exit exam` : head;
}

export default function AdvisorPlansPage() {
  const [params, setParams] = useSearchParams();
  const search = params.get('search') || '';
  const rawState = params.get('status') || '';
  const state = STATES.includes(rawState) ? rawState : '';
  const [view, setView] = useState({ status: 'loading', rows: [], error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const counts = usePlansCounts(loadKey);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    graduationPlansApi
      .list({}, { signal: controller.signal })
      .then((data) => {
        const rows = (Array.isArray(data?.plans) ? data.plans : [])
          .filter((plan) => plan.status !== 'Draft' || plan.returnedByCoordinator)
          .sort((a, b) => when(b) - when(a));
        setView({ status: 'ready', rows, error: '' });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', rows: [], error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [loadKey]);

  const set = (changes) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
        return next;
      },
      { replace: true }
    );

  const [sort, setSort] = useState({ sortBy: 'submitted', sortDir: 'desc' });
  const changeSort = (key) =>
    setSort((cur) => (cur.sortBy === key ? { sortBy: key, sortDir: cur.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: key, sortDir: key === 'submitted' ? 'desc' : 'asc' }));
  const searched = useMemo(() => {
    const wanted = compact(search);
    return view.rows.filter((plan) => !wanted || [plan.student?.fullName, plan.student?.studentId].some((value) => compact(value).includes(wanted)));
  }, [view.rows, search]);
  // A status view, sort by any column, then pages (the admin lists' parts).
  const shown = useMemo(() => {
    const pick = {
      student: (p) => (p.student?.fullName || '').toLowerCase(),
      plan: (p) => p.totalHours ?? 0,
      submitted: (p) => when(p),
      status: (p) => STATES.indexOf(stateOf(p))
    }[sort.sortBy];
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return searched
      .filter((plan) => !state || stateOf(plan) === state)
      .sort((a, b) => (pick(a) > pick(b) ? factor : pick(a) < pick(b) ? -factor : 0));
  }, [searched, state, sort]);
  const { pageRows, pager } = usePagedRows(shown, { id: 'advisorPlans', resetKey: JSON.stringify([search, state, sort]) });

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const clearAll = () => set({ search: '', status: '' });

  const columns = [
    {
      key: 'student',
      header: 'Student',
      width: 'minmax(0, 1fr)',
      sortKey: 'student',
      render: (p) => (
        <span className="agp-who">
          <span className="nm">{p.student?.fullName || 'Student not found'}</span>
          <span className="sub">{p.student?.studentId || 'No student ID'}</span>
        </span>
      )
    },
    {
      key: 'plan',
      header: 'Plan',
      width: 'minmax(0, 1fr)',
      sortKey: 'plan',
      render: (p) => (
        <span className="agp-who">
          <span>{planText(p)}</span>
          <span className="sub">{`${p.totalHours ?? 0} hours`}</span>
        </span>
      )
    },
    {
      key: 'submitted',
      header: 'Submitted',
      width: '120px',
      sortKey: 'submitted',
      render: (p) => <span className="agp-day">{p.submittedAt ? formatDate(p.submittedAt) : '—'}</span>
    },
    {
      key: 'status',
      header: 'Status · next step',
      width: 'minmax(0, 1.5fr)',
      sortKey: 'status',
      render: (p) => {
        const next = nextStep(p);
        return (
          <span className="stc">
            <span className={statusChipClass(stateOf(p))}>{stateOf(p)}</span>
            <span className="stc-nx">
              {next.mine && <b>Your turn:</b>} {next.text}
            </span>
          </span>
        );
      }
    }
  ];

  return (
    <Shell
      path={['ADVISOR', 'PLANS_AND_REQUESTS', 'GRADUATION_PLANS']}
      showBack={false}
      help="Plans you submitted to a coordinator. A plan sent back to you shows as Returned until you submit it again."
    >
      <PageHead
        title="Plans & requests"
        subtitle="Graduation plans you submitted, and the ones sent back to you"
        tabs={<PlansTabs current="plans" counts={counts} />}
      />

      <section className="win s3" aria-label="Your graduation plans">
        {view.status === 'loading' && (
          <div className="win-b agp-wait" role="status">
            <p className="px">
              Loading
              <span className="cur" />
            </p>
          </div>
        )}
        {view.status === 'error' && (
          <div className="win-b col agp-fail">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col">
                <b className="px">Could not load your graduation plans</b>
                <span>{view.error}</span>
              </div>
            </div>
            <div>
              <button type="button" className="btn" onClick={() => setLoadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        )}
        {ready && view.rows.length === 0 && (
          <div className="win-b">
            <Empty>You haven't submitted a graduation plan yet. Make one from a student's Graduation tab.</Empty>
          </div>
        )}
        {ready && view.rows.length > 0 && (
          <>
            <DefsToolbar
              search={{
                label: 'Search by student ID or name',
                placeholder: 'Student ID (50-11111) or name',
                value: search,
                onChange: (value) => set({ search: value })
              }}
              views={{
                label: 'Show',
                value: state,
                options: [{ value: '', label: 'All', count: searched.length }, ...STATES.map((x) => ({ value: x, label: x, count: searched.filter((p) => stateOf(p) === x).length }))],
                onChange: (value) => set({ status: value })
              }}
              onClearAll={clearAll}
            />
            <ResultCaption
              shown={shown.length}
              total={view.rows.length}
              noun={view.rows.length === 1 ? 'plan' : 'plans'}
              loading={view.status === 'refreshing'}
              extra="Private drafts you haven't submitted are on each student's Graduation tab"
            />
            <SortTable
              label="Your graduation plans"
              className="agp-table"
              columns={columns}
              rows={pageRows}
              sort={sort}
              onSort={changeSort}
              getRowHref={(p) => `/advisor/students/${p.student?.id}/graduation`}
              getRowLabel={(p) => `Open ${p.student?.fullName || 'the student'}'s graduation plan`}
              emptyTitle="No plan matches"
              emptyMessage="Clear a filter to see more plans."
            />
            {pager.total > 0 && (
              <div className="lp-foot">
                <ListPager pager={pager} />
              </div>
            )}
          </>
        )}
      </section>
    </Shell>
  );
}
