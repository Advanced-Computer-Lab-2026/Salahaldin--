import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import FilterBar, { QuickViews, ResultCaption } from '../../components/ui/FilterBar.jsx';
import StatusCell from '../../components/status/StatusCell.jsx';
import Floppy from '../../components/ui/Floppy.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { fetchAdvisingStudents } from '../../services/advisingStudentsApi.js';
import { advisorsApi } from '../../services/advisorsApi.js';
import { statusOrder } from '../../config/advisingWorkflow.js';
import { ADVISING_FILTER_FIELDS, ADVISOR_ME, ADVISOR_NONE, readAdvisingFilters } from '../../config/advisingFilters.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDay, formatTime } from '../../utils/formatDate.js';
import './AdvisingStudentsPage.css';

const SORTERS = {
  fullName: (student) => (student.fullName || '').toLowerCase(),
  advisor: (student) => (student.assignedAdvisor?.fullName || '').toLowerCase(),
  advisingReason: (student) => (student.advisingReason || '').toLowerCase(),
  workflowStatus: (student) => statusOrder(student.workflowStatus),
  lastUpdate: (student) => (student.lastUpdate ? new Date(student.lastUpdate).getTime() : 0)
};

const SEARCH_DELAY = 300;
const NO_MATCHES = { status: 'idle', students: [], error: '' };

const PAGE_SIZES = [5, 10, 25, 50];
const DEFAULT_PAGE_SIZE = 5;
const PAGE_SIZE_KEY = 'campusos.advisingStudents.pageSize';

