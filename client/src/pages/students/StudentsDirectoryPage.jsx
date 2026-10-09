import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import PeopleTabs from '../../components/PeopleTabs.jsx';
import Field from '../../components/ui/Field.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatRelative } from '../../utils/formatDate.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { readListView, saveListView } from '../../utils/listView.js';
import './StudentsDirectoryPage.css';

const PAGE_SIZE = 10;
// Where the list remembers its filters while a student's details page is open (see utils/listView.js).
const STUDENTS_VIEW_KEY = 'usms:students-directory-view';

// Columns for the shared DataTable. sortKey is the field the API sorts by (GET /api/users?sortBy=).
const TABLE_COLUMNS = [
  { key: 'studentId', header: 'ID', width: '104px', sortKey: 'studentId', render: (s) => s.studentId || '—' },
  {
    key: 'fullName',
    header: 'Student',
    width: 'minmax(0,1.5fr)',
    sortKey: 'fullName',
    render: (s) => (
      <>
        {s.fullName}
        <span className="sub">{s.gucEmail}</span>
      </>
    )
  },
  {
    key: 'studentType',
    header: 'Type',
    width: '124px',
    render: (s) => (
      <span className={`chip plain ${s.studentType === 'Normal' ? 'blue' : 'amber'}`} style={{ whiteSpace: 'nowrap' }}>
        {s.studentType}
      </span>
    )
  },
  {
    key: 'currentSemester',
    header: 'Major · Sem',
    width: '110px',
    sortKey: 'currentSemester',
    render: (s) => `${s.major || '—'} · S${s.currentSemester ?? '?'}`
  },
  {
    key: 'advisor',
    header: 'Advisor',
    width: 'minmax(0,1fr)',
    render: (s) => (s.assignedAdvisor ? s.assignedAdvisor.fullName : <span className="mut">—</span>)
  },
  {
    key: 'workflowStatus',
    header: 'Status',
    width: 'minmax(0,1.1fr)',
    sortKey: 'workflowStatus',
    render: (s) => <span className={statusChipClass(s.workflowStatus)}>{s.workflowStatus}</span>
  },
  {
    key: 'blockingStep',
    header: 'Blocking step',
    width: 'minmax(0,1.2fr)',
    render: (s) => (s.blockingStep === 'None' ? <span className="mut">None</span> : s.blockingStep)
  },
  { key: 'lastUpdate', header: 'Updated', width: '130px', sortKey: 'lastUpdate', render: (s) => formatRelative(s.lastUpdate) }
];

const EMPTY_FILTERS = {
  search: '',
  studentType: '',
  advisor: '',
  major: '',
  semester: '',
  standing: '',
  status: '',
  blockingStep: '',
  accountStatus: ''
};

const FILTER_LABELS = {
  studentType: 'Type',
  advisor: 'Advisor',
  major: 'Major',
  semester: 'Semester',
  standing: 'Standing',
  status: 'Status',
  blockingStep: 'Blocking step',
  accountStatus: 'Account'
};

function SelectField({ id, label, value, onChange, children }) {
  return (
    <Field id={id} label={label} as="select" value={value} onChange={(event) => onChange(event.target.value)}>
      {children}
    </Field>
  );
}

