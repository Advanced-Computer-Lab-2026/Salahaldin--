import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import SortButton from '../../components/ui/SortButton.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime, formatRelative } from '../../utils/formatDate.js';
import { useAuth } from '../../state/AuthContext.jsx';
import './StudentsDirectoryPage.css';

const COLUMNS = '104px minmax(0,1.5fr) 124px 110px minmax(0,1fr) minmax(0,1.1fr) minmax(0,1.2fr) 130px';
const PAGE_SIZE = 10;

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
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </div>
  );
}

export default function StudentsDirectoryPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('student') || '';

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState({ sortBy: 'fullName', sortDir: 'asc' });
  const [page, setPage] = useState(1);

  const [options, setOptions] = useState(null);
  const [list, setList] = useState({ status: 'loading', data: null, error: '' });
  const [detail, setDetail] = useState({ status: 'idle', data: null, error: '' });
  const detailRef = useRef(null);
  const [reloadKey, setReloadKey] = useState(0);

  const isAdmin = user?.role === 'Administrator';
  const roleSegment = isAdmin ? 'ADMINISTRATOR' : 'COORDINATOR';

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

  // The opened student's details.
  useEffect(() => {
    if (!selectedId) {
      setDetail({ status: 'idle', data: null, error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setDetail({ status: 'loading', data: null, error: '' });
    studentsApi
      .detail(selectedId, { signal: controller.signal })
      .then((data) => setDetail({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setDetail({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [selectedId, reloadKey]);

  useEffect(() => {
    if (selectedId && detailRef.current) detailRef.current.focus();
  }, [selectedId, detail.status]);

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

  const openStudent = (id) => setSearchParams({ student: id });
  const closeStudent = () => setSearchParams({});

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
      backTo="/"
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

      <Window title="Search and filters" icon="search">
        <form
          className="col"
          onSubmit={(event) => event.preventDefault()}
          role="search"
          aria-label="Search and filter students"
        >
          <div className="row wrap students-filters">
            <div className="field" style={{ flex: '1 1 320px' }}>
              <label htmlFor="student-search">Search</label>
              <input
                id="student-search"
                type="search"
                value={filters.search}
                onChange={(event) => setFilter('search', event.target.value)}
                placeholder="Student ID (64-12345), name or GUC email"
                autoComplete="off"
              />
            </div>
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
                  {a.inAdvisingSystem ? '' : ' (removed)'}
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

        <div className="tbl" role="table" aria-label="Students" aria-busy={isLoading}>
          <div className="th" role="row" style={{ gridTemplateColumns: COLUMNS }}>
            <SortButton label="ID" active={sort.sortBy === 'studentId'} direction={sort.sortDir} onClick={() => toggleSort('studentId')} />
            <SortButton label="Student" active={sort.sortBy === 'fullName'} direction={sort.sortDir} onClick={() => toggleSort('fullName')} />
            <span>Type</span>
            <SortButton label="Major · Sem" active={sort.sortBy === 'currentSemester'} direction={sort.sortDir} onClick={() => toggleSort('currentSemester')} />
            <span>Advisor</span>
            <SortButton label="Status" active={sort.sortBy === 'workflowStatus'} direction={sort.sortDir} onClick={() => toggleSort('workflowStatus')} />
            <span>Blocking step</span>
            <SortButton label="Updated" active={sort.sortBy === 'lastUpdate'} direction={sort.sortDir} onClick={() => toggleSort('lastUpdate')} />
          </div>

          {isLoading && students.length === 0 && (
            <div className="empty" role="status">
              <p className="px">
                Loading
                <span className="cur" />
              </p>
            </div>
          )}

          {students.map((student) => (
            <button
              key={student.id}
              type="button"
              role="row"
              className={`tr ${student.id === selectedId ? 'sel' : ''}`}
              style={{ gridTemplateColumns: COLUMNS }}
              onClick={() => openStudent(student.id)}
              aria-pressed={student.id === selectedId}
              aria-label={`Open details for ${student.fullName}`}
            >
              <span>{student.studentId || '—'}</span>
              <span>
                {student.fullName}
                <span className="sub">{student.gucEmail}</span>
              </span>
              <span className={`chip plain ${student.studentType === 'Normal' ? 'blue' : 'amber'}`} style={{ whiteSpace: 'nowrap' }}>{student.studentType}</span>
              <span>
                {student.major || '—'} · S{student.currentSemester ?? '?'}
              </span>
              <span>{student.assignedAdvisor ? student.assignedAdvisor.fullName : <span className="mut">—</span>}</span>
              <span>
                <span className={statusChipClass(student.workflowStatus)}>{student.workflowStatus}</span>
              </span>
              <span>{student.blockingStep === 'None' ? <span className="mut">None</span> : student.blockingStep}</span>
              <span>{formatRelative(student.lastUpdate)}</span>
            </button>
          ))}

          {list.status === 'ready' && students.length === 0 && (
            <div className="empty">
              <b className="px">No matches</b>
              <br />
              {hasFilters ? 'Try clearing a filter or checking the spelling of your search.' : 'There are no students in the system yet.'}
            </div>
          )}
        </div>
      </Window>

      {selectedId && (
        <section
          ref={detailRef}
          tabIndex={-1}
          className="win students-detail"
          aria-labelledby="student-detail-title"
        >
          <div className="win-t">
            <span className="t" id="student-detail-title">
              <i className="ic ic-user" aria-hidden="true" />
              Student details
            </span>
            <button type="button" className="btn sm" onClick={closeStudent} aria-label="Close student details">
              <i className="ic ic-x" aria-hidden="true" />
            </button>
          </div>
          <div className="win-b">
            {detail.status === 'loading' && (
              <p className="px" role="status">
                Loading
                <span className="cur" />
              </p>
            )}
            {detail.status === 'error' && (
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div className="col" style={{ gap: 8 }}>
                  <b className="px">Could not open this student</b>
                  <span>{detail.error}</span>
                </div>
              </div>
            )}
            {detail.status === 'ready' && <StudentDetail student={detail.data} />}
          </div>
        </section>
      )}
    </Shell>
  );
}

function StudentDetail({ student }) {
  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row wrap" style={{ gap: 12 }}>
        <h2 className="h2">{student.fullName}</h2>
        <span className={`chip plain ${student.studentType === 'Normal' ? 'blue' : 'amber'}`}>{student.studentType} student</span>
        <span className={`chip ${student.isActive ? 'green' : 'red'}`}>{student.isActive ? 'Active' : 'Deactivated'}</span>
      </div>

      <div className="g2">
        <div className="win in">
          <div className="win-t">
            <span className="t">Profile</span>
          </div>
          <dl className="dl win-b">
            <dt>Student ID</dt>
            <dd>{student.studentId || '—'}</dd>
            <dt>GUC email</dt>
            <dd>{student.gucEmail}</dd>
            <dt>Faculty</dt>
            <dd>{student.faculty || '—'}</dd>
            <dt>Major</dt>
            <dd>{student.major || '—'}</dd>
            <dt>Semester</dt>
            <dd>{student.currentSemester ?? '—'}</dd>
            <dt>Standing</dt>
            <dd>
              <span className={`chip ${student.academicStanding === 'Probation' ? 'red' : 'green'}`}>{student.academicStanding || '—'}</span>
            </dd>
            <dt>GPA</dt>
            <dd>{student.gpa ?? '—'}</dd>
            <dt>Completed</dt>
            <dd>{student.completedHours !== null ? `${student.completedHours} credit hours` : '—'}</dd>
          </dl>
        </div>

        <div className="win in">
          <div className="win-t">
            <span className="t">Scheduling workflow</span>
          </div>
          <dl className="dl win-b">
            <dt>Term</dt>
            <dd>{student.academicTerm || '—'}</dd>
            <dt>Status</dt>
            <dd>
              <span className={statusChipClass(student.workflowStatus)}>{student.workflowStatus}</span>
            </dd>
            <dt>Blocking step</dt>
            <dd>{student.blockingStep === 'None' ? 'Nothing is waiting' : student.blockingStep}</dd>
            <dt>Last update</dt>
            <dd>{formatDateTime(student.lastUpdate)}</dd>
            <dt>Advisor</dt>
            <dd>
              {student.assignedAdvisor ? (
                <>
                  {student.assignedAdvisor.fullName}
                  <span className="sub mut" style={{ display: 'block' }}>
                    {student.assignedAdvisor.gucEmail}
                  </span>
                </>
              ) : student.role === 'AdvisingStudent' ? (
                'No advisor assigned yet'
              ) : (
                'Not applicable'
              )}
            </dd>
            {student.advisingReason && (
              <>
                <dt>Advising reason</dt>
                <dd>{student.advisingReason}</dd>
              </>
            )}
          </dl>
        </div>
      </div>
    </div>
  );
}
