import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Modal from '../../components/ui/Modal.jsx';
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
  if (!advisor) return { kind: 'missing', email };
  if (advisor.inAdvisingSystem) return { kind: 'inSystem', advisor };
  if (!advisor.isActive) return { kind: 'deactivated', advisor };
  return { kind: 'found', advisor };
}

const COLUMNS = [
  {
    key: 'advisor',
    header: 'Advisor',
    width: 'minmax(0, 1.4fr)',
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
    width: '210px',
    sortKey: 'inAdvisingSystem',
    render: (advisor) => (
      <span className={`chip ${advisor.inAdvisingSystem ? 'green' : 'blue'}`}>
        {advisor.inAdvisingSystem ? 'In the system' : 'Not in the system'}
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
  if (result.kind === 'notAdvisor') {
    return (
      <div className="alert" role="alert">
        <i className="ic ic-warn lg" aria-hidden="true" />
        <div className="col" style={{ gap: 6 }}>
          <b className="px">Not an advisor account</b>
          <span>This email belongs to another kind of GUC account, for example a coordinator or an administrator. Only advisor accounts can be added.</span>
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
  if (result.kind === 'inSystem') {
    return (
      <div className="alert warn">
        <i className="ic ic-user lg" aria-hidden="true" />
        <div className="col" style={{ gap: 8, minWidth: 0 }}>
          <b className="px">In the advising system</b>
          <span className="advisors-name">{result.advisor.fullName}</span>
          <span>
            {result.advisor.isActive
              ? 'You can remove this advisor from the advising system.'
              : 'This account is deactivated. You can still remove it from the advising system.'}
          </span>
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
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [systemFilter, setSystemFilter] = useState('all');
  const [sort, setSort] = useState({ sortBy: 'fullName', sortDir: 'asc' });
  const [email, setEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [confirming, setConfirming] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const [toast, setToast] = useState('');
  const [notAdvisor, setNotAdvisor] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => (prev.status === 'ready' ? prev : { ...prev, status: 'loading', error: '' }));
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
  const looked = useMemo(() => lookUp(email, advisors, list.status), [email, advisors, list.status]);
  const result = looked.kind === 'missing' && notAdvisor === looked.email ? { kind: 'notAdvisor' } : looked;

  useEffect(() => {
    if (looked.kind !== 'missing') return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      advisorsApi
        .lookup(looked.email, { signal: controller.signal })
        .then(() => setReloadKey((key) => key + 1))
        .catch((err) => {
          if (err.status === 400) setNotAdvisor(looked.email);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [looked.kind, looked.email]);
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

  const setSystemFlag = (id, inAdvisingSystem) =>
    setList((prev) => ({
      ...prev,
      data: prev.data.map((item) => (item.id === id ? { ...item, inAdvisingSystem } : item))
    }));

  const focusEmail = () => requestAnimationFrame(() => document.getElementById('advisor-email')?.focus());

  const changeEmail = (event) => {
    setEmail(event.target.value);
    setAddError('');
  };

  const pickAdvisor = (advisor) => {
    setEmail(advisor.gucEmail);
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
      setSystemFlag(advisor.id, true);
      setEmail('');
      setToast(`${advisor.fullName} was added to the advising system.`);
      focusEmail();
    } catch (err) {
      setAddError(err.message);
      if (err.status === 409 || err.status === 404) setReloadKey((key) => key + 1);
    } finally {
      setAdding(false);
    }
  };

  const askRemove = () => {
    if (result.kind !== 'inSystem') return;
    setRemoveError('');
    setConfirming(result.advisor);
  };

  const closeConfirm = useCallback(() => {
    setConfirming(null);
    setRemoveError('');
  }, []);

  const removeAdvisor = async () => {
    if (!confirming || removing) return;
    const advisor = confirming;
    setRemoving(true);
    setRemoveError('');
    try {
      await advisorsApi.remove(advisor.id);
      setSystemFlag(advisor.id, false);
      setConfirming(null);
      setEmail('');
      setAddError('');
      setToast(`${advisor.fullName} was removed from the advising system. Their past actions stay in the activity history.`);
      focusEmail();
    } catch (err) {
      setRemoveError(err.message);
      if (err.status === 409 || err.status === 404) setReloadKey((key) => key + 1);
    } finally {
      setRemoving(false);
    }
  };

  const closeToast = useCallback(() => setToast(''), []);
  const isReady = list.status === 'ready';
  const hasFilters = Boolean(search.trim()) || systemFilter !== 'all';
  const busy = adding || removing;

  return (
    <Shell
      path={['COORDINATOR', 'ADVISORS']}
      backTo={openedDirectly ? '/coordinator/people' : undefined}
      tip="Pick an advisor from the list, or type their GUC email, to add or remove them."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'IN SYSTEM', value: isReady ? `${inSystemCount} advisors` : '–' },
        { label: 'HELP', value: 'Removing an advisor keeps their past actions in the activity history' }
      ]}
    >
      <PageHead title="Advisors" subtitle="Add or remove advisors in the advising system using their GUC email." />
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
              <option value="out">Not in the system</option>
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
              onRowClick={pickAdvisor}
              getRowLabel={(advisor) => `Select ${advisor.fullName}`}
              selectedKey={result.advisor?.id}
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

        <Window title="MANAGE_ADVISOR.EXE" icon="user" bodyClassName="win-b">
          <form className="col advisors-form" onSubmit={addAdvisor} noValidate>
            <p style={{ margin: 0 }}>Add or remove an advisor using their GUC email. Type it, or pick the advisor from the list.</p>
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
              <button type="button" className="btn" onClick={clearEmail} disabled={!email || busy}>
                Clear
              </button>
              <span className="sp" />
              <button type="button" className="btn dan" onClick={askRemove} disabled={result.kind !== 'inSystem' || busy}>
                <i className="ic ic-x" aria-hidden="true" />
                Remove
              </button>
              <button type="submit" className="btn pri" disabled={result.kind !== 'found' || busy}>
                <i className="ic ic-plus" aria-hidden="true" />
                {adding ? 'Adding…' : 'Add'}
              </button>
            </div>
          </form>
        </Window>
      </div>

      {confirming && (
        <Modal title="Remove advisor?" icon="warn" onClose={closeConfirm} busy={removing}>
          <dl className="dl">
            <dt>Advisor</dt>
            <dd>{confirming.fullName}</dd>
            <dt>GUC email</dt>
            <dd className="advisors-break">{confirming.gucEmail}</dd>
          </dl>
          <div className="alert warn">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>
                {confirming.fullName} will no longer be in the advising system and can't sign in until they are added back. Their
                previous actions stay in the schedule activity history.
              </span>
            </div>
          </div>
          {removeError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not remove the advisor</b>
                <span>{removeError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row advisors-actions">
            <button type="button" className="btn" onClick={closeConfirm} disabled={removing} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={removeAdvisor} disabled={removing}>
              <i className="ic ic-x" aria-hidden="true" />
              {removing ? 'Removing…' : 'Remove advisor'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
