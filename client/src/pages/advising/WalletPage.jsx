import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import WalletTabs, { useWaitingExtraHours } from '../../components/wallet/WalletTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { walletApi } from '../../services/walletApi.js';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { termName } from '../../utils/academicTerms.js';
import { pickAdvisingTerm } from '../../utils/preferences.js';
import { formatDate, formatTime } from '../../utils/formatDate.js';
import {
  EMPTY,
  TABS,
  egp,
  inTab,
  isCredit,
  matches,
  normalizeWallet,
  plural,
  relatedText,
  signedAmount,
  sortEntries,
  total
} from '../../utils/wallet.js';
import './WalletPage.css';

const COLUMNS = [
  {
    key: 'date',
    header: 'Date',
    width: '160px',
    sortKey: 'date',
    render: (entry) => (
      <>
        {formatDate(entry.date)}
        <span className="sub">{formatTime(entry.date)}</span>
      </>
    )
  },
  {
    key: 'type',
    header: 'Type',
    width: '190px',
    render: (entry) => <span className={`chip ${isCredit(entry) ? 'green' : 'red'}`}>{isCredit(entry) ? 'Refund credit' : 'Payment debit'}</span>
  },
  {
    key: 'related',
    header: 'Related request or payment',
    width: 'minmax(240px, 1fr)',
    render: (entry) => (
      <>
        {relatedText(entry)}
        {entry.request && <span className="sub">Extra-hours request #{entry.request}</span>}
      </>
    )
  },
  {
    key: 'amount',
    header: 'Amount',
    width: '170px',
    sortKey: 'amount',
    render: (entry) => <span className="wallet-money">{signedAmount(entry)}</span>
  },
  {
    key: 'after',
    header: 'Balance after',
    width: '170px',
    render: (entry) => <span className="wallet-money">{entry.balanceAfter == null ? '—' : egp(entry.balanceAfter)}</span>
  }
];

function WalletCard({ holder, studentId, term, balance }) {
  return (
    <div className="wallet-card" role="group" aria-label={`Student wallet of ${holder}, balance ${balance}`}>
      <div className="wallet-card-top">
        <span className="wallet-card-brand">
          <i aria-hidden="true" />
          CAMPUS/OS
        </span>
        <span className="wallet-card-kind">STUDENT WALLET</span>
      </div>
      <div className="wallet-card-mid">
        <svg className="wallet-chip" viewBox="0 0 12 9" width="60" height="45" shapeRendering="crispEdges" aria-hidden="true">
          <path className="wallet-chip-body" d="M0 0h12v9H0z" />
          <path className="wallet-chip-lines" d="M0 3h4v1H0zM8 3h4v1H8zM0 6h4v1H0zM8 6h4v1H8zM4 0h1v9H4zM7 0h1v9H7z" />
          <path className="wallet-chip-shine" d="M1 1h2v1H1z" />
        </svg>
        <div>
          <span className="wallet-card-label">Balance</span>
          <b className="wallet-card-balance">{balance}</b>
        </div>
      </div>
      <div className="wallet-card-bottom">
        <div className="wallet-card-holder">
          <span className="wallet-card-label">Holder</span>
          <b>{holder}</b>
        </div>
        <div>
          <span className="wallet-card-label">Student ID</span>
          <b>{studentId}</b>
        </div>
        <div>
          <span className="wallet-card-label">Term</span>
          <b>{term}</b>
        </div>
      </div>
    </div>
  );
}

export default function WalletPage() {
  const { user } = useAuth();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');

  const [wallet, setWallet] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [term, setTerm] = useState(null);
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ sortBy: 'date', sortDir: 'desc' });
  const waiting = useWaitingExtraHours(0);

  useEffect(() => {
    const controller = new AbortController();
    setWallet({ status: 'loading', data: null, error: '' });
    walletApi
      .mine({ signal: controller.signal })
      .then((data) => setWallet({ status: 'ready', data: normalizeWallet(data), error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setWallet({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    academicTermsApi
      .list({ signal: controller.signal })
      .then((terms) => setTerm(pickAdvisingTerm(terms)))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const isReady = wallet.status === 'ready';
  const entries = useMemo(() => (isReady ? wallet.data.transactions : []), [isReady, wallet.data]);
  const counts = {
    all: entries.length,
    credits: entries.filter(isCredit).length,
    debits: entries.filter((entry) => !isCredit(entry)).length
  };
  const shown = useMemo(
    () => sortEntries(entries.filter((entry) => inTab(entry, tab) && matches(entry, query)), sort.sortBy, sort.sortDir),
    [entries, tab, query, sort]
  );
  const latest = entries[0];
  const balance = isReady ? egp(wallet.data.balance) : 'EGP –';
  const tabInfo = TABS.find((item) => item.key === tab);
  const searching = query.trim() !== '';

  const toggleSort = (key) =>
    setSort((prev) => ({ sortBy: key, sortDir: prev.sortBy === key && prev.sortDir === 'desc' ? 'asc' : 'desc' }));

  const sortText =
    sort.sortBy === 'date'
      ? `Sorted by date, ${sort.sortDir === 'desc' ? 'newest' : 'oldest'} first`
      : `Sorted by amount, ${sort.sortDir === 'desc' ? 'largest refund' : 'largest payment'} first`;

  return (
    <Shell
      path={['ADVISING_STUDENT', 'WALLET']}
      backTo={openedDirectly ? '/advising/overview' : undefined}
      tip="Refunds of extra-hours payments land here, and you can pay for approved extra hours with them. It is not a bank card."
      keybar={[
        { label: 'ROLE', value: 'Advising Student' },
        { label: 'BALANCE', value: isReady ? balance : '–' },
        {
          label: 'TRANSACTIONS',
          value: isReady ? `${plural(counts.credits, 'refund credit')} · ${plural(counts.debits, 'payment debit')}` : '–'
        }
      ]}
    >
      <PageHead title="My wallet" subtitle="Your balance and every refund and payment that changed it." />
      <WalletTabs current="wallet" waiting={waiting} />

      {wallet.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load your wallet</b>
            <span>{wallet.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="wallet-top">
        <WalletCard
          holder={user?.fullName || '–'}
          studentId={user?.studentId || '–'}
          term={term ? termName(term) : '–'}
          balance={balance}
        />
        <div className="wallet-stats">
          <div className="kpi">
            <div className="col wallet-stat-text">
              <span>Refunded to wallet</span>
              <small>{isReady ? plural(counts.credits, 'refund credit') : ''}</small>
            </div>
            <b>{isReady ? egp(total(entries, 'Credit')) : '–'}</b>
          </div>
          <div className="kpi">
            <div className="col wallet-stat-text">
              <span>Paid from wallet</span>
              <small>{isReady ? plural(counts.debits, 'payment debit') : ''}</small>
            </div>
            <b>{isReady ? egp(total(entries, 'Debit')) : '–'}</b>
          </div>
          <div className="kpi">
            <div className="col wallet-stat-text">
              <span>Last activity</span>
              <small>
                {isReady ? (latest ? `${isCredit(latest) ? 'Refund credit' : 'Payment debit'} · ${formatTime(latest.date)}` : 'Nothing yet') : ''}
              </small>
            </div>
            <b>{isReady && latest ? formatDate(latest.date) : '–'}</b>
          </div>
        </div>
      </div>

      <div className="tabs wallet-tabs" role="tablist" aria-label="Transaction types">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`wallet-tab-${item.key}`}
            aria-selected={tab === item.key}
            aria-controls="wallet-panel"
            className={`tab ${tab === item.key ? 'on' : ''}`.trim()}
            onClick={() => setTab(item.key)}
          >
            <i className={`ic ic-${item.icon}`} aria-hidden="true" />
            {item.label}
            <b>{isReady ? counts[item.key] : '–'}</b>
          </button>
        ))}
      </div>

      <Window
        title="WALLET_HISTORY.DB"
        icon="coin"
        className="wallet-history"
        footer={
          <>
            <span aria-live="polite">
              {wallet.status === 'loading'
                ? 'Loading…'
                : isReady
                  ? `Showing ${shown.length} of ${counts[tab]} ${tabInfo.noun}`
                  : 'Not loaded'}
            </span>
            <span className="sp" />
            {isReady && shown.length > 1 && <span className="mut">{sortText}</span>}
          </>
        }
      >
        <div className="col wallet-panel" role="tabpanel" id="wallet-panel" aria-labelledby={`wallet-tab-${tab}`}>
          <div role="search" aria-label="Search wallet transactions">
            <Field
              id="wallet-search"
              label="Search"
              type="search"
              placeholder="Payment reference (WAL-2026-000318) or request number"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          {wallet.status !== 'error' && (
            <DataTable
              label="Wallet transactions"
              className="wallet-table"
              columns={COLUMNS}
              rows={shown}
              getRowKey={(entry) => entry.key}
              sort={sort}
              onSort={toggleSort}
              loading={wallet.status === 'loading'}
              emptyTitle={searching ? 'No matches' : EMPTY[tab][0]}
              emptyMessage={searching ? 'Try another payment reference or request number.' : EMPTY[tab][1]}
            />
          )}
        </div>
      </Window>
    </Shell>
  );
}