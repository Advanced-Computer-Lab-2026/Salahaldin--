import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { advisorsApi } from '../../services/advisorsApi.js';
import { normalizeAdvisorHistory } from '../../utils/advisorHistory.js';
import { formatDateTime } from '../../utils/formatDate.js';
import './AssignAdvisorPage.css';

const sameId = (first, second) => Boolean(first) && Boolean(second) && String(first) === String(second);

const sortName = (advisor) => (advisor.fullName || '').replace(/^Dr\.?\s+/i, '').toLowerCase();

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function splitEmail(email = '') {
  const at = email.indexOf('@');
  return at < 0 ? [email, ''] : [email.slice(0, at), email.slice(at)];
}

function describeLoadError(error) {
  if (error.status === 404 || error.status === 400) {
    return {
      title: 'Student not found',
      text: 'This student does not exist. Go back and pick a student from the list.',
      canRetry: false
    };
  }
  return { title: 'Could not load this page', text: error.message, canRetry: true };
}

function AdvisorCell({ advisor }) {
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

const HISTORY_COLUMNS = [
  { key: 'advisor', header: 'Advisor', width: 'minmax(0, 1.4fr)', render: (entry) => <AdvisorCell advisor={entry} /> },
  {
    key: 'from',
    header: 'From',
    width: 'minmax(0, 1fr)',
    render: (entry) => (entry.assignedAt ? formatDateTime(entry.assignedAt) : '—')
  },
  {
    key: 'until',
    header: 'Until',
    width: 'minmax(0, 1fr)',
    render: (entry) => (entry.unassignedAt ? formatDateTime(entry.unassignedAt) : <span className="chip green">Current</span>)
  }
];

export default function AssignAdvisorPage() {
  const { studentId } = useParams();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');

  const [page, setPage] = useState({ status: 'loading', student: null, advisors: [], error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState({ sortBy: 'fullName', sortDir: 'asc' });
  const [selectedId, setSelectedId] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setPage({ status: 'loading', student: null, advisors: [], error: null });
    setSelectedId('');
    setSaveError('');
    Promise.all([studentsApi.detail(studentId, options), advisorsApi.list(options)])
      .then(([student, list]) => {
        const advisors = Array.isArray(list) ? list : [];
        setHistory(normalizeAdvisorHistory(student.advisorHistory, advisors));
        setPage({ status: 'ready', student, advisors, error: null });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setPage({ status: 'error', student: null, advisors: [], error: describeLoadError(err) });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const { student, advisors } = page;
  const isAdvising = student?.role === 'AdvisingStudent';
  const isReady = page.status === 'ready' && isAdvising;
  const current = isReady ? student.assignedAdvisor : null;
  const currentId = current?.id;

  const assignable = useMemo(() => advisors.filter((advisor) => advisor.isActive && advisor.inAdvisingSystem), [advisors]);
  const outsideCount = advisors.length - assignable.length;
  const selected = assignable.find((advisor) => sameId(advisor.id, selectedId)) || null;
  const currentRecord = advisors.find((advisor) => sameId(advisor.id, currentId));
  const currentGone = Boolean(currentRecord) && !(currentRecord.isActive && currentRecord.inAdvisingSystem);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return assignable
      .filter((advisor) => !query || `${advisor.fullName} ${advisor.gucEmail}`.toLowerCase().includes(query))
      .sort((a, b) => sortName(a).localeCompare(sortName(b)) * factor);
  }, [assignable, search, sort]);

  const columns = useMemo(
    () => [
      {
        key: 'advisor',
        header: 'Advisor',
        width: 'minmax(0, 1.4fr)',
        sortKey: 'fullName',
        render: (advisor) => <AdvisorCell advisor={advisor} />
      },
      {
        key: 'state',
        header: 'For this student',
        width: '230px',
        render: (advisor) => {
          if (sameId(advisor.id, currentId)) return <span className="chip blue assign-current">Current advisor</span>;
          if (sameId(advisor.id, selectedId)) return <span className="chip amber">New advisor</span>;
          return <span className="mut">Click to choose</span>;
        }
      }
    ],
    [currentId, selectedId]
  );

  const pickAdvisor = (advisor) => {
    if (saving || sameId(advisor.id, currentId)) return;
    setSelectedId(advisor.id);
    setSaveError('');
  };

  const clearPick = () => {
    setSelectedId('');
    setSaveError('');
  };

  const closeConfirm = useCallback(() => {
    setConfirming(false);
    setSaveError('');
  }, []);

  const save = async () => {
    if (!selected || saving) return;
    const hadAdvisor = Boolean(current);
    setSaving(true);
    setSaveError('');
    try {
      const result = await advisorsApi.assign(student.id, selected.id);
      const assignedAdvisor = result?.student?.assignedAdvisor || {
        id: selected.id,
        fullName: selected.fullName,
        gucEmail: selected.gucEmail
      };
      setPage((prev) => ({ ...prev, student: { ...prev.student, assignedAdvisor } }));
      if (Array.isArray(result?.advisorHistory)) setHistory(normalizeAdvisorHistory(result.advisorHistory, advisors));
      setSelectedId('');
      setConfirming(false);
      setToast(
        `${assignedAdvisor.fullName} is now ${student.fullName}'s advisor.${
          hadAdvisor ? ' The schedule, requests, plans and advisor history were kept.' : ''
        }`
      );
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const start = () => {
    if (!selected || saving) return;
    setSaveError('');
    if (current) setConfirming(true);
    else save();
  };

  const changeSort = () => setSort((prev) => ({ ...prev, sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc' }));
  const closeToast = useCallback(() => setToast(''), []);

  const action = current ? 'Change advisor' : 'Assign advisor';
  const hasSearch = Boolean(search.trim());
  const subtitle = isReady
    ? [
        student.studentId,
        student.major,
        student.currentSemester != null ? `Semester ${student.currentSemester}` : '',
        student.advisingReason
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Choose the advisor of an advising student.';

  return (
    <Shell
      path={['COORDINATOR', 'PEOPLE', 'ASSIGN_ADVISOR']}
      backTo={openedDirectly ? `/coordinator/people/${studentId}` : undefined}
      tip="Pick the new advisor from the list. Nothing else about the student changes."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'STUDENT', value: isReady ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–' },
        { label: 'ADVISOR', value: isReady ? current?.fullName || 'None yet' : '–' }
      ]}
    >
      <PageHead title={isReady ? `Assign advisor · ${student.fullName}` : 'Assign advisor'} subtitle={subtitle} />

      {page.status === 'loading' && (
        <Window title="ASSIGN_ADVISOR.EXE" icon="user">
          <div className="col assign-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading the student and the advisors
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        </Window>
      )}

      {page.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">{page.error.title}</b>
            <span>{page.error.text}</span>
            {page.error.canRetry && (
              <div>
                <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {page.status === 'ready' && !isAdvising && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Only advising students have an advisor</b>
            <span>{student.fullName} is a normal student, so no advisor can be assigned.</span>
          </div>
        </div>
      )}

      {isReady && (
        <>
          {currentGone && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">The current advisor can't advise any more</b>
                <span>
                  {current.fullName} {currentRecord.isActive ? 'is no longer in the advising system' : 'has a deactivated account'}.
                  Pick a new advisor for this student.
                </span>
              </div>
            </div>
          )}

          <div className="assign-layout">
            <Window
              title="ADVISORS.DB"
              icon="list"
              bodyClassName="win-b col assign-list"
              footer={
                <>
                  <span aria-live="polite">
                    Showing {shown.length} of {plural(assignable.length, 'advisor', 'advisors')}
                  </span>
                  <span className="sp" />
                  <Link to="/coordinator/people/advisors">Manage advisors</Link>
                </>
              }
            >
              <Field
                id="assign-search"
                label="Search advisors"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name or GUC email"
                autoComplete="off"
                help={`Only active advisors in the advising system are listed.${
                  outsideCount > 0 ? ` ${outsideCount} ${outsideCount === 1 ? 'other is' : 'others are'} not.` : ''
                }`}
              />
              <DataTable
                label="Advisors that can be assigned"
                className="assign-table"
                columns={columns}
                rows={shown}
                getRowKey={(advisor) => advisor.id}
                onRowClick={pickAdvisor}
                getRowLabel={(advisor) =>
                  sameId(advisor.id, currentId) ? `${advisor.fullName}, current advisor` : `Choose ${advisor.fullName}`
                }
                selectedKey={selected?.id}
                sort={sort}
                onSort={changeSort}
                emptyTitle={hasSearch ? 'No matches' : 'No advisors to assign'}
                emptyMessage={
                  hasSearch
                    ? 'Try another name or email.'
                    : 'No active advisor is in the advising system yet. Add one with Manage advisors.'
                }
              />
            </Window>

            <Window title="ASSIGN_ADVISOR.EXE" icon="user" bodyClassName="win-b col assign-form">
              <dl className="dl">
                <dt>Student</dt>
                <dd>
                  {student.fullName}
                  <span className="sub mut" style={{ display: 'block' }}>
                    {[student.studentId, 'Advising student'].filter(Boolean).join(' · ')}
                  </span>
                </dd>
                <dt>Current advisor</dt>
                <dd>
                  {current ? (
                    <>
                      {current.fullName}
                      <span className="sub mut assign-break" style={{ display: 'block' }}>
                        {current.gucEmail}
                      </span>
                    </>
                  ) : (
                    <span className="chip blue">No advisor yet</span>
                  )}
                </dd>
              </dl>

              <div className="col" style={{ gap: 6 }}>
                <span className="lbl">New advisor</span>
                <div className="assign-result" aria-live="polite">
                  {selected ? (
                    <div className="alert ok">
                      <i className="ic ic-check lg" aria-hidden="true" />
                      <div className="col" style={{ gap: 6, minWidth: 0 }}>
                        <span className="assign-name">{selected.fullName}</span>
                        <span className="mut assign-break">{selected.gucEmail}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="assign-hint">
                      <i className="ic ic-list lg" aria-hidden="true" />
                      <span>Pick an advisor from the list.</span>
                    </div>
                  )}
                </div>
              </div>

              {current && (
                <div className="alert info" role="note">
                  <i className="ic ic-file lg" aria-hidden="true" />
                  <div className="col" style={{ gap: 6 }}>
                    <b className="px">What stays the same</b>
                    <span>The student's schedule, requests, plans and advisor history are kept.</span>
                  </div>
                </div>
              )}

              {saveError && !confirming && (
                <div className="alert" role="alert">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <div className="col" style={{ gap: 6 }}>
                    <b className="px">Could not assign the advisor</b>
                    <span>{saveError}</span>
                    <span>Nothing was changed.</span>
                  </div>
                </div>
              )}

              <div className="row assign-actions">
                <button type="button" className="btn" onClick={clearPick} disabled={!selected || saving}>
                  Clear
                </button>
                <span className="sp" />
                <button
                  type="button"
                  className="btn pri"
                  onClick={start}
                  disabled={!selected || saving}
                  aria-describedby={selected ? undefined : 'assign-help'}
                >
                  <i className="ic ic-check" aria-hidden="true" />
                  {saving && !confirming ? 'Assigning…' : action}
                </button>
              </div>
              {!selected && (
                <span id="assign-help" className="help">
                  The button turns on once you pick an advisor from the list.
                </span>
              )}
            </Window>
          </div>

          {history.length > 0 && (
            <Window
              title="ADVISOR_HISTORY.DB"
              icon="clock"
              footer={
                <>
                  <span>{plural(history.length, 'advisor so far', 'advisors so far')}</span>
                  <span className="sp" />
                  <span className="mut">Newest first</span>
                </>
              }
            >
              <DataTable
                label="Advisor history"
                className="assign-history"
                columns={HISTORY_COLUMNS}
                rows={history}
                getRowKey={(entry) => entry.key}
              />
            </Window>
          )}
        </>
      )}

      {confirming && selected && current && (
        <Modal title="Change advisor?" icon="user" onClose={closeConfirm} busy={saving}>
          <dl className="dl">
            <dt>Student</dt>
            <dd>{[student.fullName, student.studentId].filter(Boolean).join(' · ')}</dd>
            <dt>From</dt>
            <dd>
              {current.fullName}
              <span className="sub mut assign-break" style={{ display: 'block' }}>
                {current.gucEmail}
              </span>
            </dd>
            <dt>To</dt>
            <dd>
              {selected.fullName}
              <span className="sub mut assign-break" style={{ display: 'block' }}>
                {selected.gucEmail}
              </span>
            </dd>
          </dl>
          <div className="alert warn">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>
                {selected.fullName} becomes {student.fullName}'s advisor. {current.fullName} stays in the advisor history. The
                student's schedule, requests and plans are kept.
              </span>
            </div>
          </div>
          {saveError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not change the advisor</b>
                <span>{saveError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row assign-actions">
            <button type="button" className="btn" onClick={closeConfirm} disabled={saving} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={save} disabled={saving}>
              <i className="ic ic-check" aria-hidden="true" />
              {saving ? 'Changing…' : 'Change advisor'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}