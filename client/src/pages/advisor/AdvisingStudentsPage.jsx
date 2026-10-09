import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Floppy from '../../components/ui/Floppy.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { fetchAdvisingStudents } from '../../services/advisingStudentsApi.js';
import { advisorsApi } from '../../services/advisorsApi.js';
import { BLOCKER_TONES, splitBlockingStep, statusOrder } from '../../config/advisingWorkflow.js';
import { ADVISING_FILTER_FIELDS, ADVISOR_ME, ADVISOR_NONE, readAdvisingFilters } from '../../config/advisingFilters.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime, formatRelative } from '../../utils/formatDate.js';
import './AdvisingStudentsPage.css';

const SORTERS = {
  fullName: (student) => (student.fullName || '').toLowerCase(),
  advisor: (student) => (student.assignedAdvisor?.fullName || '').toLowerCase(),
  workflowStatus: (student) => statusOrder(student.workflowStatus),
  lastUpdate: (student) => (student.lastUpdate ? new Date(student.lastUpdate).getTime() : 0)
};

const SORT_LABELS = {
  fullName: 'student name',
  advisor: 'assigned advisor',
  workflowStatus: 'workflow status',
  lastUpdate: 'last update'
};

const SEARCH_DELAY = 300;
const NO_MATCHES = { status: 'idle', students: [], error: '' };

function describeSort({ sortBy, sortDir }) {
  if (sortBy === 'lastUpdate') return sortDir === 'desc' ? 'newest first' : 'oldest first';
  if (sortBy === 'workflowStatus') return sortDir === 'asc' ? 'earliest step first' : 'latest step first';
  return sortDir === 'asc' ? 'A to Z' : 'Z to A';
}

function splitEmail(email = '') {
  const at = email.indexOf('@');
  return at < 0 ? [email, ''] : [email.slice(0, at), email.slice(at)];
}

