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
import { cleanMessage } from '../../utils/cleanMessage.js';
import RecordTabs, { RecordSection, recordTo } from '../../components/RecordTabs.jsx';
import { useRecordHead } from '../../components/RecordHead.jsx';
import { ScheduleHistorySection } from './ActivityHistoryPage.jsx';
import RecordsFolds from './RecordsFolds.jsx';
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
  { key: 'completed', label: 'Completed', icon: 'check', title: 'Completed courses' },
  { key: 'current', label: 'Current', icon: 'clock', title: 'Current courses' },
  { key: 'remaining', label: 'Remaining', icon: 'list', title: 'Remaining courses' }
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
        <span className="nm">{course.code || '—'}</span>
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

const STAFF_COLUMNS = {
  current: [{ ...COLUMNS.current[0], render: (course) => <CourseCell course={course} tag={course.note} /> }, hoursColumn],
  completed: COLUMNS.completed,
  remaining: [
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(0, 1fr)',
      render: (course) => (
        <span className="col history-course">
          <span>
            <span className="nm">{course.code || '—'}</span>
            <span className="sub">{course.name}</span>
          </span>
          {course.lastAttempt && <span className="sub history-miss">{course.lastAttempt}</span>}
        </span>
      )
    },
    { ...hoursColumn, width: '64px' },
    {
      key: 'prerequisites',
      header: 'Prerequisites',
      width: '140px',
      render: (course) =>
        course.prerequisites.length === 0 ? (
          <span className="mut">None</span>
        ) : (
          <span>
            {course.prerequisites.map((item, index) => (
              <span key={item.id || item.code}>
                {index > 0 && ', '}
                <span className={item.status === 'missing' ? 'history-miss' : undefined} title={PREREQUISITE_STATES[item.status].label}>
                  {item.code}
                </span>
              </span>
            ))}
          </span>
        )
    },
    {
      key: 'seasons',
      header: 'Offered',
      width: '110px',
      render: (course) => (course.seasons.length ? course.seasons.join(' · ') : <span className="mut">Not set</span>)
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
  const studentId = isStudent ? (user?.id ?? user?._id) : params.studentId;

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
        setHistory({ status: 'error', data: null, error: cleanMessage(err.message), code: err.status });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const recordHead = useRecordHead(studentId, !isStudent);
  const isReady = history.status === 'ready';
  const isLoading = history.status === 'loading';
  const data = history.data;
  const student = data?.student;
  const groups = useMemo(() => ({ completed: data?.completed || [], current: data?.current || [], remaining: data?.remaining || [] }), [data]);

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
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (key === 'completed') next.delete('view');
        else next.set('view', key);
        return next;
      },
      { replace: true }
    );
  };

  const changeSort = (key) =>
    setSort((current) =>
      current.sortBy === key ? { sortBy: key, sortDir: current.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: key, sortDir: key === 'taken' ? 'desc' : 'asc' }
    );

  const show = (value) => (isReady ? value : '–');
  const filtered = Boolean(search.trim()) || (tab === 'remaining' && Boolean(season));
  const total = groups[tab].length;
  const groupName = tabInfo.label.toLowerCase();

  const title = isStudent ? 'Academic history' : student?.fullName || 'Records';
  const transcriptTo = isStudent ? null : `${recordTo(roleKey, studentId)}/transcript`;
  const crumbs = isStudent ? viewer.path : [...viewer.path.slice(0, -1), student?.fullName || 'RECORDS'];
  const subtitle = isStudent ? 'Your completed, current and remaining courses.' : recordHead.student ? recordHead.facts : undefined;

  return (
    <Shell path={crumbs} backTo={isStudent ? (openedDirectly ? viewer.backTo : undefined) : viewer.backTo} help={viewer.tip}>
      <PageHead
        title={title}
        chip={isStudent ? undefined : recordHead.chip}
        subtitle={subtitle}
        actions={
          isStudent
            ? studentId && (
                <>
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
            : null
        }
      />
      <RecordTabs hidden={isStudent} studentId={studentId} current="records" isAdvising student={student} failedStatus={history.code}>
        {history.status === 'error' && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col history-gap">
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

        {!isStudent && isReady && <RecordsFolds data={data} columns={STAFF_COLUMNS} emptyText={EMPTY_TEXT} transcriptTo={transcriptTo} />}
        {!isStudent && isLoading && (
          <p className="px history-wait" role="status">
            Loading the academic history
            <span className="cur" />
          </p>
        )}
        {isStudent && (
          <>
            <div className="facts n5 history-facts">
              <span className="history-advisor">
                <span className="k">Advisor</span>
                <b className="v history-long">{show(student?.advisor?.fullName || 'Not assigned')}</b>
                <small className="sm">{isReady ? student?.advisor?.gucEmail : ''}</small>
              </span>
              <span>
                <span className="k">Major</span>
                <b className="v big">{show(student?.major || '—')}</b>
                <small className="sm">{isReady ? MAJOR_NAMES[student?.major] || '' : ''}</small>
              </span>
              <span>
                <span className="k">GPA</span>
                <b className="v big">{show(student?.gpa != null ? student.gpa.toFixed(2) : '—')}</b>
                <small className="sm">GUC scale, lower is better</small>
              </span>
              <span>
                <span className="k">Completed hours</span>
                <b className="v big">{show(student?.completedHours ?? '—')}</b>
                <small className="sm">Credit hours passed</small>
              </span>
              <span>
                <span className="k">Current semester</span>
                <b className="v big">{show(student?.currentSemester ?? '—')}</b>
                <small className="sm">{isReady ? data.currentTerm : ''}</small>
              </span>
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
                  <span aria-live="polite">{isLoading ? 'Loading…' : isReady ? `Showing ${shown.length} of ${total} ${groupName} courses` : 'Not loaded'}</span>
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
          </>
        )}
        {roleKey === 'coordinator' && studentId && (
          <RecordSection title="Schedule history" id="schedule-history">
            <ScheduleHistorySection studentId={studentId} studentCode={student?.studentId} />
          </RecordSection>
        )}
      </RecordTabs>
    </Shell>
  );
}