function readPageSize() {
  try {
    const saved = Number(localStorage.getItem(PAGE_SIZE_KEY));
    return PAGE_SIZES.includes(saved) ? saved : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

function savePageSize(size) {
  try {
    localStorage.setItem(PAGE_SIZE_KEY, String(size));
  } catch {}
}

function pageNumbers(current, count) {
  const wanted = new Set([1, count, current - 1, current, current + 1]);
  const list = [];
  for (let n = 1; n <= count; n += 1) {
    if (wanted.has(n)) list.push(n);
    else if (list[list.length - 1] !== '…') list.push('…');
  }
  return list;
}

export default function AdvisingStudentsPage() {
  const { user } = useAuth();
  const myId = user?.id ?? user?._id;
  const viewer = useMemo(() => ({ id: myId, role: getRoleKey(user) }), [myId, user]);
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readAdvisingFilters(searchParams), [searchParams]);
  const hasFilters = Object.values(filters).some(Boolean);

  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [loadKey, setLoadKey] = useState(0);
  const [matches, setMatches] = useState(NO_MATCHES);
  const [matchesKey, setMatchesKey] = useState(0);
  const [advisors, setAdvisors] = useState({ status: 'loading', list: [] });
  const [searchText, setSearchText] = useState(filters.search);
  const [sort, setSort] = useState({ sortBy: 'lastUpdate', sortDir: 'desc' });
  const [pageSize, setPageSize] = useState(readPageSize);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [filters, sort, pageSize]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    fetchAdvisingStudents({}, { signal: controller.signal })
      .then((result) => {
        setStudents(result.students);
        setTotal(result.total);
        setStatus('ready');
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setError(cleanMessage(err.message));
        setStatus('error');
      });
    return () => controller.abort();
  }, [loadKey]);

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
        if (err.name !== 'AbortError') setMatches({ status: 'error', students: [], error: cleanMessage(err.message) });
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

  const otherAdvisors = useMemo(() => advisors.list.filter((advisor) => advisor.id !== myId), [advisors.list, myId]);
  const advisorValue = filters.advisor && filters.advisor === myId ? ADVISOR_ME : filters.advisor;
  const advisorIsListed =
    !advisorValue || advisorValue === ADVISOR_ME || advisorValue === ADVISOR_NONE || otherAdvisors.some((advisor) => advisor.id === advisorValue);

  const filterDefs = useMemo(() => {
    const advisorOptions = [
      { value: ADVISOR_ME, label: 'My assigned students' },
      { value: ADVISOR_NONE, label: 'No advisor' },
      ...(!advisorIsListed ? [{ value: advisorValue, label: 'Selected advisor' }] : []),
      ...otherAdvisors.map((advisor) => ({ value: advisor.id, label: advisor.inAdvisingSystem ? advisor.fullName : `${advisor.fullName} (not in the system)` }))
    ];
    const byKey = Object.fromEntries(ADVISING_FILTER_FIELDS.map((field) => [field.key, field]));
    const field = (key, inline) => ({
      key,
      label: byKey[key].label,
      inline,
      value: filters[key],
      options: byKey[key].options.map((option) => ({ value: option, label: option })),
      onChange: (value) => updateFilter(key, value)
    });
    return [
      {
        key: 'advisor',
        label: 'Advisor',
        inline: true,
        value: advisorValue,
        options: advisorOptions,
        chip: () => advisorOptions.find((o) => o.value === advisorValue)?.label || 'Selected advisor',
        onChange: (value) => updateFilter('advisor', value)
      },
      field('scheduleStatus', true),
      field('major', false),
      field('advisingReason', false),
      field('pendingRequestType', false)
    ];
  }, [filters, advisorValue, advisorIsListed, otherAdvisors, updateFilter]);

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

  const pageCount = Math.max(1, Math.ceil(sortedStudents.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const firstIndex = (currentPage - 1) * pageSize;
  const pageStudents = sortedStudents.slice(firstIndex, firstIndex + pageSize);

  const changePageSize = (size) => {
    setPageSize(size);
    savePageSize(size);
  };

  const mineCount = useMemo(() => students.filter((student) => myId && student.assignedAdvisor?.id === myId).length, [students, myId]);

  const changeSort = (field) =>
    setSort((current) =>
      current.sortBy === field
        ? { sortBy: field, sortDir: current.sortDir === 'asc' ? 'desc' : 'asc' }
        : { sortBy: field, sortDir: field === 'lastUpdate' ? 'desc' : 'asc' }
    );

  const columns = useMemo(
    () => [
      {
        key: 'student',
        header: 'Student · major',
        width: 'minmax(0, 1.5fr)',
        sortKey: 'fullName',
        render: (student) => (
          <span className="as-who">
            <span className="nm">{student.fullName}</span>
            <span className="sub">
              {[student.studentId, student.major, student.currentSemester ? `Semester ${student.currentSemester}` : null].filter(Boolean).join(' · ')}
            </span>
          </span>
        )
      },
      {
        key: 'advisor',
        header: 'Assigned advisor',
        width: '170px',
        phone: 'line',
        sortKey: 'advisor',
        render: (student) =>
          student.assignedAdvisor?.fullName ? (
            <span>
              {student.assignedAdvisor.fullName}
              {Boolean(myId) && student.assignedAdvisor.id === myId && <span className="mut"> (you)</span>}
            </span>
          ) : (
            <span className="mut">No advisor</span>
          )
      },
      { key: 'advisingReason', header: 'Advising reason', width: '150px', sortKey: 'advisingReason', phone: 'line' },
      {
        key: 'workflow',
        header: 'Status',
        width: 'minmax(0, 1.2fr)',
        sortKey: 'workflowStatus',
        // Only the status chip: the blocking-step and pending-request lines made the list too crowded.
        render: (student) => <StatusCell student={student} viewer={viewer} chipOnly />
      },
      {
        key: 'lastUpdate',
        header: 'Last update',
        width: '124px',
        phone: 'line',
        phonePrefix: 'updated',
        sortKey: 'lastUpdate',
        render: (student) =>
          student.lastUpdate ? (
            <span className="as-upd">
              {formatDay(student.lastUpdate)}
              <span className="sub">{formatTime(student.lastUpdate)}</span>
            </span>
          ) : (
            <span className="mut">No activity yet</span>
          )
      }
    ],
    [myId, viewer]
  );

  const isReady = status === 'ready';
  const hasStudents = isReady && students.length > 0;
  const matchesFailed = hasFilters && matches.status === 'error';
  const matchesLoading = hasFilters && (matches.status === 'loading' || matches.status === 'idle');
  const showTable = hasStudents && !matchesFailed;
  const mineOn = advisorValue === ADVISOR_ME;
  const quick = {
    label: 'Show',
    head: true,
    value: mineOn ? ADVISOR_ME : advisorValue ? 'other' : '',
    options: [
      { value: '', label: 'All', phone: 'All students', count: total },
      { value: ADVISOR_ME, label: 'My students', phone: 'My assigned students', count: mineCount }
    ],
    onChange: (key) => updateFilter('advisor', key)
  };

  return (
<<<<<<< HEAD
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS']}
      showBack={false}
      help="Students marked Your turn are waiting on you. Open any row to see that student. My students shows only the ones assigned to you."
    >
      <PageHead title="Advising students" actions={hasStudents && <QuickViews {...quick} only="seg" />} />
=======
    <Shell path={['ADVISOR', 'ADVISING_STUDENTS']} showBack={false} help="Open any row to see that student. My students shows only the ones assigned to you.">
      <PageHead
        title="Advising students"
        actions={
          hasStudents && (
            <QuickViews {...quick} only="seg" />
          )
        }
      />
>>>>>>> origin/main

      <Window
        label="Advising students"
        bodyClassName={null}
        className="as-win"
        footer={
          showTable && sortedStudents.length > 0 ? (
            <>
              <span className="as-show px" id="as-size-l">
                Show
              </span>
              <div className="seg as-size" role="group" aria-labelledby="as-size-l">
                {PAGE_SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    className={size === pageSize ? 'on' : undefined}
                    aria-pressed={size === pageSize}
                    onClick={() => changePageSize(size)}
                  >
                    {size}
                  </button>
                ))}
              </div>
              <span className="as-range">
                {firstIndex + 1}–{firstIndex + pageStudents.length} of {sortedStudents.length}
              </span>
              <span className="sp" />
              {pageCount > 1 && (
                <nav className="as-pager" aria-label="Pages">
                  <button type="button" className="btn sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} aria-label="Previous page">
                    <i className="ic ic-left" aria-hidden="true" />
                    Prev
                  </button>
                  {pageNumbers(currentPage, pageCount).map((n, i) =>
                    n === '…' ? (
                      <span key={`gap-${i}`} className="as-gap" aria-hidden="true">
                        …
                      </span>
                    ) : (
                      <button
                        key={n}
                        type="button"
                        className={`btn sm as-num${n === currentPage ? ' on' : ''}`}
                        aria-current={n === currentPage ? 'page' : undefined}
                        aria-label={`Page ${n}`}
                        onClick={() => setPage(n)}
                      >
                        {n}
                      </button>
                    )
                  )}
                  <button type="button" className="btn sm" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)} aria-label="Next page">
                    Next
                    <i className="ic ic-left as-flip" aria-hidden="true" />
                  </button>
                </nav>
              )}
            </>
          ) : null
        }
      >
        {hasStudents && (
          <>
            <FilterBar
              id="advising-students"
              search={{
                label: 'Search by student ID, full name or GUC email',
                placeholder: 'Search by student ID, full name or GUC email',
                value: searchText,
                onChange: setSearchText
              }}
              filters={filterDefs}
              views={quick}
              onClearAll={clearFilters}
              compact
            />
            {advisors.status === 'error' && <p className="help as-opts">The advisor list could not be loaded. Reload the page to pick another advisor.</p>}
            {showTable && (
              <ResultCaption
                loading={matchesLoading}
                shown={sortedStudents.length}
                total={total}
                noun="advising students"
                extra={pageCount > 1 ? `Page ${currentPage} of ${pageCount}` : null}
              />
            )}
          </>
        )}

        {status === 'loading' && (
          <div className="win-b as-state" role="status">
            <p className="px as-load">
              Loading advising students
              <span className="cur" />
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="win-b as-state as-fail">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col">
                <b className="px">Could not load advising students</b>
                <span>{error}</span>
              </div>
            </div>
            <button type="button" className="btn" onClick={() => setLoadKey((key) => key + 1)}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        )}

        {isReady && students.length === 0 && (
          <div className="win-b as-state as-none">
            <Floppy size={96} />
            <b className="px">No advising students yet</b>
            <span>No students are marked as advising students this term. Once the coordinator assigns them, they appear here.</span>
          </div>
        )}

        {hasStudents && matchesFailed && (
          <div className="win-b as-state as-fail">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col">
                <b className="px">Could not load the results</b>
                <span>{matches.error}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn" onClick={() => setMatchesKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
              <button type="button" className="btn" onClick={clearFilters}>
                Clear all
              </button>
            </div>
          </div>
        )}

        {showTable && (
          <DataTable
            label="Advising students"
            className="as-table"
            columns={columns}
            rows={pageStudents}
            getRowKey={(student) => student.id}
            getRowHref={(student) => `/advisor/students/${student.id}`}
            getRowLabel={(student) => `Open ${student.fullName}'s advising details`}
            sort={sort}
            onSort={changeSort}
            loading={matchesLoading}
            emptyTitle="No matches"
            emptyMessage={
              <>
                No advising student matches these filters.
                <span className="as-empty">
                  <button type="button" className="btn sm" onClick={clearFilters}>
                    Clear all
                  </button>
                </span>
              </>
            }
          />
        )}
      </Window>
    </Shell>
  );
}
