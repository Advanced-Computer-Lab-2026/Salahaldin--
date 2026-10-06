import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { coursesApi } from '../../services/coursesApi.js';
import { formatDate } from '../../utils/formatDate.js';
import { TYPE_STYLE, hoursLabel, readCatalogueView, requiredBy, saveCatalogueView } from '../../utils/courses.js';
import './CourseDetailsPage.css';

const codeList = (courses = []) => courses.map((c) => c.courseCode).join(', ');

function TypeChip({ type }) {
  return <span className={`chip plain ${TYPE_STYLE[type]?.chip || ''}`.trim()}>{type || 'No type'}</span>;
}

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
        <b className="px">{title}</b>
        <span>{message}</span>
        {onRetry && (
          <div>
            <button type="button" className="btn sm" onClick={onRetry}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Prerequisite codes that open that course's own details page.
function CourseLinks({ courses, empty }) {
  if (!courses.length) return empty;
  return (
    <span className="row wrap" style={{ gap: 8 }}>
      {courses.map((c) => (
        <Link key={c._id} className="tag" to={`/admin/courses/${c._id}`} title={c.courseName} aria-label={`Open ${c.courseCode}, ${c.courseName}`}>
          {c.courseCode}
        </Link>
      ))}
    </span>
  );
}

// Admin course details page (/admin/courses/:courseId). req 19: view one catalogue course.
// Links to the edit form (req 20) and deletes the course after a confirmation (req 21).
export default function CourseDetailsPage() {
  const { courseId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Back returns to the catalogue list exactly as it was filtered.
  const listPath = `/admin/courses${readCatalogueView().search || ''}`;

  const [course, setCourse] = useState({ status: 'loading', data: null, error: '' });
  const [catalogue, setCatalogue] = useState({ status: 'loading', data: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [toast, setToast] = useState('');

  // Set by the course form after a create (req 18) or an update (req 20).
  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  // A new page starts at the top, also when a prerequisite link opens another course.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [courseId]);

  useEffect(() => {
    const controller = new AbortController();
    setCourse({ status: 'loading', data: null, error: '' });
    coursesApi
      .detail(courseId, { signal: controller.signal })
      .then((data) => setCourse({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setCourse({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [courseId, reloadKey]);

  // The catalogue, to show which courses need this one as a prerequisite.
  useEffect(() => {
    const controller = new AbortController();
    setCatalogue((prev) => ({ ...prev, status: 'loading' }));
    coursesApi
      .list({ signal: controller.signal })
      .then((data) => setCatalogue({ status: 'ready', data: Array.isArray(data) ? data : [] }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setCatalogue({ status: 'error', data: [] });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const closeConfirm = useCallback(() => {
    setConfirming(false);
    setDeleteError('');
  }, []);

  const deleteCourse = async () => {
    if (deleting || !course.data) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await coursesApi.remove(course.data._id);
      saveCatalogueView({ search: readCatalogueView().search });
      navigate(listPath, { replace: true, state: { toast: `${course.data.courseCode} was deleted from the course catalogue.` } });
    } catch (err) {
      setDeleteError(err.message);
      setDeleting(false);
    }
  };

  const closeToast = useCallback(() => setToast(''), []);

  const data = course.data;
  const catalogueReady = catalogue.status === 'ready';
  const dependents = data ? requiredBy(data._id, catalogue.data) : [];
  // Deleting a prerequisite would break the courses that need it, so say which ones before the admin tries.
  const deleteReason =
    dependents.length > 0
      ? `Cannot delete: ${codeList(dependents)} ${dependents.length === 1 ? 'lists' : 'list'} it as a prerequisite. Edit ${dependents.length === 1 ? 'that course' : 'those courses'} first.`
      : catalogue.status === 'error'
        ? 'Cannot delete right now: the catalogue could not be loaded to check which courses need this one.'
        : !catalogueReady
          ? 'Checking which courses need this one…'
          : '';

  return (
    <Shell
      path={['ADMINISTRATOR', 'COURSE_CATALOGUE', 'COURSE_DETAILS']}
      backTo={listPath}
      tip="Open a prerequisite to see that course. Edit or delete this course at the bottom."
      keybar={[
        { label: 'COURSE', value: data?.courseCode || '–' },
        { label: 'HOURS', value: data?.creditHours != null ? `${data.creditHours} hrs` : '–' },
        { label: 'PREREQUISITE OF', value: catalogueReady && data ? `${dependents.length} courses` : '–' }
      ]}
    >
      <PageHead
        title={data?.courseCode || 'Course details'}
        subtitle={data ? data.courseName : course.status === 'error' ? 'This course could not be opened.' : 'Loading the course…'}
      />

      {course.status === 'error' && (
        <div className="col" style={{ gap: 16 }}>
          <ErrorAlert title="Could not open this course" message={course.error} onRetry={() => setReloadKey((k) => k + 1)} />
          <div>
            <Link className="btn" to={listPath}>
              <i className="ic ic-left" aria-hidden="true" />
              Back to the catalogue
            </Link>
          </div>
        </div>
      )}

      {course.status === 'loading' && (
        <Window title="Course details" icon="book">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {course.status === 'ready' && (
        <Window
          title="Course details"
          icon="book"
          className="cd-win"
          footer={
            <div className="row wrap cd-actions">
              {deleteReason && <span className="help">{deleteReason}</span>}
              <span className="sp" />
              <button type="button" className="btn dan" onClick={() => setConfirming(true)} disabled={Boolean(deleteReason)}>
                <i className="ic ic-x" aria-hidden="true" />
                Delete course
              </button>
              <Link className="btn pri" to={`/admin/courses/${data._id}/edit`}>
                <i className="ic ic-file" aria-hidden="true" />
                Edit course
              </Link>
            </div>
          }
        >
          <div className="col" style={{ gap: 16 }}>
            <div className="row wrap" style={{ gap: 12 }}>
              <h2 className="h2">{data.courseCode}</h2>
              <TypeChip type={data.courseType} />
            </div>

            <dl className="dl">
              <dt>Course name</dt>
              <dd>{data.courseName}</dd>
              <dt>Credit hours</dt>
              <dd>{hoursLabel(data.creditHours)}</dd>
              <dt>Course type</dt>
              <dd>{TYPE_STYLE[data.courseType]?.label || data.courseType || '—'}</dd>
              <dt>Faculty / major</dt>
              <dd>
                {data.facultyMajor?.length ? (
                  <span className="row wrap" style={{ gap: 8 }}>
                    {data.facultyMajor.map((major) => (
                      <span key={major} className="tag">
                        {major}
                      </span>
                    ))}
                  </span>
                ) : (
                  '—'
                )}
              </dd>
              <dt>Recommended semester</dt>
              <dd>{data.recommendedSemester ? `Semester ${data.recommendedSemester}` : '—'}</dd>
              <dt>Offered in</dt>
              <dd>
                {data.offeringSeason?.length ? (
                  <span className="row wrap" style={{ gap: 8 }}>
                    {data.offeringSeason.map((season) => (
                      <span key={season} className="tag">
                        {season}
                      </span>
                    ))}
                  </span>
                ) : (
                  '—'
                )}
              </dd>
              <dt>Prerequisites</dt>
              <dd>
                <CourseLinks courses={data.prerequisites || []} empty="None. Students can take it without passing another course first." />
              </dd>
              <dt>Prerequisite of</dt>
              <dd>
                <CourseLinks
                  courses={dependents}
                  empty={catalogueReady ? 'No course needs it as a prerequisite.' : catalogue.status === 'error' ? 'Could not be checked.' : 'Checking…'}
                />
              </dd>
              <dt>Added</dt>
              <dd>{data.createdAt ? formatDate(data.createdAt) : '—'}</dd>
              <dt>Last updated</dt>
              <dd>{data.updatedAt ? formatDate(data.updatedAt) : '—'}</dd>
            </dl>
          </div>
        </Window>
      )}

      {confirming && data && (
        <Modal title="Delete course?" icon="warn" onClose={closeConfirm} busy={deleting}>
          <dl className="dl">
            <dt>Course</dt>
            <dd>{data.courseCode}</dd>
            <dt>Name</dt>
            <dd>{data.courseName}</dd>
            <dt>Credit hours</dt>
            <dd>{hoursLabel(data.creditHours)}</dd>
          </dl>
          <div className="alert warn">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>{data.courseCode} will be removed from the course catalogue. This cannot be undone.</span>
              <span>A course that offerings, schedules, transcripts or requests still use cannot be deleted. The system checks this first.</span>
            </div>
          </div>
          {deleteError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not delete the course</b>
                <span className="cd-break">{deleteError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row cd-actions">
            <button type="button" className="btn" onClick={closeConfirm} disabled={deleting} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={deleteCourse} disabled={deleting}>
              <i className="ic ic-x" aria-hidden="true" />
              {deleting ? 'Deleting…' : 'Delete course'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
