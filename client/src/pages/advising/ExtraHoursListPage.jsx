import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import WalletTabs from '../../components/wallet/WalletTabs.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { formatMoney, normalizeExtraHoursList } from '../../utils/extraHours.js';
import { requestNumber } from '../../utils/wallet.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate } from '../../utils/formatDate.js';
import './ExtraHoursPayment.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const notBuiltYet = (err) => err?.status === 501 || err?.status === 404 || err?.status === 400;
const waiting = (r) => !r.status || r.status === 'Awaiting Payment Choice' || r.status === 'Failed';
const time = (r) => Date.parse(r.respondedAt || r.submittedAt) || 0;

function action(r) {
  if (waiting(r)) return { label: r.status === 'Failed' ? 'Retry payment' : 'Choose how to settle', primary: true };
  if (r.status === 'Paid') return { label: 'Receipt', primary: false };
  if (r.status === 'Deferred to Next Installment') return { label: 'Confirmation', primary: false };
  return { label: 'Open', primary: false };
}

const COLUMNS = [
  {
    key: 'courses',
    header: 'Courses',
    width: 'minmax(0, 1fr)',
    render: (r) => (
      <>
        <b style={{ fontWeight: 400 }}>{r.courses.map((c) => c.code).join(', ') || 'No courses'}</b>
        <span className="sub">
          {r.courses.length === 1 ? r.courses[0].name : plural(r.courses.length, 'course', 'courses')} · request #{requestNumber(r.id)}
        </span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '60px', render: (r) => r.hours },
  { key: 'total', header: 'Total', width: '120px', render: (r) => formatMoney(r.total) },
  { key: 'approved', header: 'Approved', width: '150px', render: (r) => (r.respondedAt ? formatDate(r.respondedAt) : '—') },
  {
    key: 'status',
    header: 'Settlement',
    width: '240px',
    render: (r) => <span className={`${statusChipClass(r.status || 'Awaiting Payment Choice')} ehp-chip`}>{r.status || 'Awaiting Payment Choice'}</span>
  },
  {
    key: 'open',
    header: '',
    width: '220px',
    render: (r) => {
      const a = action(r);
      return (
        <span className="ehp-act">
          <Link className={`btn sm ${a.primary ? 'pri' : ''}`.trim()} to={`/advising/extra-hours/${r.id}`}>
            {a.label}
          </Link>
        </span>
      );
    }
  }
];

export default function ExtraHoursListPage() {
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [view, setView] = useState({ status: 'loading', rows: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: 'loading', error: '' }));
    extraHoursRequestsApi
      .mine({ signal: controller.signal })
      .then((data) => {
        const rows = normalizeExtraHoursList(data)
          .filter((r) => r.decision === 'Approved')
          .sort((a, b) => time(b) - time(a));
        setView({ status: 'ready', rows, error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setView({ status: notBuiltYet(err) ? 'unavailable' : 'error', rows: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const needing = useMemo(() => view.rows.filter(waiting), [view.rows]);
  const first = needing[0];
  const retry = () => setReloadKey((key) => key + 1);

  return (
    <Shell
      path={['ADVISING_STUDENT', 'WALLET', 'EXTRA_HOURS']}
      backTo={openedDirectly ? '/advising/overview' : undefined}
      tip="Approved extra hours wait here until you pay them or add them to your next installment."
      keybar={[
        { label: 'ROLE', value: 'Advising Student' },
        { label: 'APPROVED', value: view.status === 'ready' ? plural(view.rows.length, 'request', 'requests') : '–' },
        { label: 'NEEDS YOUR CHOICE', value: view.status === 'ready' ? String(needing.length) : '–' }
      ]}
    >
      <PageHead title="Extra hours" subtitle="Extra hours your advisor asked for and the Coordinator approved, and how you settled them." />
      <WalletTabs current="extraHours" waiting={needing.length} />

      {first && (
        <div className="alert warn" role="status">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 6 }}>
            <b className="px">{plural(needing.length, 'request needs', 'requests need')} your choice</b>
            <span>
              {first.courses.map((c) => c.code).join(', ')} · {formatMoney(first.total)}. The hours and courses are added to your schedule only after you pay or add
              the amount to your next installment.
            </span>
            <span>
              <Link className="btn sm pri" to={`/advising/extra-hours/${first.id}`}>
                {first.status === 'Failed' ? 'Retry payment' : 'Choose how to settle'}
              </Link>
            </span>
          </div>
        </div>
      )}

      <Window
        title="EXTRA_HOURS.DB"
        icon="list"
        bodyClassName={null}
        footer={
          <>
            <span aria-live="polite">
              {view.status === 'loading'
                ? 'Loading…'
                : view.status === 'ready'
                  ? `${plural(view.rows.length, 'approved request', 'approved requests')}${needing.length ? ` · ${needing.length} need${needing.length === 1 ? 's' : ''} your choice` : ''}`
                  : ''}
            </span>
            <span className="sp" />
            {view.status === 'ready' && view.rows.length > 0 && <span className="mut">Newest first</span>}
          </>
        }
      >
        {view.status === 'loading' && (
          <div className="win-b" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        )}
        {view.status === 'unavailable' && (
          <div className="win-b col ehp-state">
            <div className="alert info" role="status">
              <i className="ic ic-clock lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">This list is not available yet</b>
                <span>The server can't list your extra-hours requests yet. When the Coordinator approves one, its alert tells you to come here.</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn" onClick={retry}>
                <i className="ic ic-clock" aria-hidden="true" />
                Check again
              </button>
            </div>
          </div>
        )}
        {view.status === 'error' && (
          <div className="win-b col ehp-state">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not load your extra-hours requests</b>
                <span>{view.error}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn pri" onClick={retry}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        )}
        {view.status === 'ready' && (
          <DataTable
            label="Approved extra-hours requests"
            className="ehp-list"
            columns={COLUMNS}
            rows={view.rows}
            getRowKey={(r) => r.id}
            emptyTitle="No approved extra hours"
            emptyMessage="When your advisor asks for extra hours and the Coordinator approves them, they appear here for you to pay or add to your next installment."
          />
        )}
      </Window>
      <p className="help" style={{ margin: 0 }}>
        Requests still waiting for the Coordinator, and rejected ones, don't show here; your advisor follows those. Payments from your wallet also show on the Wallet tab.
      </p>
    </Shell>
  );
}
