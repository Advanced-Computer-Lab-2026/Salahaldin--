import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { fuzzyMatch } from '../../utils/s3search.js';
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

function nextText(r) {
  if (r.status === 'Failed') return 'Your turn: the payment didn’t go through. Try again or add it to your next installment.';
  if (waiting(r)) return 'Your turn: pay now or add it to your next installment.';
  if (r.status === 'Paid') return r.paidAt ? `Paid on ${formatDate(r.paidAt)}.` : 'Paid.';
  if (r.status === 'Deferred to Next Installment') return 'Added to your next installment.';
  if (r.status === 'Refunded') return 'Refunded to your wallet.';
  return '';
}

const COLUMNS = [
  {
    key: 'courses',
    header: 'Courses',
    width: 'minmax(0, 1.4fr)',
    render: (r) => (
      <>
        <span className="nm">{r.courses.map((c) => c.code).join(', ') || 'No courses'}</span>
        <span className="sub">
          {[r.advisor?.fullName ? `Asked for by ${r.advisor.fullName}` : null, `request #${requestNumber(r.id)}`].filter(Boolean).join(' · ')}
        </span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '70px', align: 'right', render: (r) => r.hours },
  { key: 'total', header: 'Total', width: '130px', align: 'right', render: (r) => formatMoney(r.total) },
  { key: 'approved', header: 'Approved', width: '110px', render: (r) => (r.respondedAt ? formatDate(r.respondedAt) : '—') },
  {
    key: 'status',
    header: 'Settlement · next step',
    width: 'minmax(0, 1.6fr)',
    render: (r) => (
      <span className="col ehp-stc">
        <span className={`${statusChipClass(r.status || 'Awaiting Payment Choice')} ehp-chip`}>{r.status || 'Awaiting Payment Choice'}</span>
        <span className="sub">{nextText(r)}</span>
      </span>
    )
  }
].map((c) => ({ ...c, sortKey: c.key }));

const PICK = {
  courses: (r) => r.courses.map((c) => c.code).join(', '),
  hours: (r) => Number(r.hours) || 0,
  total: (r) => Number(r.total) || 0,
  approved: (r) => Date.parse(r.respondedAt) || 0,
  status: (r) => (waiting(r) ? '0' : r.status || '')
};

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
  const retry = () => setReloadKey((key) => key + 1);
  const [q, setQ] = useState('');
  const [show, setShow] = useState('');
  const { sort, onSort, sortRows } = useSort('approved', 'desc', ['approved', 'hours', 'total']);
  const base = view.rows.filter((r) => !q.trim() || fuzzyMatch(q, `${r.courses.map((c) => c.code).join(' ')} ${r.advisor?.fullName || ''} ${requestNumber(r.id)}`));
  const shown = sortRows(
    base.filter((r) => !show || (show === 'waiting' ? waiting(r) : !waiting(r))),
    PICK
  );
  const { pageRows, pager } = usePagedRows(shown, { id: 'extraHoursList', resetKey: JSON.stringify([q, show, sort]) });

  return (
    <Shell
      path={['ADVISING_STUDENT', 'WALLET', 'EXTRA_HOURS']}
      backTo={openedDirectly ? '/advising/schedule' : undefined}
      help="Approved extra hours wait here until you pay them or add them to your next installment."
    >
      <PageHead
        title="Wallet & extra hours"
        subtitle="Extra hours your advisor asked for and the coordinator approved"
        subInline
        tabs={<WalletTabs current="extraHours" waiting={needing.length} />}
      />

      <section className="win s3" aria-label="Extra hours">
        {view.status === 'loading' && (
          <p className="px ehp-in" role="status">
            Loading
            <span className="cur u-ml-8" />
          </p>
        )}
        {view.status === 'unavailable' && (
          <div className="col ehp-state ehp-in">
            <span>The server can’t list your extra-hours requests yet. When the coordinator approves one, its alert tells you to come here.</span>
            <div>
              <button type="button" className="btn" onClick={retry}>
                Check again
              </button>
            </div>
          </div>
        )}
        {view.status === 'error' && (
          <div className="alert ehp-in" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col u-gap-6">
              <b className="px">Could not load your extra-hours requests</b>
              <span>{cleanMessage(view.error)}</span>
              <div>
                <button type="button" className="btn sm" onClick={retry}>
                  Try again
                </button>
              </div>
            </div>
          </div>
        )}
        {view.status === 'ready' && (
          <>
            {view.rows.length > 0 && (
              <DefsToolbar
                search={{ label: 'Search extra hours', placeholder: 'Course code, advisor or request #', value: q, onChange: setQ }}
                views={{
                  label: 'Show',
                  value: show,
                  options: [
                    { value: '', label: 'All', count: base.length },
                    { value: 'waiting', label: 'Your turn', count: base.filter(waiting).length },
                    { value: 'settled', label: 'Settled', count: base.filter((r) => !waiting(r)).length }
                  ],
                  onChange: setShow
                }}
                onClearAll={() => setQ('')}
              />
            )}
            <div className="rescap" aria-live="polite">
              <b>{`${shown.length} of ${plural(view.rows.length, 'approved request', 'approved requests')}`}</b>
            </div>
            <SortTable
              label="Approved extra-hours requests"
              className="ehp-list"
              columns={COLUMNS}
              sort={sort}
              onSort={onSort}
              rows={pageRows}
              getRowKey={(r) => r.id}
              getRowHref={(r) => `/advising/extra-hours/${r.id}`}
              emptyFloppy
              emptyTitle={view.rows.length ? 'No matches' : 'No approved extra hours'}
              emptyMessage={
                view.rows.length
                  ? 'No request matches these filters. Clear a filter to see more.'
                  : 'When your advisor asks for extra hours and the coordinator approves them, they appear here for you to pay or add to your next installment.'
              }
            />
            {pager.total > 0 && (
              <div className="lp-foot">
                <ListPager pager={pager} />
              </div>
            )}
            <p className="help ehp-note">Requests still waiting for the coordinator, and rejected ones, don’t show here; your advisor follows those.</p>
          </>
        )}
      </section>
    </Shell>
  );
}