export default function AdvisingStudentsPage() {
  const { user } = useAuth();
  const myId = user?.id ?? user?._id;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readAdvisingFilters(searchParams), [searchParams]);
  const hasFilters = Object.values(filters).some(Boolean);

  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [matches, setMatches] = useState(NO_MATCHES);
  const [matchesKey, setMatchesKey] = useState(0);
  const [advisors, setAdvisors] = useState({ status: 'loading', list: [] });
  const [searchText, setSearchText] = useState(filters.search);
  const [sort, setSort] = useState({ sortBy: 'lastUpdate', sortDir: 'desc' });
  const [lastLoaded, setLastLoaded] = useState(null);
  const [toast, setToast] = useState('');

  const load = useCallback(async ({ signal, successMessage, keepRows = false } = {}) => {
    if (keepRows) setRefreshing(true);
    else setStatus('loading');
    setError('');
    try {
      const result = await fetchAdvisingStudents({}, { signal });
      setStudents(result.students);
      setTotal(result.total);
      setLastLoaded(new Date());
      setStatus('ready');
      if (successMessage) setToast(successMessage);
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (keepRows) {
        setToast('');
        setError(err.message);
      } else {
        setError(err.message);
        setStatus('error');
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load({ signal: controller.signal });
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    advisorsApi
      .list({ signal: controller.signal })
      .then((list) => setAdvisors({ status: 'ready', list: Array.isArray(list) ? list : [] }))
      .catch((err) => {
        if (err.name !== 'AbortError') setAdvisors({ status: 'error', list: [] });
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!hasFilters) {
      setMatches(NO_MATCHES);
      return undefined;
    }
    const controller = new AbortController();
    setMatches((current) => ({ ...current, status: 'loading', error: '' }));
    fetchAdvisingStudents(filters, { signal: controller.signal })
      .then((result) => setMatches({ status: 'ready', students: result.students, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setMatches({ status: 'error', students: [], error: err.message });
      });
    return () => controller.abort();
  }, [filters, hasFilters, matchesKey]);

  const updateFilter = useCallback(
    (name, value) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value) next.set(name, value);
          else next.delete(name);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  useEffect(() => {
    const typed = searchText.trim();
    if (typed === filters.search) return undefined;
    const timer = setTimeout(() => updateFilter('search', typed), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, filters.search, updateFilter]);

  const clearFilters = useCallback(() => {
    setSearchText('');
    setSearchParams({}, { replace: true });
  }, [setSearchParams]);

  const refresh = () => {
    if (status !== 'ready') {
      load({ successMessage: 'Advising students loaded.' });
      return;
    }
    load({ keepRows: true, successMessage: 'List refreshed. Showing the latest workflow statuses.' });
    if (hasFilters) setMatchesKey((key) => key + 1);
  };

  const otherAdvisors = useMemo(() => advisors.list.filter((advisor) => advisor.id !== myId), [advisors.list, myId]);
  const advisorValue = filters.advisor && filters.advisor === myId ? ADVISOR_ME : filters.advisor;
  const advisorIsListed =
    !advisorValue ||
    advisorValue === ADVISOR_ME ||
    advisorValue === ADVISOR_NONE ||
    otherAdvisors.some((advisor) => advisor.id === advisorValue);

  const activeFilters = useMemo(() => {
    const chips = [];
    if (filters.search) chips.push({ key: 'search', text: `Search: ${filters.search}` });
    if (advisorValue) {
      const name =
        advisorValue === ADVISOR_ME
          ? 'My assigned students'
          : advisorValue === ADVISOR_NONE
            ? 'No advisor assigned'
            : otherAdvisors.find((advisor) => advisor.id === advisorValue)?.fullName || 'Selected advisor';
      chips.push({ key: 'advisor', text: `Advisor: ${name}` });
    }
    ADVISING_FILTER_FIELDS.forEach((field) => {
      if (filters[field.key]) chips.push({ key: field.key, text: `${field.chip}: ${filters[field.key]}` });
    });
    return chips;
  }, [filters, advisorValue, otherAdvisors]);

  const visibleStudents = hasFilters ? matches.students : students;

  const sortedStudents = useMemo(() => {
    const pick = SORTERS[sort.sortBy];
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return [...visibleStudents].sort((a, b) => {
      const first = pick(a);
      const second = pick(b);
      if (first > second) return factor;
      if (first < second) return -factor;
      return 0;
    });
  }, [visibleStudents, sort]);

  const counts = useMemo(
    () => ({
      total,
      mine: students.filter((student) => myId && student.assignedAdvisor?.id === myId).length,
      waitingOnAdvisor: students.filter((student) => splitBlockingStep(student.blockingStep).who === 'Advisor').length,
      processed: students.filter((student) => student.workflowStatus === 'Processed').length
    }),
    [students, total, myId]
  );

  const changeSort = (field) =>
    setSort((current) =>
      current.sortBy === field
        ? { sortBy: field, sortDir: current.sortDir === 'asc' ? 'desc' : 'asc' }
        : { sortBy: field, sortDir: field === 'lastUpdate' ? 'desc' : 'asc' }
    );

  const closeToast = useCallback(() => setToast(''), []);

  const columns = useMemo(
    () => [
      {
        key: 'student',
        header: 'Student',
        width: 'minmax(0, 1.3fr)',
        sortKey: 'fullName',
        render: (student) => {
          const [emailUser, emailDomain] = splitEmail(student.gucEmail);
          return (
            <>
              <b style={{ fontWeight: 400 }}>{student.fullName}</b>
              <span className="sub">{student.studentId}</span>
              <span className="sub">
                {emailUser}
                <wbr />
                {emailDomain}
              </span>
            </>
          );
        }
      },
      {
        key: 'program',
        header: 'Program',
        width: '100px',
        render: (student) => (
          <>
            {student.major}
            <span className="sub">Semester {student.currentSemester}</span>
          </>
        )
      },
      {
        key: 'advisor',
        header: 'Assigned advisor',
        width: '170px',
        sortKey: 'advisor',
        render: (student) => (
          <span className="col" style={{ gap: 6, alignItems: 'flex-start' }}>
            {student.assignedAdvisor?.fullName || <span className="mut">Not assigned</span>}
            {Boolean(myId) && student.assignedAdvisor?.id === myId && <span className="chip ink">You</span>}
          </span>
        )
      },
      { key: 'advisingReason', header: 'Advising reason', width: '146px' },
      {
        key: 'workflow',
        header: 'Workflow status · blocking step',
        width: 'minmax(0, 1.5fr)',
        sortKey: 'workflowStatus',
        render: (student) => {
          const step = splitBlockingStep(student.blockingStep);
          const pending = [...new Set(Array.isArray(student.pendingRequestTypes) ? student.pendingRequestTypes : [])];
          return (
            <span className="col" style={{ gap: 8, alignItems: 'flex-start' }}>
              <span className={`${statusChipClass(student.workflowStatus)} advising-status`}>{student.workflowStatus}</span>
              <span className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                {step.who && <span className={`chip plain advising-who ${BLOCKER_TONES[step.who]}`}>{step.who}</span>}
                <span className={`advising-step ${step.who ? '' : 'mut'}`}>{step.action}</span>
              </span>
              {pending.length > 0 && (
                <span className="row wrap advising-pending">
                  <span className="mut">Pending:</span>
                  {pending.map((type) => (
                    <span key={type} className="chip amber">
                      {type}
                    </span>
                  ))}
                </span>
              )}
            </span>
          );
        }
      },
      {
        key: 'lastUpdate',
        header: 'Last update',
        width: '150px',
        sortKey: 'lastUpdate',
        render: (student) =>
          student.lastUpdate ? (
            <>
              {formatRelative(student.lastUpdate)}
              <span className="sub">{formatDateTime(student.lastUpdate)}</span>
            </>
          ) : (
            <span className="mut">No activity yet</span>
          )
      }
    ],
    [myId]
  );

  const isReady = status === 'ready';
  const hasStudents = isReady && students.length > 0;
  const matchesFailed = hasFilters && matches.status === 'error';
  const matchesLoading = hasFilters && (matches.status === 'loading' || matches.status === 'idle');
  const showTable = hasStudents && !matchesFailed;
  const show = (value) => (isReady ? value : '–');

  const footerText = () => {
    if (status === 'loading' || (isReady && matchesLoading)) return 'Loading…';
    if (!isReady || matchesFailed) return 'Showing 0 advising students';
    return `Showing ${sortedStudents.length} of ${total} advising students`;
  };

  const footer = (
    <>
      <span aria-live="polite">{footerText()}</span>
      <span className="sp" />
      {showTable && sortedStudents.length > 0 && (
        <span className="mut">
          Sorted by {SORT_LABELS[sort.sortBy]}, {describeSort(sort)}
        </span>
      )}
    </>
  );

  return (
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS']}
      showBack={false}
      tip="Pick any student to open their advising details. Rows marked YOU are your assigned students."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'MY STUDENTS', value: show(counts.mine) }
      ]}
    >
      <PageHead
        title="Advising students"
        subtitle="Every advising student this term, including students assigned to other advisors."
        actions={
          <>
            {lastLoaded && <span className="help">Last refreshed {formatRelative(lastLoaded).toLowerCase()}</span>}
            <button type="button" className="btn" onClick={refresh} disabled={status === 'loading' || refreshing}>
              <i className="ic ic-clock" aria-hidden="true" />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </>
        }
      />

      <div className="g4">
        <div className="kpi">
          <span>Advising students</span>
          <b>{show(counts.total)}</b>
          <small>This term</small>
        </div>
        <div className="kpi">
          <span>Assigned to you</span>
          <b>{show(counts.mine)}</b>
          <small>{user?.fullName}</small>
        </div>
        <div className="kpi">
          <span>Waiting on an advisor</span>
          <b>{show(counts.waitingOnAdvisor)}</b>
          <small>Blocking step is an advisor action</small>
        </div>
        <div className="kpi">
          <span>Processed</span>
          <b>{show(counts.processed)}</b>
          <small>Schedule is final</small>
        </div>
      </div>

      {isReady && error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 6 }}>
            <b className="px">Could not refresh the list</b>
            <span>{error} The list below is from {formatRelative(lastLoaded).toLowerCase()}.</span>
          </div>
        </div>
      )}

      <Window title="Search and filters" icon="search">
        <form
          className="col"
          onSubmit={(event) => event.preventDefault()}
          role="search"
          aria-label="Search and filter advising students"
        >
          <div className="row wrap">
            <Field
              id="advising-search"
              label="Search"
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Student ID (64-12345), name or GUC email"
              autoComplete="off"
              className="advising-search"
            />
            <button type="button" className="btn" style={{ alignSelf: 'flex-end' }} onClick={clearFilters} disabled={!hasFilters && !searchText}>
              <i className="ic ic-x" aria-hidden="true" />
              Clear filters
            </button>
          </div>

          <div className="advising-filter-grid">
            <Field
              id="advising-filter-advisor"
              label="Assigned advisor"
              as="select"
              value={advisorValue}
              onChange={(event) => updateFilter('advisor', event.target.value)}
            >
              <option value="">All advisors</option>
              <option value={ADVISOR_ME}>My assigned students</option>
              <option value={ADVISOR_NONE}>No advisor assigned</option>
              {!advisorIsListed && <option value={advisorValue}>Selected advisor</option>}
              {otherAdvisors.map((advisor) => (
                <option key={advisor.id} value={advisor.id}>
                  {advisor.fullName}
                  {advisor.inAdvisingSystem ? '' : ' (not in the system)'}
                </option>
              ))}
            </Field>
            {ADVISING_FILTER_FIELDS.map((field) => (
              <Field
                key={field.key}
                id={`advising-filter-${field.key}`}
                label={field.label}
                as="select"
                value={filters[field.key]}
                onChange={(event) => updateFilter(field.key, event.target.value)}
              >
                <option value="">{field.all}</option>
                {field.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Field>
            ))}
          </div>
          {advisors.status === 'error' && (
            <span className="help">The advisor list could not be loaded. Reload the page to pick another advisor.</span>
          )}
        </form>
      </Window>

      <Window title="ADVISING_STUDENTS.DB" icon="list" bodyClassName={null} footer={footer}>
        {status === 'loading' && (
          <div className="win-b col advising-state" style={{ alignItems: 'center' }} role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading advising students
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
            <span className="mut">Reading this term's advising records.</span>
          </div>
        )}

        {status === 'error' && (
          <div className="win-b col advising-state">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not load advising students</b>
                <span>{error}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn pri" onClick={() => load({ successMessage: 'Advising students loaded.' })}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        )}

        {isReady && students.length === 0 && (
          <div className="win-b col advising-state" style={{ alignItems: 'center', textAlign: 'center' }}>
            <Floppy size={96} />
            <b className="px" style={{ fontSize: 13 }}>No advising students yet</b>
            <span style={{ maxWidth: 520 }}>
              No students are marked as advising students this term. Once the coordinator assigns them, they will appear here.
            </span>
          </div>
        )}

        {hasStudents && hasFilters && (
          <div className="row wrap advising-active" aria-label="Active filters">
            <span className="lbl">Active:</span>
            {activeFilters.map((chip) => (
              <span key={chip.key} className="chip blue plain">
                {chip.text}
              </span>
            ))}
          </div>
        )}

        {hasStudents && matchesFailed && (
          <div className="win-b col advising-state">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not load the results</b>
                <span>{matches.error}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn pri" onClick={() => setMatchesKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
              <button type="button" className="btn" onClick={clearFilters}>
                <i className="ic ic-x" aria-hidden="true" />
                Clear filters
              </button>
            </div>
          </div>
        )}

        {showTable && (
          <DataTable
            label="Advising students"
            className="advising-table"
            columns={columns}
            rows={sortedStudents}
            getRowKey={(student) => student.id}
            onRowClick={(student) => navigate(`/advisor/students/${student.id}`)}
            getRowLabel={(student) => `Open advising details for ${student.fullName}`}
            sort={sort}
            onSort={changeSort}
            loading={refreshing || matchesLoading}
            emptyTitle="No matches"
            emptyMessage={
              <>
                No advising student matches this search and these filters. Try clearing a filter or checking the spelling of your
                search.
                <span className="advising-empty-action">
                  <button type="button" className="btn sm" onClick={clearFilters}>
                    <i className="ic ic-x" aria-hidden="true" />
                    Clear filters
                  </button>
                </span>
              </>
            }
          />
        )}
      </Window>

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}