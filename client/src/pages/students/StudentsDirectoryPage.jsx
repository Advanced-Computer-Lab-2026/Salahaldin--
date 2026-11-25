import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import PeopleTabs from '../../components/PeopleTabs.jsx';
import FilterBar, { NoMatch, ResultCaption } from '../../components/ui/FilterBar.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatRelative } from '../../utils/formatDate.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { readListView, saveListView } from '../../utils/listView.js';
import './StudentsDirectoryPage.css';

const PAGE_SIZE = 10;
const STUDENTS_VIEW_KEY = 'usms:students-directory-view';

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
      <span className={`chip plain students-type ${s.studentType === 'Normal' ? 'blue' : 'amber'}`}>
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

export default function StudentsDirectoryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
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

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(filters.search.trim()), 300);
    return () => clearTimeout(timer);
  }, [filters.search]);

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

  useEffect(() => {
    if (list.status !== 'ready' || !saved.lastOpened) return;
    saveListView(STUDENTS_VIEW_KEY, {});
    const student = list.data?.students?.find((s) => s.id === saved.lastOpened);
    if (student) document.querySelector(`[aria-label="Open details for ${student.fullName}"]`)?.focus();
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

  const openStudent = (student) => {
    saveListView(STUDENTS_VIEW_KEY, { filters, sort, page, lastOpened: student.id });
    navigate(`${basePath}/${student.id}`);
  };

  const filterDefs = useMemo(() => {
    const list = (values, label = (v) => v) => (values || []).map((v) => ({ value: String(v), label: label(v) }));
    return [
      { key: 'studentType', label: 'Student type', inline: true, options: (options?.studentTypes || []).map((t) => ({ value: t.value, label: t.label })) },
      {
        key: 'status',
        label: 'Workflow status',
        inline: true,
        options: [
          ...(options?.normalStatuses || []).map((v) => ({ value: v, label: v, group: 'Normal students' })),
          ...(options?.advisingStatuses || []).map((v) => ({ value: v, label: v, group: 'Advising students' }))
        ]
      },
      {
        key: 'advisor',
        label: 'Assigned advisor',
        options: [
          { value: 'unassigned', label: 'No advisor assigned' },
          ...(options?.advisors || []).map((a) => ({ value: a.id, label: a.inAdvisingSystem ? a.fullName : `${a.fullName} (not in the system)` }))
        ]
      },
      { key: 'major', label: 'Major', options: list(options?.majors) },
      { key: 'semester', label: 'Current semester', options: list(options?.semesters, (v) => `Semester ${v}`) },
      { key: 'standing', label: 'Academic standing', options: list(options?.standings) },
      { key: 'blockingStep', label: 'Blocking step', options: list(options?.blockingSteps) },
      {
        key: 'accountStatus',
        label: 'Account status',
        options: [
          { value: 'active', label: 'Active' },
          { value: 'inactive', label: 'Deactivated' }
        ]
      }
    ].map((def) => ({ ...def, value: filters[def.key] === '' ? '' : String(filters[def.key]), onChange: (value) => setFilter(def.key, value) }));
  }, [filters, options, setFilter]);

  const hasFilters = Object.keys(EMPTY_FILTERS).some((key) => String(filters[key] ?? '').trim() !== '');
  const students = list.data?.students || [];
  const total = list.data?.total ?? 0;
  const totalPages = list.data?.totalPages ?? 1;
  const isLoading = list.status === 'loading';

  return (
    <Shell
      path={[roleSegment, 'STUDENTS']}
      help="Search or filter the list, then pick a student to see their details."
    >
      <PageHead
        title="Students"
        subtitle="All GUC students and where they are in the scheduling workflow."
      />
      <PeopleTabs />

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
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
        label="Students"
        bodyClassName={null}
        footer={
          totalPages > 1 ? (
            <>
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
          ) : null
        }
      >
        <FilterBar
          id="students"
          search={{
            label: 'Search by student ID, full name or GUC email',
            placeholder: 'Search by student ID, full name or GUC email',
            value: filters.search,
            onChange: (value) => setFilter('search', value)
          }}
          filters={filterDefs}
          onClearAll={clearFilters}
          matchText={list.status === 'ready' ? `${total} ${total === 1 ? 'student matches' : 'students match'}` : null}
        />
        {!options && <p className="help students-opts">The filter lists could not be loaded. Reload the page to try again.</p>}
        <ResultCaption
          loading={isLoading}
          shown={total}
          noun={total === 1 ? 'student' : 'students'}
          extra={list.status === 'ready' && totalPages > 1 ? `Page ${list.data.page} of ${totalPages}` : null}
        />
        {list.status === 'ready' && students.length === 0 && hasFilters ? (
          <NoMatch onClearAll={clearFilters} text="No student matches these filters." />
        ) : (
          <DataTable
            label="Students"
            className="students-table"
            columns={TABLE_COLUMNS}
            rows={students}
            getRowKey={(student) => student.id}
            onRowClick={openStudent}
            getRowLabel={(student) => `Open details for ${student.fullName}`}
            isRowOff={(student) => student.isActive === false}
            sort={sort}
            onSort={toggleSort}
            loading={isLoading}
            emptyTitle="No students yet"
            emptyMessage="There are no students in the system yet."
          />
        )}
      </Window>
    </Shell>
  );
}
