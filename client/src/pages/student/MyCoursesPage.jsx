import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { schedulesApi } from '../../services/schedulesApi.js';
import { termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import { statusChipClass } from '../../utils/statusChips.js';
import './MyCoursesPage.css';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Normal Student "My schedule" and Advising Student "My courses". req 32: my registered courses, the credit
// hours of each and my total registered credit hours, for the current term. The server decides what a
// student may see: a normal student their assigned group's schedule (req 30), an advising student only once
// their advisor marks it Ready for Student Review.
export default function MyCoursesPage() {
  const { user } = useAuth();
  const isAdvising = user?.role === 'AdvisingStudent';
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!user?.id) return undefined;
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: '' });
    (isAdvising ? schedulesApi.advising : schedulesApi.normal)(user.id, undefined, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // 404 means there is no schedule this student may see yet; that is not an error for them.
        setView({ status: err.status === 404 ? 'none' : 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [user?.id, isAdvising, reloadKey]);

  const data = view.data;
  const courses = [...(data?.courses || [])].sort((a, b) => String(a.course?.courseCode).localeCompare(String(b.course?.courseCode)));
  const total = data?.totalCreditHours ?? courses.reduce((sum, c) => sum + (c.course?.creditHours || 0), 0);

  const columns = [
    { key: 'code', header: 'Code', width: '130px', render: (c) => c.course?.courseCode || '—' },
    { key: 'name', header: 'Course', width: 'minmax(0,2fr)', render: (c) => c.course?.courseName || '—' },
    ...(isAdvising
      ? [
          {
            key: 'kind',
            header: 'Type',
            width: '140px',
            render: (c) =>
              c.isMandatory === true ? (
                <span className="chip amber">Mandatory</span>
              ) : c.isMandatory === false ? (
                <span className="chip">Optional</span>
              ) : (
                '—'
              )
          }
        ]
      : []),
    { key: 'hours', header: 'Credit hours', width: '150px', render: (c) => c.course?.creditHours ?? '—' }
  ];

  return (
    <Shell
      path={isAdvising ? ['ADVISING_STUDENT', 'MY_COURSES'] : ['NORMAL_STUDENT', 'MY_SCHEDULE']}
      showBack={isAdvising}
      backTo={isAdvising ? '/advising/overview' : undefined}
      tip="These are the courses you are registered in this term, with their credit hours."
      keybar={[
        { label: 'TERM', value: data ? termLabel(data.academicTerm) : '–' },
        { label: 'COURSES', value: view.status === 'ready' ? `${courses.length}` : '–' },
        { label: 'CREDIT HOURS', value: view.status === 'ready' ? `${total}` : '–' }
      ]}
    >
      <PageHead
        title={isAdvising ? 'My courses' : 'My schedule'}
        subtitle={
          data
            ? `${termLabel(data.academicTerm)}${!isAdvising && data.groupNumber != null ? ` · Group ${data.groupNumber}` : ''}`
            : 'Your registered courses this term.'
        }
      />

      {view.status === 'loading' && (
        <p className="mut" role="status">
          Loading your courses…
        </p>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load your courses</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {view.status === 'none' && (
        <Window title="Registered courses" icon="book">
          <div className="empty">
            <b className="px">No courses yet</b>
            <br />
            {isAdvising
              ? 'Your schedule for this term is not ready for you yet. You will see your courses here once your advisor marks it Ready for Student Review.'
              : 'You have no schedule for this term yet. Your courses show here once the Coordinator assigns you to a study group.'}
          </div>
          {isAdvising && (
            <div style={{ marginTop: 12 }}>
              <Link className="btn" to="/advising/overview">
                See my schedule status
              </Link>
            </div>
          )}
        </Window>
      )}

      {view.status === 'ready' && (
        <>
          {isAdvising && data.status && (
            <div className={`alert ${data.isFinal ? 'ok' : 'info'}`} role="status">
              <i className={`ic ic-${data.isFinal ? 'check' : 'clock'} lg`} aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <span>
                  Status: <span className={statusChipClass(data.status)}>{data.status}</span>
                </span>
                <span>
                  {data.isFinal
                    ? 'Your schedule is processed and final.'
                    : 'This is your completed draft. It becomes final once your advisor processes it.'}
                </span>
              </div>
            </div>
          )}

          <div className="g3 mc-stats">
            <div className="win mc-stat">
              <div className="win-b">
                <span className="px">Courses</span>
                <b>{courses.length}</b>
              </div>
            </div>
            <div className="win mc-stat">
              <div className="win-b">
                <span className="px">Total credit hours</span>
                <b>{total}</b>
              </div>
            </div>
            <div className="win mc-stat">
              <div className="win-b">
                <span className="px">{isAdvising ? 'Mandatory' : 'Study group'}</span>
                <b>
                  {isAdvising
                    ? plural(courses.filter((c) => c.isMandatory === true).length, 'course', 'courses')
                    : data.groupNumber != null
                      ? `Group ${data.groupNumber}`
                      : '—'}
                </b>
              </div>
            </div>
          </div>

          <Window
            title={`Registered courses · ${termLabel(data.academicTerm)}`}
            icon="book"
            bodyClassName="win-b col"
            footer={
              <span className="mc-total">
                <span>Total registered credit hours</span>
                <b>{hoursLabel(total)}</b>
              </span>
            }
          >
            <DataTable
              label="Registered courses"
              className="mc-table"
              columns={columns}
              rows={courses}
              getRowKey={(c) => c.course?._id}
              emptyTitle="No courses"
              emptyMessage="Your schedule has no courses this term."
            />
          </Window>
        </>
      )}
    </Shell>
  );
}
