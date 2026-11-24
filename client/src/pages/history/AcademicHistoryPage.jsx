import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { academicHistoryApi } from '../../services/academicHistoryApi.js';
import { MAJOR_NAMES, normalizeHistory } from '../../utils/academicHistory.js';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import './AcademicHistoryPage.css';

const VIEWERS = {
  advisingStudent: {
    path: ['ADVISING_STUDENT', 'ACADEMIC_HISTORY'],
    backTo: '/',
    transcriptTo: () => '/advising/history/transcript',
    tip: 'Red prerequisites are not passed yet. Pass them first to unlock the course.'
  },
  advisor: {
    path: ['ADVISOR', 'ADVISING_STUDENTS', 'ACADEMIC_HISTORY'],
    backTo: '/advisor/students',
    tip: 'Red prerequisites are not passed yet, so that course cannot be scheduled.'
  },
  coordinator: {
    path: ['COORDINATOR', 'PEOPLE', 'ACADEMIC_HISTORY'],
    backTo: '/coordinator/people',
    tip: 'Red prerequisites are not passed yet, so that course cannot be scheduled.'
  }
};

const TABS = [
  { key: 'completed', label: 'Completed', icon: 'check', title: 'COMPLETED_COURSES.DB' },
  { key: 'current', label: 'Current', icon: 'clock', title: 'CURRENT_COURSES.DB' },
  { key: 'remaining', label: 'Remaining', icon: 'list', title: 'REMAINING_COURSES.DB' }
];

const DEFAULT_SORT = {
  completed: { sortBy: 'taken', sortDir: 'desc' },
  current: { sortBy: 'plan', sortDir: 'asc' },
  remaining: { sortBy: 'plan', sortDir: 'asc' }
};

const SORTERS = {
  code: (course) => course.code,
  taken: (course) => course.order,
  grade: (course) => course.rank,
  plan: (course) => `${String(course.semester ?? 99).padStart(2, '0')} ${course.code}`
};

const EMPTY_TEXT = {
  completed: ['No completed courses yet', 'Courses appear here after their grades are recorded.'],
  current: ['No current courses', 'Courses appear here once a schedule is processed for this term.'],
  remaining: ['No remaining courses', 'Every course in the study plan is completed or in progress.']
};

const PREREQUISITE_STATES = {
  passed: { tone: 'green', label: 'Passed' },
  taking: { tone: 'amber', label: 'Taking now' },
  missing: { tone: 'red', label: 'Not passed yet' }
};

function CourseCell({ course, tag }) {
  return (
    <span className="col history-course">
      <span>
        <b style={{ fontWeight: 400 }}>{course.code || '—'}</b>
        <span className="sub">{course.name}</span>
      </span>
      {tag && <span className="chip red history-note">{tag}</span>}
    </span>
  );
}

const hoursColumn = { key: 'hours', header: 'Hours', width: '90px', render: (course) => course.hours ?? '—' };

const COLUMNS = {
  completed: [
    { key: 'course', header: 'Course', width: 'minmax(0, 1.6fr)', sortKey: 'code', render: (course) => <CourseCell course={course} /> },
    hoursColumn,
    { key: 'taken', header: 'Taken', width: '200px', sortKey: 'taken' },
    { key: 'grade', header: 'Grade', width: '110px', sortKey: 'grade', render: (course) => <span className="history-grade">{course.grade || '—'}</span> }
  ],
  current: [
    { key: 'course', header: 'Course', width: 'minmax(0, 1.6fr)', sortKey: 'code', render: (course) => <CourseCell course={course} /> },
    hoursColumn,
    {
      key: 'note',
      header: 'Note',
      width: 'minmax(0, 1fr)',
      render: (course) => (course.note ? <span className="chip red history-note">{course.note}</span> : <span className="mut">—</span>)
    }
  ],
  remaining: [
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(0, 1.5fr)',
      sortKey: 'code',
      render: (course) => <CourseCell course={course} tag={course.lastAttempt} />
    },
    hoursColumn,
    {
      key: 'prerequisites',
      header: 'Prerequisites',
      width: 'minmax(0, 1.3fr)',
      render: (course) =>
        course.prerequisites.length === 0 ? (
          <span className="mut">None</span>
        ) : (
          <span className="row history-tags">
            {course.prerequisites.map((item) => {
              const state = PREREQUISITE_STATES[item.status];
              return (
                <span key={item.id || item.code} className={`chip ${state.tone}`} title={state.label}>
                  {item.code}
                  <span className="history-sr">, {state.label}</span>
                </span>
              );
            })}
          </span>
        )
    },
    {
      key: 'seasons',
      header: 'Offered in',
      width: '150px',
      render: (course) =>
        course.seasons.length === 0 ? (
          <span className="mut">Not set</span>
        ) : (
          <span className="row history-tags">
            {course.seasons.map((season) => (
              <span key={season} className="tag">
                {season}
              </span>
            ))}
          </span>
        )
    }
  ]
};