export default function StudentsDirectoryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Coming back from a student's details page: start with the filters, sort and page the list had then.
  const [saved] = useState(() => {
    const view = readListView(STUDENTS_VIEW_KEY);
    return view.lastOpened ? view : {};
  });

  const [filters, setFilters] = useState(() => ({ ...EMPTY_FILTERS, ...saved.filters }));
  const [debouncedSearch, setDebouncedSearch] = useState(() => (saved.filters?.search || '').trim());
  const [sort, setSort] = useState(() => saved.sort || { sortBy: 'fullName', sortDir: 'asc' });
  const [page, setPage] = useState(() => saved.page || 1);

  const [options, setOptions] = useState(null);
  const [list, setList] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  const isAdmin = user?.role === 'Administrator';
  const roleSegment = isAdmin ? 'ADMINISTRATOR' : 'COORDINATOR';
  const basePath = isAdmin ? '/admin/people' : '/coordinator/people';

  // Debounce the search box so we do not query on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(filters.search.trim()), 300);
    return () => clearTimeout(timer);
  }, [filters.search]);

  // Values for the filter dropdowns.
  useEffect(() => {
    const controller = new AbortController();
    studentsApi
      .filterOptions({ signal: controller.signal })
      .then(setOptions)
      .catch((err) => {
        if (err.name !== 'AbortError') setOptions(null);
      });
    return () => controller.abort();
  }, []);

  // The student list, re-fetched whenever a filter, the sort or the page changes.
  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    studentsApi
      .list(
        { ...filters, search: debouncedSearch, ...sort, page, limit: PAGE_SIZE },
        { signal: controller.signal }
      )
      .then((data) => setList({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    debouncedSearch,
    filters.studentType,
    filters.advisor,
    filters.major,
    filters.semester,
    filters.standing,
    filters.status,
    filters.blockingStep,
    filters.accountStatus,
    sort,
    page,
    reloadKey
  ]);

  // Back from a student's details page: put focus (and the scroll) on the row that was opened.
  useEffect(() => {
    if (list.status !== 'ready' || !saved.lastOpened) return;
    saveListView(STUDENTS_VIEW_KEY, {});
    const student = list.data?.students?.find((s) => s.id === saved.lastOpened);
    if (student) document.querySelector(`[aria-label="Open details for ${student.fullName}"]`)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.status]);

  const setFilter = useCallback((name, value) => {
    setFilters((prev) => ({ ...prev, [name]: value }));
    setPage(1);
  }, []);

  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setDebouncedSearch('');
    setPage(1);
  };

  const toggleSort = (field) => {
    setSort((prev) => (prev.sortBy === field ? { sortBy: field, sortDir: prev.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: field, sortDir: 'asc' }));
    setPage(1);
  };

  // Each student opens on their own details page (StudentDetailsPage).
  const openStudent = (student) => {
    saveListView(STUDENTS_VIEW_KEY, { filters, sort, page, lastOpened: student.id });
    navigate(`${basePath}/${student.id}`);
  };

  const activeFilters = useMemo(() => {
    const chips = Object.keys(FILTER_LABELS)
      .filter((key) => filters[key] !== '')
      .map((key) => {
        let shown = filters[key];
        if (key === 'studentType') shown = filters[key] === 'NormalStudent' ? 'Normal' : 'Advising';
        if (key === 'advisor') shown = filters[key] === 'unassigned' ? 'Unassigned' : options?.advisors.find((a) => a.id === filters[key])?.fullName || 'Selected';
        if (key === 'accountStatus') shown = filters[key] === 'active' ? 'Active' : 'Deactivated';
        if (key === 'semester') shown = `Semester ${filters[key]}`;
        return { key, text: `${FILTER_LABELS[key]}: ${shown}` };
      });
    if (filters.search.trim()) chips.unshift({ key: 'search', text: `Search: ${filters.search.trim()}` });
    return chips;
  }, [filters, options]);

  const hasFilters = activeFilters.length > 0;
  const students = list.data?.students || [];
  const total = list.data?.total ?? 0;
  const totalPages = list.data?.totalPages ?? 1;
  const isLoading = list.status === 'loading';

  return (
    <Shell
      path={[roleSegment, 'STUDENTS']}
      tip="Search or filter the list, then pick a student to see their details."
      keybar={[
        { label: 'STATUS', value: 'Computed from completed workflow actions' },
        { label: 'RESULTS', value: `${total} students` }
      ]}
    >
      <PageHead
        title="Students"
        subtitle="All GUC students and where they are in the scheduling workflow."
      />
      <PeopleTabs />

      <Window title="Search and filters" icon="search">
        <form
          className="col"
          onSubmit={(event) => event.preventDefault()}
          role="search"
          aria-label="Search and filter students"
        >
          <div className="row wrap students-filters">
            <Field
              id="student-search"
              label="Search"
              type="search"
              value={filters.search}
              onChange={(event) => setFilter('search', event.target.value)}
              placeholder="Student ID (64-12345), name or GUC email"
              autoComplete="off"
              className="students-search"
            />
            <button type="button" className="btn" style={{ alignSelf: 'flex-end' }} onClick={clearFilters} disabled={!hasFilters}>
              <i className="ic ic-x" aria-hidden="true" />
              Clear filters
            </button>
          </div>

          <div className="g4 students-filter-grid">
            <SelectField id="f-type" label="Student type" value={filters.studentType} onChange={(v) => setFilter('studentType', v)}>
              <option value="">All types</option>
              {(options?.studentTypes || []).map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </SelectField>
            <SelectField id="f-advisor" label="Assigned advisor" value={filters.advisor} onChange={(v) => setFilter('advisor', v)}>
              <option value="">Any advisor</option>
              <option value="unassigned">No advisor assigned</option>
              {(options?.advisors || []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName}
                  {a.inAdvisingSystem ? '' : ' (not in advising system)'}
                </option>
              ))}
            </SelectField>
            <SelectField id="f-major" label="Major" value={filters.major} onChange={(v) => setFilter('major', v)}>
              <option value="">All majors</option>
              {(options?.majors || []).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </SelectField>
            <SelectField id="f-sem" label="Current semester" value={filters.semester} onChange={(v) => setFilter('semester', v)}>
              <option value="">Any semester</option>
              {(options?.semesters || []).map((s) => (
                <option key={s} value={s}>
                  Semester {s}
                </option>
              ))}
            </SelectField>
            <SelectField id="f-standing" label="Academic standing" value={filters.standing} onChange={(v) => setFilter('standing', v)}>
              <option value="">Any standing</option>
              {(options?.standings || []).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </SelectField>
            <SelectField id="f-status" label="Workflow status" value={filters.status} onChange={(v) => setFilter('status', v)}>
              <option value="">Any status</option>
              <optgroup label="Normal students">
                {(options?.normalStatuses || []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Advising students">
                {(options?.advisingStatuses || []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </optgroup>
            </SelectField>
            <SelectField id="f-block" label="Blocking step" value={filters.blockingStep} onChange={(v) => setFilter('blockingStep', v)}>
              <option value="">Any step</option>
              {(options?.blockingSteps || []).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </SelectField>
            <SelectField id="f-account" label="Account status" value={filters.accountStatus} onChange={(v) => setFilter('accountStatus', v)}>
              <option value="">Active and deactivated</option>
              <option value="active">Active</option>
              <option value="inactive">Deactivated</option>
            </SelectField>
          </div>
          {!options && <span className="help">The filter lists could not be loaded. Reload the page to try again.</span>}
        </form>
      </Window>

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load students</b>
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
        title="Student list"
        icon="user"
        bodyClassName="win-b col"
        footer={
          <>
            <span className="mut" aria-live="polite">
              {isLoading ? 'Loading…' : `${total} ${total === 1 ? 'student' : 'students'}`}
              {list.status === 'ready' && total > 0 && ` · page ${list.data.page} of ${totalPages}`}
            </span>
            <span className="sp" />
            <button type="button" className="btn sm" disabled={page <= 1 || isLoading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <i className="ic ic-left" aria-hidden="true" />
              Previous
            </button>
            <button type="button" className="btn sm" disabled={page >= totalPages || isLoading} onClick={() => setPage((p) => p + 1)}>
              Next
              <i className="ic ic-left students-flip" aria-hidden="true" />
            </button>
          </>
        }
      >
        {hasFilters && (
          <div className="row wrap" aria-label="Active filters">
            {activeFilters.map((chip) => (
              <span key={chip.key} className="chip blue plain">
                {chip.text}
              </span>
            ))}
          </div>
        )}

        <DataTable
          label="Students"
          className="students-table"
          columns={TABLE_COLUMNS}
          rows={students}
          getRowKey={(student) => student.id}
          onRowClick={openStudent}
          getRowLabel={(student) => `Open details for ${student.fullName}`}
          sort={sort}
          onSort={toggleSort}
          loading={isLoading}
          emptyTitle="No matches"
          emptyMessage={
            hasFilters ? 'Try clearing a filter or checking the spelling of your search.' : 'There are no students in the system yet.'
          }
        />
      </Window>
    </Shell>
  );
}
