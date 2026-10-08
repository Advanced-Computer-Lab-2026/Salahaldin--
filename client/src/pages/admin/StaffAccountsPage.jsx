import { useCallback, useEffect, useMemo, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import PeopleTabs from '../../components/PeopleTabs.jsx';
import AccountStatusPanel from '../../components/AccountStatusPanel.jsx';
import { advisorsApi } from '../../services/advisorsApi.js';

const COLUMNS = [
  {
    key: 'name',
    header: 'Advisor',
    width: 'minmax(0,1.6fr)',
    render: (a) => (
      <>
        {a.fullName}
        <span className="sub">{a.gucEmail}</span>
      </>
    )
  },
  {
    key: 'system',
    header: 'Advising system',
    width: '190px',
    render: (a) => <span className={`chip plain ${a.inAdvisingSystem ? 'blue' : ''}`.trim()}>{a.inAdvisingSystem ? 'In the system' : 'Not added'}</span>
  },
  {
    key: 'account',
    header: 'Account',
    width: '160px',
    render: (a) => <span className={`chip ${a.isActive ? 'green' : 'red'}`}>{a.isActive ? 'Active' : 'Deactivated'}</span>
  }
];

// Administrator "People > Staff" (req 10): activate or deactivate staff accounts. Students are on the Students tab,
// where each student's details page has the same Account panel.
export default function StaffAccountsPage() {
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState({ search: '', account: '' });
  const [selectedId, setSelectedId] = useState(null);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    advisorsApi
      .list({ signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const staff = list.data;

  const shown = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return staff
      .filter((a) => !filters.account || (filters.account === 'active') === a.isActive)
      .filter((a) => !query || `${a.fullName} ${a.gucEmail}`.toLowerCase().includes(query));
  }, [staff, filters]);

  const selected = staff.find((a) => String(a.id) === String(selectedId));
  const setFilter = (name, value) => setFilters((prev) => ({ ...prev, [name]: value }));
  const hasFilters = Boolean(filters.search.trim() || filters.account);
  const isLoading = list.status === 'loading';
  const deactivated = staff.filter((a) => !a.isActive).length;

  const updateAccount = (isActive) => {
    setList((prev) => ({ ...prev, data: prev.data.map((a) => (String(a.id) === String(selectedId) ? { ...a, isActive } : a)) }));
    setToast(`${selected.fullName}'s account was ${isActive ? 'activated' : 'deactivated'}.`);
  };

  return (
    <Shell
      path={['ADMINISTRATOR', 'PEOPLE', 'STAFF']}
      backTo="/admin/people"
      tip="Pick a staff member, then activate or deactivate their account. Nothing is ever deleted."
      keybar={[
        { label: 'RESULTS', value: list.status === 'ready' ? `${shown.length} of ${staff.length} advisors` : '–' },
        { label: 'DEACTIVATED', value: list.status === 'ready' ? `${deactivated}` : '–' }
      ]}
    >
      <PageHead title="Staff" subtitle="Advisor accounts. A deactivated account cannot sign in, but all of its history is kept." />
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
          <Field id="staff-account" label="Account" as="select" value={filters.account} onChange={(event) => setFilter('account', event.target.value)}>
            <option value="">Active and deactivated</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
          </Field>
          <button type="button" className="btn" onClick={() => setFilters({ search: '', account: '' })} disabled={!hasFilters}>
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
            {isLoading ? 'Loading…' : `${shown.length} ${shown.length === 1 ? 'advisor' : 'advisors'}`}
            {hasFilters && !isLoading && ` (of ${staff.length})`}
          </span>
        }
      >
        <DataTable
          label="Staff accounts"
          columns={COLUMNS}
          rows={shown}
          getRowKey={(a) => String(a.id)}
          onRowClick={(a) => setSelectedId(String(a.id))}
          getRowLabel={(a) => `Open ${a.fullName}'s account`}
          selectedKey={selectedId ? String(selectedId) : undefined}
          loading={isLoading}
          emptyTitle={hasFilters ? 'No matches' : 'No staff'}
          emptyMessage={hasFilters ? 'Try clearing a filter.' : 'There are no advisor accounts yet.'}
        />
      </Window>

      {selected ? (
        <AccountStatusPanel key={selected.id} account={selected} onChange={updateAccount} />
      ) : (
        list.status === 'ready' &&
        staff.length > 0 && (
          // Text never sits directly on the teal desktop (THEME 3.1), so the hint gets its own window.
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