const sumHours = (courses) => courses.reduce((sum, course) => sum + (course.hours || 0), 0);

export default function AcademicHistoryPage() {
  const { user } = useAuth();
  const params = useParams();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [searchParams, setSearchParams] = useSearchParams();
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisingStudent;
  const isStudent = roleKey === 'advisingStudent';
  const studentId = isStudent ? user?.id ?? user?._id : params.studentId;

  const requested = searchParams.get('view');
  const tab = TABS.some((item) => item.key === requested) ? requested : 'completed';
  const tabInfo = TABS.find((item) => item.key === tab);

  const [history, setHistory] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [season, setSeason] = useState('');
  const [sort, setSort] = useState(DEFAULT_SORT[tab]);

  useEffect(() => {
    if (!studentId) {
      setHistory({ status: 'error', data: null, error: 'This student could not be found.' });
      return undefined;
    }
    const controller = new AbortController();
    setHistory({ status: 'loading', data: null, error: '' });
    academicHistoryApi
      .get(studentId, { signal: controller.signal })
      .then((data) => setHistory({ status: 'ready', data: normalizeHistory(data), error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setHistory({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const isReady = history.status === 'ready';
  const isLoading = history.status === 'loading';
  const data = history.data;
  const student = data?.student;
  const groups = useMemo(
    () => ({ completed: data?.completed || [], current: data?.current || [], remaining: data?.remaining || [] }),
    [data]
  );

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    const pick = SORTERS[sort.sortBy] || SORTERS.plan;
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return groups[tab]
      .filter((course) => !query || `${course.code} ${course.name}`.toLowerCase().includes(query))
      .filter((course) => tab !== 'remaining' || !season || course.seasons.includes(season))
      .sort((a, b) => {
        const first = pick(a);
        const second = pick(b);
        if (first > second) return factor;
        if (first < second) return -factor;
        return a.code.localeCompare(b.code);
      });
  }, [groups, tab, search, season, sort]);

  const openTab = (key) => {
    setSearch('');
    setSeason('');
    setSort(DEFAULT_SORT[key]);
    setSearchParams(key === 'completed' ? {} : { view: key }, { replace: true });
  };

  const changeSort = (key) =>
    setSort((current) =>
      current.sortBy === key
        ? { sortBy: key, sortDir: current.sortDir === 'asc' ? 'desc' : 'asc' }
        : { sortBy: key, sortDir: key === 'taken' ? 'desc' : 'asc' }
    );

  const show = (value) => (isReady ? value : '–');
  const filtered = Boolean(search.trim()) || (tab === 'remaining' && Boolean(season));
  const total = groups[tab].length;
  const groupName = tabInfo.label.toLowerCase();

  const title = !isStudent && student?.fullName ? `Academic history · ${student.fullName}` : 'Academic history';
  const subtitle = isStudent
    ? 'Your completed, current and remaining courses.'
    : student
      ? [student.studentId, student.gucEmail].filter(Boolean).join(' · ')
      : 'Completed, current and remaining courses of an advising student.';

  return (
    <Shell
      path={viewer.path}
      backTo={openedDirectly ? viewer.backTo : undefined}
      tip={viewer.tip}
      keybar={[
        { label: 'ROLE', value: ROLE_LABELS[roleKey] },
        { label: 'STUDENT', value: student ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–' },
        {
          label: 'PROGRESS',
          value: isReady
            ? `${groups.completed.length} completed · ${groups.current.length} current · ${groups.remaining.length} remaining`
            : '–'
        }
      ]}
    >
      <PageHead
        title={title}
        subtitle={subtitle}
        actions={
          isStudent &&
          studentId && (
            <>
              {/* req 114-115: my accepted graduation plan and my exit-exam requests */}
              <Link className="btn" to="/advising/history/graduation">
                <i className="ic ic-grad" aria-hidden="true" />
                Graduation plan
              </Link>
              <Link className="btn" to={viewer.transcriptTo(studentId)}>
                <i className="ic ic-file" aria-hidden="true" />
                Transcript
              </Link>
            </>
          )
        }
      />
      {!isStudent && <StudentRecordTabs studentId={studentId} current="history" isAdvising />}
      
      {history.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the academic history</b>
            <span>{history.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="history-facts">
        <div className="kpi history-advisor">
          <span>Advisor</span>
          <b className="history-long">{show(student?.advisor?.fullName || 'Not assigned')}</b>
          <small>{isReady ? student?.advisor?.gucEmail : ''}</small>
        </div>
        <div className="kpi">
          <span>Major</span>
          <b>{show(student?.major || '—')}</b>
          <small>{isReady ? MAJOR_NAMES[student?.major] || '' : ''}</small>
        </div>
        <div className="kpi">
          <span>GPA</span>
          <b>{show(student?.gpa != null ? student.gpa.toFixed(2) : '—')}</b>
          <small>GUC scale, lower is better</small>
        </div>
        <div className="kpi">
          <span>Completed hours</span>
          <b>{show(student?.completedHours ?? '—')}</b>
          <small>Credit hours passed</small>
        </div>
        <div className="kpi">
          <span>Current semester</span>
          <b>{show(student?.currentSemester ?? '—')}</b>
          <small>{isReady ? data.currentTerm : ''}</small>
        </div>
      </div>

      <div className="tabs history-tabs" role="tablist" aria-label="Course groups">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`history-tab-${item.key}`}
            aria-selected={tab === item.key}
            aria-controls="history-panel"
            className={`tab ${tab === item.key ? 'on' : ''}`.trim()}
            onClick={() => openTab(item.key)}
          >
            <i className={`ic ic-${item.icon}`} aria-hidden="true" />
            {item.label}
            <b>{show(groups[item.key].length)}</b>
          </button>
        ))}
      </div>

      <Window
        title={tabInfo.title}
        icon="book"
        footer={
          <>
            <span aria-live="polite">
              {isLoading ? 'Loading…' : isReady ? `Showing ${shown.length} of ${total} ${groupName} courses` : 'Not loaded'}
            </span>
            <span className="sp" />
            {isReady && <span className="mut">{sumHours(groups[tab])} credit hours in this group</span>}
          </>
        }
      >
        <div className="col history-panel" role="tabpanel" id="history-panel" aria-labelledby={`history-tab-${tab}`}>
          <div className={`history-filters ${tab === 'remaining' ? '' : 'one'}`.trim()} role="search" aria-label={`Search ${groupName} courses`}>
            <Field
              id="history-search"
              label="Search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Course code (CSEN 501) or name"
              autoComplete="off"
            />
            {tab === 'remaining' && (
              <Field id="history-season" label="Offering season" as="select" value={season} onChange={(event) => setSeason(event.target.value)}>
                <option value="">All seasons</option>
                <option value="Winter">Winter</option>
                <option value="Spring">Spring</option>
                <option value="Summer">Summer</option>
              </Field>
            )}
          </div>

          {tab === 'remaining' && (
            <div className="row wrap history-legend" aria-label="Prerequisite legend">
              <span className="lbl">Prerequisites:</span>
              {Object.values(PREREQUISITE_STATES).map((state) => (
                <span key={state.label} className={`chip ${state.tone}`}>
                  {state.label}
                </span>
              ))}
            </div>
          )}

          {history.status === 'error' ? (
            <p className="mut" role="status">
              The course list is not available right now.
            </p>
          ) : (
            <DataTable
              label={`${tabInfo.label} courses`}
              className={`history-table history-${tab}`}
              columns={COLUMNS[tab]}
              rows={shown}
              getRowKey={(course) => course.key}
              sort={sort}
              onSort={changeSort}
              loading={isLoading}
              emptyTitle={filtered ? 'No matches' : EMPTY_TEXT[tab][0]}
              emptyMessage={filtered ? 'Try another course code or name, or clear the filter.' : EMPTY_TEXT[tab][1]}
            />
          )}
        </div>
      </Window>
    </Shell>
  );
}