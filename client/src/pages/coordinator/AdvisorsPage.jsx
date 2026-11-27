import { useCallback, useEffect, useMemo, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import { ResultCaption } from '../../components/ui/FilterBar.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import PeopleTabs from '../../components/PeopleTabs.jsx';
import { Pane, Split } from '../../components/requests/Decide.jsx';
import { advisorsApi } from '../../services/advisorsApi.js';
import { useAdvisorLoads, studentsText } from '../../utils/useAdvisorLoads.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import '../../components/requests/Decide.css';
import './AdvisorsPage.css';

const STAFF_EMAIL = /^[^\s@]+@guc\.edu\.eg$/;
const SYSTEM = { in: 'In the system', out: 'Not in the system' };

function lookUp(rawEmail, advisors, listStatus) {
  const email = rawEmail.trim().toLowerCase();
  if (listStatus === 'error') return { kind: 'offline' };
  if (!email) return { kind: 'empty' };
  if (!email.includes('@')) return { kind: 'typing' };
  if (email.endsWith('@student.guc.edu.eg')) return { kind: 'invalid', message: 'This is a student email. Advisors use an email ending in @guc.edu.eg' };
  if (!STAFF_EMAIL.test(email)) return { kind: 'invalid', message: 'Use a GUC email ending in @guc.edu.eg' };
  const advisor = advisors.find((item) => (item.gucEmail || '').toLowerCase() === email);
  if (!advisor) return { kind: 'missing', email };
  if (advisor.inAdvisingSystem) return { kind: 'inSystem', advisor };
  if (!advisor.isActive) return { kind: 'deactivated', advisor };
  return { kind: 'found', advisor };
}

const WHY = {
  offline: 'The advisor list did not load. Reload the page',
  empty: 'Type a GUC email first',
  typing: 'Type the full GUC email',
  missing: 'No advisor account uses this email',
  notAdvisor: 'This email is not an advisor account'
};

export default function AdvisorsPage() {
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [systemFilter, setSystemFilter] = useState('');
  const [email, setEmail] = useState('');
  const [added, setAdded] = useState(null);
  const [busy, setBusy] = useState(false);
  const [addError, setAddError] = useState('');
  const [confirming, setConfirming] = useState(null);
  const [removeError, setRemoveError] = useState('');
  const [toast, setToast] = useState('');
  const [notAdvisor, setNotAdvisor] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    advisorsApi
      .list({ signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setList({ status: 'error', data: [], error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const [loads, setLoads] = useAdvisorLoads(
    list.data.filter((a) => a.inAdvisingSystem).map((a) => a.id),
    reloadKey
  );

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

  // Search, an in/out-of-the-system view (with counts), sort by any column, then pages.
  const { sort, onSort, sortRows } = useSort('advisor');
  const searched = useMemo(() => {
    const query = search.trim().toLowerCase();
    return advisors.filter((a) => !query || `${a.fullName} ${a.gucEmail}`.toLowerCase().includes(query));
  }, [advisors, search]);
  const shown = useMemo(
    () =>
      sortRows(
        searched.filter((a) => !systemFilter || (systemFilter === 'in' ? a.inAdvisingSystem : !a.inAdvisingSystem)),
        {
          advisor: (a) => (a.fullName || '').toLowerCase(),
          system: (a) => (a.inAdvisingSystem ? 0 : 1) * 10000 - (loads[a.id] ?? 0)
        }
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searched, systemFilter, sort, loads]
  );
  const { pageRows, pager } = usePagedRows(shown, { id: 'coordAdvisors', resetKey: JSON.stringify([search, systemFilter, sort]) });

  const setSystemFlag = (id, inAdvisingSystem) =>
    setList((prev) => ({ ...prev, data: prev.data.map((item) => (item.id === id ? { ...item, inAdvisingSystem } : item)) }));

  const add = async (advisor) => {
    if (busy) return;
    setBusy(true);
    setAddError('');
    try {
      await advisorsApi.add(advisor.gucEmail);
      setSystemFlag(advisor.id, true);
      setLoads((current) => ({ ...current, [advisor.id]: 0 }));
      setEmail('');
      setAdded(advisor);
      setToast(`${advisor.fullName} was added to the advising system and emailed.`);
    } catch (err) {
      setAddError(cleanMessage(err.message));
      if (err.status === 409 || err.status === 404) setReloadKey((key) => key + 1);
    } finally {
      setBusy(false);
    }
  };

  const closeConfirm = useCallback(() => {
    setConfirming(null);
    setRemoveError('');
  }, []);

  const remove = async () => {
    if (!confirming || busy) return;
    const advisor = confirming;
    setBusy(true);
    setRemoveError('');
    try {
      await advisorsApi.remove(advisor.id);
      setSystemFlag(advisor.id, false);
      setConfirming(null);
      setAdded(null);
      setToast(`${advisor.fullName} was removed from the advising system and emailed.`);
    } catch (err) {
      setRemoveError(cleanMessage(err.message));
      if (err.status === 409 || err.status === 404) setReloadKey((key) => key + 1);
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    {
      key: 'advisor',
      header: 'Advisor · account',
      width: 'minmax(0,1.4fr)',
      sortKey: 'advisor',
      render: (a) => (
        <>
          <span className="nm">{a.fullName}</span>
          <span className="sub review-email">{a.gucEmail}</span>
          {!a.isActive && <span className="sub adv-bad">Account deactivated</span>}
        </>
      )
    },
    {
      key: 'system',
      header: 'Advising system',
      width: 'minmax(0,1fr)',
      sortKey: 'system',
      render: (a) => (
        <>
          <span className={`chip ${a.inAdvisingSystem ? 'green' : 'plain'}`}>{a.inAdvisingSystem ? SYSTEM.in : SYSTEM.out}</span>
          {a.inAdvisingSystem && loads[a.id] != null && <span className="sub">{studentsText(loads[a.id])}</span>}
          {!a.inAdvisingSystem && !a.isActive && <span className="sub">Ask the administrator to activate</span>}
        </>
      )
    },
    {
      key: 'act',
      header: '',
      width: '120px',
      render: (a) =>
        a.inAdvisingSystem ? (
          <button
            type="button"
            className="btn sm out-dan adv-act"
            aria-haspopup="dialog"
            onClick={() => {
              setRemoveError('');
              setConfirming(a);
            }}
            disabled={busy}
          >
            Remove…
          </button>
        ) : a.isActive ? (
          <button type="button" className="btn sm adv-act" onClick={() => add(a)} disabled={busy}>
            <i className="ic ic-plus" aria-hidden="true" />
            Add
          </button>
        ) : null
    }
  ];

  const closeToast = useCallback(() => setToast(''), []);
  const ready = list.status === 'ready';

  let status = null;
  if (result.kind === 'found')
    status = (
      <NextBox turn={false} icon="check">
        Advisor found: {result.advisor.fullName} · not in the advising system yet
      </NextBox>
    );
  else if (result.kind === 'inSystem')
    status = (
      <NextBox turn={false} icon="check">
        {result.advisor.fullName} is already in the advising system
      </NextBox>
    );
  else if (result.kind === 'empty' && added)
    status = (
      <NextBox turn={false} icon="check">
        {added.fullName} was added and emailed.
      </NextBox>
    );
  const why =
    result.kind === 'found'
      ? null
      : result.kind === 'invalid'
        ? result.message
        : result.kind === 'deactivated'
          ? `${result.advisor.fullName}'s account is deactivated. Ask the administrator to activate it`
          : result.kind === 'inSystem'
            ? 'Already in the advising system'
            : WHY[result.kind];

  return (
    <Shell path={['COORDINATOR', 'PEOPLE', 'ADVISORS']} help="Add an advisor by GUC email, or remove one from the list. The advisor is emailed either way.">
      <PageHead title="People" tabs={<PeopleTabs />} />

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load advisors</b>
            <span>{list.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <Split apart>
        <section className="win s3" aria-label="Advisors">
          <DefsToolbar
            search={{ label: 'Search by name or GUC email', placeholder: 'Name or GUC email', value: search, onChange: setSearch }}
            views={{
              label: 'Advising system',
              value: systemFilter,
              options: [
                { value: '', label: 'All', count: searched.length },
                { value: 'in', label: SYSTEM.in, count: searched.filter((a) => a.inAdvisingSystem).length },
                { value: 'out', label: SYSTEM.out, count: searched.filter((a) => !a.inAdvisingSystem).length }
              ],
              onChange: (value) => setSystemFilter(value || '')
            }}
            onClearAll={() => {
              setSearch('');
              setSystemFilter('');
            }}
          />
          {ready && <ResultCaption shown={shown.length} total={advisors.length} noun={advisors.length === 1 ? 'advisor' : 'advisors'} always />}
          <SortTable
            label="Advisors"
            className="adv-table"
            columns={columns}
            rows={ready ? pageRows : []}
            sort={sort}
            onSort={onSort}
            getRowKey={(a) => a.id}
            isRowOff={(a) => !a.isActive}
            loading={list.status === 'loading'}
            emptyTitle={advisors.length ? 'No matches' : 'No advisors'}
            emptyMessage={
              advisors.length ? 'Try another name or email, or clear the filter.' : 'No advisor accounts exist yet. Ask the administrator to create them.'
            }
          />
          {ready && pager.total > 0 && (
            <div className="lp-foot">
              <ListPager pager={pager} />
            </div>
          )}
        </section>

        <Pane title="Add an advisor by GUC email">
          <form
            className="col adv-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (result.kind === 'found') add(result.advisor);
            }}
          >
            <div className="field">
              <label htmlFor="advisor-email">GUC email</label>
              <input
                id="advisor-email"
                className={`inp ${result.kind === 'invalid' ? 'bad' : ''}`.trim()}
                type="text"
                inputMode="email"
                autoComplete="off"
                placeholder="name@guc.edu.eg"
                value={email}
                aria-invalid={result.kind === 'invalid'}
                aria-describedby="advisor-email-hint"
                onChange={(event) => {
                  setEmail(event.target.value);
                  setAddError('');
                  setAdded(null);
                }}
              />
              <span className="hint" id="advisor-email-hint">
                Type the full email; the name appears when it matches an advisor account.
              </span>
            </div>
            <div aria-live="polite">{status}</div>
            {addError && (
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <span>{addError}</span>
              </div>
            )}
            <div className="row adv-go">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setEmail('');
                  setAdded(null);
                  setAddError('');
                }}
              >
                Clear
              </button>
              {result.kind === 'found' ? (
                <button type="submit" className="btn pri" disabled={busy}>
                  {busy ? 'Adding…' : `Add ${result.advisor.fullName}`}
                </button>
              ) : (
                <>
                  {why && (
                    <span className="why">
                      <i className="ic ic-warn" aria-hidden="true" />
                      {why}
                    </span>
                  )}
                  <button type="button" className="btn pri" disabled>
                    Add advisor
                  </button>
                </>
              )}
            </div>
            <span className="mut adv-note">The advisor is emailed when added or removed. Removing keeps their past actions in the history.</span>
          </form>
        </Pane>
      </Split>

      {confirming && (
        <Modal title={`Remove ${confirming.fullName} from the advising system?`} icon="warn" onClose={closeConfirm} busy={busy}>
          <span>
            {confirming.fullName} can’t be assigned students any more and is emailed. Students advised now keep their history; you must give each a new advisor.
          </span>
          {removeError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Could not remove the advisor</b>
                <span>{removeError} Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row adv-go">
            <button type="button" className="btn" onClick={closeConfirm} disabled={busy} data-autofocus>
              Keep
            </button>
            <button type="button" className="btn dan" onClick={remove} disabled={busy}>
              {busy ? 'Removing…' : 'Remove advisor'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
