import { useCallback, useEffect, useMemo, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import PeopleTabs from '../../components/PeopleTabs.jsx';
import { advisorsApi } from '../../services/advisorsApi.js';
import './AdvisorsPage.css';

const STAFF_EMAIL = /^[^\s@]+@guc\.edu\.eg$/;

const SORTERS = {
  fullName: (advisor) => (advisor.fullName || '').replace(/^Dr\.?\s+/i, '').toLowerCase(),
  inAdvisingSystem: (advisor) => (advisor.inAdvisingSystem ? 0 : 1)
};

function splitEmail(email = '') {
  const at = email.indexOf('@');
  return at < 0 ? [email, ''] : [email.slice(0, at), email.slice(at)];
}

function lookUp(rawEmail, advisors, listStatus) {
  const email = rawEmail.trim().toLowerCase();
  if (listStatus !== 'ready') return { kind: 'offline' };
  if (!email.includes('@')) return { kind: 'idle' };
  if (email.endsWith('@student.guc.edu.eg')) {
    return { kind: 'invalid', message: 'This is a student email. Advisors use their staff email ending in @guc.edu.eg.' };
  }
  if (!STAFF_EMAIL.test(email)) return { kind: 'invalid', message: "Use the advisor's GUC email ending in @guc.edu.eg." };
  const advisor = advisors.find((item) => (item.gucEmail || '').toLowerCase() === email);
  if (!advisor) return { kind: 'missing' };
  if (!advisor.isActive) return { kind: 'deactivated', advisor };
  if (advisor.inAdvisingSystem) return { kind: 'already', advisor };
  return { kind: 'found', advisor };
}

const COLUMNS = [
  {
    key: 'advisor',
    header: 'Advisor',
    width: 'minmax(0, 1.6fr)',
    sortKey: 'fullName',
    render: (advisor) => {
      const [user, domain] = splitEmail(advisor.gucEmail);
      return (
        <>
          <b style={{ fontWeight: 400 }}>{advisor.fullName}</b>
          <span className="sub">
            {user}
            <wbr />
            {domain}
          </span>
        </>
      );
    }
  },
  {
    key: 'account',
    header: 'Account',
    width: '150px',
    render: (advisor) => (
      <span className={`chip ${advisor.isActive ? 'green' : 'red'}`}>{advisor.isActive ? 'Active' : 'Deactivated'}</span>
    )
  },
  {
    key: 'system',
    header: 'Advising system',
    width: '180px',
    sortKey: 'inAdvisingSystem',
    render: (advisor) => (
      <span className={`chip ${advisor.inAdvisingSystem ? 'green' : 'blue'}`}>
        {advisor.inAdvisingSystem ? 'In the system' : 'Not added'}
      </span>
    )
  }
];

function LookupResult({ result }) {
  if (result.kind === 'offline') {
    return (
      <div className="advisors-hint">
        <i className="ic ic-warn lg" aria-hidden="true" />
        <span>Advisor lookup needs the advisor list. Load it again with Try again.</span>
      </div>
    );
  }
  if (result.kind === 'idle') {
    return (
      <div className="advisors-hint">
        <i className="ic ic-search lg" aria-hidden="true" />
        <span>Type the full email to look up the advisor.</span>
      </div>
    );
  }
  if (result.kind === 'invalid') {
    return (
      <div className="alert" role="alert">
        <i className="ic ic-warn lg" aria-hidden="true" />
        <div className="col" style={{ gap: 6 }}>
          <b className="px">Not a staff email</b>
          <span>{result.message}</span>
        </div>
      </div>
    );
  }
  if (result.kind === 'missing') {
    return (
      <div className="alert info">
        <i className="ic ic-search lg" aria-hidden="true" />
        <div className="col" style={{ gap: 6 }}>
          <b className="px">No advisor found</b>
          <span>No advisor account uses this email. Check the spelling, or ask the administrator to create the account.</span>
        </div>
      </div>
    );
  }
  if (result.kind === 'deactivated') {
    return (
      <div className="alert" role="alert">
        <i className="ic ic-warn lg" aria-hidden="true" />
        <div className="col" style={{ gap: 8, minWidth: 0 }}>
          <b className="px">Account deactivated</b>
          <span className="advisors-name">{result.advisor.fullName}</span>
          <span>Ask the administrator to activate this account before adding it.</span>
        </div>
      </div>
    );
  }
  if (result.kind === 'already') {
    return (
      <div className="alert warn">
        <i className="ic ic-check lg" aria-hidden="true" />
        <div className="col" style={{ gap: 8, minWidth: 0 }}>
          <b className="px">Already added</b>
          <span className="advisors-name">{result.advisor.fullName}</span>
          <span>This advisor is already in the advising system.</span>
        </div>
      </div>
    );
  }
  return (
    <div className="alert ok">
      <i className="ic ic-check lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8, minWidth: 0 }}>
        <b className="px">Advisor found</b>
        <span className="advisors-name">{result.advisor.fullName}</span>
        <span className="mut">{result.advisor.gucEmail} · Active account</span>
      </div>
    </div>
  );
}

export default function AdvisorsPage() {
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [systemFilter, setSystemFilter] = useState('all');
  const [sort, setSort] = useState({ sortBy: 'fullName', sortDir: 'asc' });
  const [email, setEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [toast, setToast] = useState('');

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

  const advisors = list.data;
  const result = useMemo(() => lookUp(email, advisors, list.status), [email, advisors, list.status]);
  const inSystemCount = advisors.filter((advisor) => advisor.inAdvisingSystem).length;

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    const pick = SORTERS[sort.sortBy];
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return advisors
      .filter((advisor) => systemFilter === 'all' || (systemFilter === 'in' ? advisor.inAdvisingSystem : !advisor.inAdvisingSystem))
      .filter((advisor) => !query || `${advisor.fullName} ${advisor.gucEmail}`.toLowerCase().includes(query))
      .sort((a, b) => {
        const first = pick(a);
        const second = pick(b);
        if (first > second) return factor;
        if (first < second) return -factor;
        return 0;
      });
  }, [advisors, search, systemFilter, sort]);

  const changeSort = (key) =>
    setSort((current) =>
      current.sortBy === key ? { sortBy: key, sortDir: current.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: key, sortDir: 'asc' }
    );

  const changeEmail = (event) => {
    setEmail(event.target.value);
    setAddError('');
  };

  const clearEmail = () => {
    setEmail('');
    setAddError('');
  };

  const addAdvisor = async (event) => {
    event.preventDefault();
    if (result.kind !== 'found' || adding) return;
    const { advisor } = result;
    setAdding(true);
    setAddError('');
    try {
      await advisorsApi.add(advisor.gucEmail);
      setList((prev) => ({
        ...prev,
        data: prev.data.map((item) => (item.id === advisor.id ? { ...item, inAdvisingSystem: true } : item))
      }));
      setEmail('');
      setToast(`${advisor.fullName} was added to the advising system.`);
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAdding(false);
    }
  };

  const closeToast = useCallback(() => setToast(''), []);
  const isReady = list.status === 'ready';
  const hasFilters = Boolean(search.trim()) || systemFilter !== 'all';

  return (
    <Shell
      path={['COORDINATOR', 'ADVISORS']}
      backTo="/"
      tip="Type an advisor's GUC email. Their name shows up before you add them."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'IN SYSTEM', value: isReady ? `${inSystemCount} advisors` : '–' },
        { label: 'HELP', value: 'Only existing advisor accounts can be added' }
      ]}
    >
      <PageHead title="Advisors" subtitle="Add advisors to the advising system using their GUC email." />
      <PeopleTabs />

      <div className="advisors-layout">
        <Window
          title="ADVISORS.DB"
          icon="list"
          bodyClassName="win-b col"
          footer={
            <>
              <span aria-live="polite">
                {list.status === 'loading' ? 'Loading…' : isReady ? `Showing ${shown.length} of ${advisors.length} advisors` : 'Not loaded'}
              </span>
              <span className="sp" />
              {isReady && <span className="mut">{inSystemCount} in the advising system</span>}
            </>
          }
        >
          <div className="advisors-filters" role="search" aria-label="Search and filter advisors">
            <Field
              id="advisor-search"
              label="Search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name or GUC email"
              autoComplete="off"
            />
            <Field
              id="advisor-system"
              label="Advising system"
              as="select"
              value={systemFilter}
              onChange={(event) => setSystemFilter(event.target.value)}
            >
              <option value="all">All advisors</option>
              <option value="in">In the system</option>
              <option value="out">Not added</option>
            </Field>
          </div>

          {list.status === 'error' ? (
            <div className="col advisors-state">
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div className="col" style={{ gap: 6 }}>
                  <b className="px">Could not load advisors</b>
                  <span>{list.error}</span>
                </div>
              </div>
              <div className="row">
                <button type="button" className="btn pri" onClick={() => setReloadKey((key) => key + 1)}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              </div>
            </div>
          ) : (
            <DataTable
              label="Advisors"
              className="advisors-table"
              columns={COLUMNS}
              rows={isReady ? shown : []}
              getRowKey={(advisor) => advisor.id}
              sort={sort}
              onSort={changeSort}
              loading={list.status === 'loading'}
              emptyTitle={hasFilters ? 'No matches' : 'No advisors'}
              emptyMessage={
                hasFilters
                  ? 'Try another name or email, or clear the filter.'
                  : 'No advisor accounts exist yet. Ask the administrator to create them.'
              }
            />
          )}
        </Window>

        <Window title="ADD_ADVISOR.EXE" icon="user" bodyClassName="win-b">
          <form className="col advisors-form" onSubmit={addAdvisor} noValidate>
            <p style={{ margin: 0 }}>Add an advisor to the advising system using their GUC email.</p>
            <Field
              id="advisor-email"
              label="Advisor's GUC email"
              type="text"
              inputMode="email"
              autoComplete="off"
              placeholder="name@guc.edu.eg"
              value={email}
              onChange={changeEmail}
              help="Staff emails end in @guc.edu.eg"
              className={result.kind === 'invalid' ? 'err' : ''}
              aria-invalid={result.kind === 'invalid'}
            />

            <div className="advisors-result" aria-live="polite">
              <LookupResult result={result} />
            </div>

            {addError && (
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div className="col" style={{ gap: 6 }}>
                  <b className="px">Could not add the advisor</b>
                  <span>{addError}</span>
                </div>
              </div>
            )}

            <div className="row advisors-actions">
              <button type="button" className="btn" onClick={clearEmail} disabled={!email || adding}>
                <i className="ic ic-x" aria-hidden="true" />
                Clear
              </button>
              <button type="submit" className="btn pri" disabled={result.kind !== 'found' || adding}>
                <i className="ic ic-plus" aria-hidden="true" />
                {adding ? 'Adding…' : 'Add advisor'}
              </button>
            </div>
          </form>
        </Window>
      </div>

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}