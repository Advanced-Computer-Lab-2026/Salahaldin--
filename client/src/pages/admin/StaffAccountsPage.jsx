import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import PeopleTabs from '../../components/PeopleTabs.jsx';
import AccountStatusPanel from '../../components/AccountStatusPanel.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { accountsApi } from '../../services/accountsApi.js';
import { ROLE_CHIPS, ROLE_LABELS, getRoleKey } from '../../config/navigation.js';

const ROLES = [
  { value: 'Advisor', label: 'Advisors' },
  { value: 'Coordinator', label: 'Coordinators' },
  { value: 'Administrator', label: 'Administrators' }
];

const EMPTY_FILTERS = { search: '', role: '', account: '' };

const roleLabel = (member) => ROLE_LABELS[getRoleKey(member)] || member.role;

const SORTERS = {
  name: (a, b) => a.fullName.localeCompare(b.fullName),
  role: (a, b) => roleLabel(a).localeCompare(roleLabel(b)) || a.fullName.localeCompare(b.fullName),
  account: (a, b) => Number(b.isActive) - Number(a.isActive) || a.fullName.localeCompare(b.fullName)
};

export default function StaffAccountsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sort, setSort] = useState({ sortBy: 'name', sortDir: 'asc' });
  const [selectedId, setSelectedId] = useState(null);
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
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const staff = list.data;
  const myId = String(user?.id ?? '');
  const isMe = (member) => String(member.id) === myId;

  const shown = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return staff
      .filter((m) => !filters.role || m.role === filters.role)
      .filter((m) => !filters.account || (filters.account === 'active') === m.isActive)
      .filter((m) => !query || `${m.fullName} ${m.gucEmail}`.toLowerCase().includes(query))
      .sort((a, b) => factor * SORTERS[sort.sortBy](a, b));
  }, [staff, filters, sort]);

  const columns = [
    {
      key: 'name',
      header: 'Name',
      width: 'minmax(0,1.6fr)',
      sortKey: 'name',
      render: (m) => (
        <>
          <span className="row" style={{ gap: 8 }}>
            {m.fullName}
            {isMe(m) && <span className="chip ink">You</span>}
          </span>
          <span className="sub">{m.gucEmail}</span>
        </>
      )
    },
    {
      key: 'role',
      header: 'Role',
      width: '180px',
      sortKey: 'role',
      render: (m) => <span className={`chip ${ROLE_CHIPS[getRoleKey(m)] || ''}`.trim()}>{roleLabel(m)}</span>
    },
    {
      key: 'system',
      header: 'Advising system',
      width: '180px',
      render: (m) =>
        m.role === 'Advisor' ? (
          <span className={`chip plain ${m.inAdvisingSystem ? 'blue' : ''}`.trim()}>{m.inAdvisingSystem ? 'In the system' : 'Not added'}</span>
        ) : (
          <span className="mut">—</span>
        )
    },
    {
      key: 'account',
      header: 'Account',
      width: '160px',
      sortKey: 'account',
      render: (m) => <span className={`chip ${m.isActive ? 'green' : 'red'}`}>{m.isActive ? 'Active' : 'Deactivated'}</span>
    }
  ];

  const toggleSort = (key) =>
    setSort((prev) => ({ sortBy: key, sortDir: prev.sortBy === key && prev.sortDir === 'asc' ? 'desc' : 'asc' }));

  const selected = staff.find((m) => String(m.id) === String(selectedId));
  const setFilter = (name, value) => setFilters((prev) => ({ ...prev, [name]: value }));
  const hasFilters = Boolean(filters.search.trim() || filters.role || filters.account);
  const isLoading = list.status === 'loading';
  const deactivated = staff.filter((m) => !m.isActive).length;

  const updateAccount = (isActive) => {
    setList((prev) => ({ ...prev, data: prev.data.map((m) => (String(m.id) === String(selectedId) ? { ...m, isActive } : m)) }));
    setToast(`${selected.fullName}'s account was ${isActive ? 'activated' : 'deactivated'}.`);
  };

  return (
    <Shell
      path={['ADMINISTRATOR', 'PEOPLE', 'STAFF']}
      backTo={openedDirectly ? '/admin/people' : undefined}
      tip="Pick a staff member, then activate or deactivate their account. Nothing is ever deleted."
      keybar={[
        { label: 'RESULTS', value: list.status === 'ready' ? `${shown.length} of ${staff.length} staff` : '–' },
        { label: 'DEACTIVATED', value: list.status === 'ready' ? `${deactivated}` : '–' }
      ]}
    >
      <PageHead
        title="Staff"
        subtitle="Advisor, coordinator and administrator accounts. A deactivated account cannot sign in, but all of its history is kept."
      />
      <PeopleTabs />

      <Window title="Search and filters" icon="search">
        <form className="row wrap" style={{ alignItems: 'flex-end' }} onSubmit={(event) => event.preventDefault()} role="search" aria-label="Search and filter staff">
          <div style={{ flex: '1 1 280px' }}>
            <Field
              id="staff-search"
              label="Search"
              type="search"
              value={filters.search}
              onChange={(event) => setFilter('search', event.target.value)}
              placeholder="Name or GUC email"
              autoComplete="off"
            />
          </div>
          <Field id="staff-role" label="Role" as="select" value={filters.role} onChange={(event) => setFilter('role', event.target.value)}>
            <option value="">All staff</option>
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Field>
          <Field id="staff-account" label="Account" as="select" value={filters.account} onChange={(event) => setFilter('account', event.target.value)}>
            <option value="">Active and deactivated</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
          </Field>
          <button type="button" className="btn" onClick={() => setFilters(EMPTY_FILTERS)} disabled={!hasFilters}>
            <i className="ic ic-x" aria-hidden="true" />
            Clear filters
          </button>
        </form>
      </Window>

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the staff</b>
            <span>{list.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <Window
        title="STAFF.DB"
        icon="user"
        bodyClassName="win-b col"
        footer={
          <span className="mut" aria-live="polite">
            {isLoading ? 'Loading…' : `${shown.length} staff`}
            {hasFilters && !isLoading && ` (of ${staff.length})`}
          </span>
        }
      >
        <DataTable
          label="Staff accounts"
          className="staff-table"
          columns={columns}
          rows={shown}
          getRowKey={(m) => String(m.id)}
          onRowClick={(m) => setSelectedId(String(m.id))}
          getRowLabel={(m) => `Open ${m.fullName}'s account`}
          selectedKey={selectedId ? String(selectedId) : undefined}
          sort={sort}
          onSort={toggleSort}
          loading={isLoading}
          emptyTitle={hasFilters ? 'No matches' : 'No staff'}
          emptyMessage={hasFilters ? 'Try clearing a filter.' : 'There are no staff accounts yet.'}
        />
      </Window>

      {selected ? (
        <AccountStatusPanel key={selected.id} account={selected} onChange={updateAccount} showPerson isSelf={isMe(selected)} />
      ) : (
        list.status === 'ready' &&
        staff.length > 0 && (
          <Window title="Account" icon="lock">
            <p className="mut" style={{ margin: 0 }}>
              Select a staff member in the list to activate or deactivate their account.
            </p>
          </Window>
        )
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}