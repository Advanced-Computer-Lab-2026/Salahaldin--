import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ListToolbar from '../../components/s3/ListToolbar.jsx';
import Confirm from '../../components/s3/Confirm.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { SortHead, useSort } from '../../components/s3/sortHead.jsx';
import '../../components/s3/s3.css';
import { useAuth } from '../../state/AuthContext.jsx';
import { accountsApi } from '../../services/accountsApi.js';
import { ROLE_CHIPS, ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { fuzzyMatch } from '../../utils/s3search.js';

const ROLES = ['Advisor', 'Coordinator', 'Administrator'];
const SYSTEM = { in: 'In the system', out: 'Not added' };
const roleLabel = (m) => ROLE_LABELS[getRoleKey(m)] || m.role;

export default function StaffAccountsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const bodyRef = useRef(null);
  const [openedDirectly] = useState(location.key === 'default');
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [sys, setSys] = useState('');
  const [acct, setAcct] = useState('');
  const [why, setWhy] = useState({});
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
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
  const isMe = (m) => String(m.id) === myId;

  const passes = (m, skipAcct) =>
    (!q.trim() ||
      fuzzyMatch(
        q,
        `${m.fullName} ${String(m.gucEmail || '')
          .split('@')[0]
          .replace(/[._]/g, ' ')}`
      )) &&
    (!role || m.role === role) &&
    (!sys || (m.role === 'Advisor' && (sys === 'in') === Boolean(m.inAdvisingSystem))) &&
    (skipAcct || !acct || (acct === 'on') === Boolean(m.isActive));

  const { sort, onSort, sortRows } = useSort('name');
  const rows = useMemo(
    () =>
      sortRows(
        staff.filter((m) => passes(m)).sort((a, b) => a.fullName.localeCompare(b.fullName)),
        {
          name: (m) => m.fullName.toLowerCase(),
          role: (m) => roleLabel(m),
          system: (m) => (m.role === 'Advisor' ? (m.inAdvisingSystem ? 0 : 1) : 2),
          account: (m) => (m.isActive ? 0 : 1)
        }
      ),
    [staff, q, role, sys, acct, sort] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const base = staff.filter((m) => passes(m, true));
  const views = [
    { value: '', label: 'All', count: base.length },
    { value: 'on', label: 'Active', count: base.filter((m) => m.isActive).length },
    { value: 'off', label: 'Deactivated', count: base.filter((m) => !m.isActive).length }
  ];

  const { pageRows, pager } = usePagedRows(rows, { id: 'staffAccounts', resetKey: JSON.stringify([q, role, sys, acct, sort]) });

  const chips = [];
  if (q.trim()) chips.push({ key: 'q', label: `Search: ${q.trim()}` });
  if (role) chips.push({ key: 'role', label: `Role: ${role}` });
  if (sys) chips.push({ key: 'sys', label: `Advising system: ${SYSTEM[sys]}` });
  const clearChip = (k) => {
    if (k === 'q') setQ('');
    if (k === 'role') setRole('');
    if (k === 'sys') setSys('');
  };
  const clearAll = () => {
    setQ('');
    setRole('');
    setSys('');
    setAcct('');
  };

  const ask = (m) => {
    if (isMe(m)) {
      setWhy({ [m.id]: 'You can’t change your own account. Another administrator can.' });
      return;
    }
    setWhy({});
    setActionError('');
    setConfirming(m);
  };
  const focusRow = (id) => setTimeout(() => document.querySelector(`[data-acct="${id}"]`)?.focus(), 0);

  const run = async () => {
    if (!confirming || busy) return;
    const m = confirming;
    setBusy(true);
    setActionError('');
    try {
      const data = await accountsApi.setActive(m.id, !m.isActive);
      const isActive = data?.user?.isActive ?? !m.isActive;
      setList((prev) => ({ ...prev, data: prev.data.map((x) => (String(x.id) === String(m.id) ? { ...x, isActive } : x)) }));
      setConfirming(null);
      setToast(`${m.fullName}'s account was ${isActive ? 'activated' : 'deactivated'}.`);
      focusRow(m.id);
    } catch (err) {
      setActionError(`${err.message} Nothing was changed.`);
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (list.status === 'error') {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        }
      >
        The staff accounts could not load. {list.error}
      </S3State>
    );
  } else if (list.status === 'loading') {
    body = (
      <p className="cap" role="status">
        <span>Loading staff…</span>
      </p>
    );
  } else if (rows.length === 0) {
    body = staff.length ? (
      <S3State
        title="No matches"
        action={
          <button type="button" className="btn" onClick={clearAll}>
            Clear all
          </button>
        }
      >
        No staff account matches these filters.
      </S3State>
    ) : (
      <S3State title="No staff accounts yet">There are no staff accounts yet.</S3State>
    );
  } else {
    body = (
      <div className="tbl tt sf">
        <div className="th" role="row">
          <span>
            <SortHead label="Name · GUC email" sortKey="name" sort={sort} onSort={onSort} />
          </span>
          <span>
            <SortHead label="Role" sortKey="role" sort={sort} onSort={onSort} />
          </span>
          <span>
            <SortHead label="Advising system" sortKey="system" sort={sort} onSort={onSort} />
          </span>
          <span>
            <SortHead label="Account" sortKey="account" sort={sort} onSort={onSort} />
          </span>
          <span />
        </div>
        <div className="tt-body" ref={bodyRef} tabIndex={0} role="region" aria-label="Staff, scrolls">
          {pageRows.map((m) => (
            <div className={`tr${m.isActive ? '' : ' st-off'}`} key={m.id}>
              <div className="tt-nm">
                <b>
                  {m.fullName}
                  {isMe(m) && <span className="chip chip-me"> You</span>}
                </b>
                <span>{m.gucEmail}</span>
              </div>
              <div className="c-ro">
                <span className={`chip ${ROLE_CHIPS[getRoleKey(m)] || ''}`.trim()}>{roleLabel(m)}</span>
              </div>
              <div className="c-sy">
                {m.role === 'Advisor' ? (
                  <span className={`chip ${m.inAdvisingSystem ? 'blue' : 'amber'}`}>{m.inAdvisingSystem ? SYSTEM.in : SYSTEM.out}</span>
                ) : (
                  <span className="mut">Not an advisor</span>
                )}
              </div>
              <div className="c-ac">
                <span className={`chip ${m.isActive ? 'green' : 'red'}`}>{m.isActive ? 'Active' : 'Deactivated'}</span>
              </div>
              <div className="c-do">
                <button
                  type="button"
                  data-acct={m.id}
                  className={`btn sm${m.isActive ? ' out-dan' : ''}`}
                  onClick={() => ask(m)}
                  aria-label={`${m.isActive ? 'Deactivate' : 'Activate'} ${m.fullName}`}
                >
                  <i className={`ic ic-${m.isActive ? 'lock' : 'check'}`} aria-hidden="true" />
                  {m.isActive ? 'Deactivate…' : 'Activate…'}
                </button>
              </div>
              {why[m.id] && (
                <div className="slot-why">
                  <span className="why bad" role="alert">
                    <i className="ic ic-warn" aria-hidden="true" />
                    {why[m.id]}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const off = confirming?.isActive;

  return (
    <Shell
      path={['ADMINISTRATOR', 'PEOPLE', 'STAFF']}
      backTo={openedDirectly ? '/admin/people' : undefined}
      help="Activate or deactivate a staff account from its row. Nothing is ever deleted."
    >
      <div className="s3">
        <PageHead
          title="Staff accounts"
          subtitle="Advisor, coordinator and administrator accounts. A deactivated account can’t sign in, but all of its history is kept."
        />
        <nav className="ppl-tabs" aria-label="People">
          <Link className="oe-tab" to="/admin/people">
            Students
          </Link>
          <Link className="oe-tab on" to="/admin/people/staff" aria-current="page">
            Staff accounts
          </Link>
        </nav>

        <section className="win" aria-labelledby="st-title">
          <div className="win-t wt">
            <span className="t" id="st-title">
              Staff
            </span>
          </div>
          {list.status !== 'error' && (
            <>
              <ListToolbar
                searchLabel="Search staff by name or email"
                placeholder="Name or email, e.g. Karim or mona.saleh"
                query={q}
                onQuery={(v) => {
                  setQ(v);
                  setWhy({});
                }}
                filterCount={(role ? 1 : 0) + (sys ? 1 : 0)}
                panel={
                  <>
                    <div className="field">
                      <label htmlFor="srole">Role</label>
                      <select id="srole" value={role} onChange={(e) => setRole(e.target.value)}>
                        <option value="">Any role</option>
                        {ROLES.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="ssys">Advising system</label>
                      <select id="ssys" value={sys} onChange={(e) => setSys(e.target.value)}>
                        <option value="">Any</option>
                        <option value="in">{SYSTEM.in}</option>
                        <option value="out">{SYSTEM.out}</option>
                      </select>
                    </div>
                  </>
                }
                views={views}
                view={acct}
                onView={setAcct}
                viewsLabel="Show accounts"
                chips={chips}
                onClearChip={clearChip}
                onClearAll={clearAll}
              />
              {list.status === 'ready' && staff.length > 0 && (
                <div className="cap" aria-live="polite">
                  <span>
                    {rows.length} of {staff.length} staff
                  </span>
                </div>
              )}
            </>
          )}
          {body}
          {list.status === 'ready' && pager.total > 0 && (
            <div className="lp-foot">
              <ListPager pager={pager} />
            </div>
          )}
        </section>

        {confirming && (
          <Confirm
            title={`${off ? 'Deactivate' : 'Activate'} ${confirming.fullName}?`}
            keepLabel={`Keep ${off ? 'active' : 'deactivated'}`}
            doLabel={off ? 'Deactivate' : 'Activate'}
            danger={off}
            busy={busy}
            error={actionError}
            onKeep={() => {
              setConfirming(null);
              focusRow(confirming.id);
            }}
            onDo={run}
          >
            {off ? (
              <>
                <p>This account can’t sign in or reset its password until it’s activated again. If it’s signed in now, it’s signed out on its next action.</p>
                <p className="mut">Nothing is deleted: its academic, scheduling and audit history stays.</p>
              </>
            ) : (
              <p>This account can sign in again with its existing password.</p>
            )}
          </Confirm>
        )}

        <Toast message={toast} onClose={closeToast} />
      </div>
    </Shell>
  );
}
