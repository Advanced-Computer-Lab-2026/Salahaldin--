import { useCallback, useEffect, useMemo, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import FilterBar, { ResultCaption } from '../../components/ui/FilterBar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import PeopleTabs from '../../components/PeopleTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { accountsApi } from '../../services/accountsApi.js';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { useAdvisorLoads, studentsText } from '../../utils/useAdvisorLoads.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import './StaffAccountsPage.css';

const ROLES = [
  { value: 'Advisor', label: 'Advisor' },
  { value: 'Coordinator', label: 'Coordinator' },
  { value: 'Administrator', label: 'Administrator' }
];
const ROLE_ORDER = { Administrator: 0, Coordinator: 1, Advisor: 2 };
const EMPTY_FILTERS = { search: '', role: '', account: '' };
const roleLabel = (member) => ROLE_LABELS[getRoleKey(member)] || member.role;
const first = (name) => String(name || '').split(/\s+/)[0] || 'them';

export default function StaffAccountsPage() {
  const { user } = useAuth();
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    accountsApi
      .staff({ signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: Array.isArray(data?.staff) ? data.staff : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const staff = list.data;
  const myId = String(user?.id ?? '');
  const isMe = (member) => String(member.id) === myId;
  const [loads] = useAdvisorLoads(
    staff.filter((m) => m.role === 'Advisor' && m.inAdvisingSystem).map((m) => String(m.id)),
    reloadKey
  );

  const shown = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return staff
      .filter((m) => !filters.role || m.role === filters.role)
      .filter((m) => !filters.account || (filters.account === 'active') === m.isActive)
      .filter((m) => !query || `${m.fullName} ${m.gucEmail}`.toLowerCase().includes(query))
      .sort((a, b) => Number(isMe(b)) - Number(isMe(a)) || (ROLE_ORDER[a.role] ?? 3) - (ROLE_ORDER[b.role] ?? 3) || a.fullName.localeCompare(b.fullName));
  }, [staff, filters, myId]);
  // The shared list footer: Show 5/10/25/50 and the pages.
  const { pageRows, pager } = usePagedRows(shown, { id: 'staffAccounts', resetKey: JSON.stringify(filters) });

  const columns = [
    {
      key: 'name',
      header: 'Name · GUC email',
      width: 'minmax(0,1.6fr)',
      render: (m) => (
        <>
          <span className="nm">
            {m.fullName}
            {isMe(m) ? ' (you)' : ''}
          </span>
          <span className="sub">{m.gucEmail}</span>
        </>
      )
    },
    { key: 'role', header: 'Role', width: '150px', render: roleLabel },
    {
      key: 'system',
      header: 'Advising system',
      width: 'minmax(0,1fr)',
      render: (m) =>
        m.role !== 'Advisor' ? '—' : m.inAdvisingSystem ? ['In the system', studentsText(loads[String(m.id)])].filter(Boolean).join(' · ') : 'Not in the system'
    },
    { key: 'account', header: 'Account', width: '120px', render: (m) => (m.isActive ? 'Active' : 'Deactivated') },
    {
      key: 'act',
      header: '',
      width: '190px',
      render: (m) =>
        isMe(m) ? (
          <span className="mut">Can’t deactivate yourself</span>
        ) : (
          <button
            type="button"
            className={m.isActive ? 'btn sm out-dan' : 'btn sm'}
            aria-haspopup="dialog"
            onClick={() => {
              setError('');
              setConfirming(m);
            }}
          >
            {m.isActive ? 'Deactivate…' : 'Activate…'}
          </button>
        )
    }
  ];

  const setFilter = (name, value) => setFilters((prev) => ({ ...prev, [name]: value }));
  const hasFilters = Boolean(filters.search.trim() || filters.role || filters.account);
  const isLoading = list.status === 'loading';

  const close = () => {
    if (busy) return;
    setConfirming(null);
    setError('');
  };

  const confirm = async () => {
    const m = confirming;
    setBusy(true);
    setError('');
    try {
      await accountsApi.setActive(m.id, !m.isActive);
      setList((prev) => ({ ...prev, data: prev.data.map((x) => (String(x.id) === String(m.id) ? { ...x, isActive: !m.isActive } : x)) }));
      setConfirming(null);
      setToast(`${m.fullName}’s account was ${m.isActive ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      setError(cleanMessage(err.message));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell path={['ADMINISTRATOR', 'PEOPLE', 'STAFF']} help="Activate or deactivate a staff account. Nothing is ever deleted.">
      <PageHead title="People" tabs={<PeopleTabs />} />

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load the staff</b>
            <span>{list.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <section className="win" aria-label="Staff accounts">
        <FilterBar
          compact
          id="staff"
          search={{
            label: 'Search by name or GUC email',
            placeholder: 'Name or GUC email',
            value: filters.search,
            onChange: (value) => setFilter('search', value)
          }}
          filters={[
            { key: 'role', label: 'Role', inline: true, value: filters.role, options: ROLES, onChange: (value) => setFilter('role', value) },
            {
              key: 'account',
              label: 'Account',
              inline: true,
              value: filters.account,
              options: [
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Deactivated' }
              ],
              onChange: (value) => setFilter('account', value)
            }
          ]}
          onClearAll={() => setFilters(EMPTY_FILTERS)}
        />
        <ResultCaption loading={isLoading} shown={shown.length} total={staff.length} always noun="staff" />
        <DataTable
          label="Staff accounts"
          className="staff-table"
          columns={columns}
          rows={pageRows}
          getRowKey={(m) => String(m.id)}
          isRowOff={(m) => !m.isActive}
          loading={isLoading}
          emptyTitle={hasFilters ? 'No matches' : 'No staff'}
          emptyMessage={hasFilters ? 'Try clearing a filter.' : 'There are no staff accounts yet.'}
        />
        {pager.total > 0 && (
          <div className="lp-foot">
            <ListPager pager={pager} />
          </div>
        )}
      </section>

      {confirming && (
        <Modal
          title={confirming.isActive ? `Deactivate ${confirming.fullName}’s account?` : `Activate ${confirming.fullName}’s account?`}
          icon="lock"
          onClose={close}
          busy={busy}
        >
          <span>
            {confirming.isActive
              ? `${first(confirming.fullName)} can’t sign in or reset their password, and is signed out on their next action. Nothing is deleted: their history stays, and you can activate the account again.`
              : `${first(confirming.fullName)} can sign in again with their current password.`}
          </span>
          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{error} Nothing was changed.</span>
            </div>
          )}
          <div className="row staff-mgo">
            <button type="button" className="btn" onClick={close} disabled={busy} data-autofocus>
              Go back
            </button>
            <button type="button" className={confirming.isActive ? 'btn dan' : 'btn pri'} onClick={confirm} disabled={busy}>
              {busy ? 'Saving…' : confirming.isActive ? 'Deactivate' : 'Activate'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
