import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import IndexCard from '../../components/paper/IndexCard.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { coursesApi } from '../../services/coursesApi.js';
import { formatDate } from '../../utils/formatDate.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { TYPE_STYLE, hoursLabel, readCatalogueView, requiredBy, saveCatalogueView } from '../../utils/courses.js';
import './CourseDetailsPage.css';

const codeList = (courses = []) => courses.map((c) => c.courseCode).join(', ');

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-8">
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

function CourseLinks({ courses, empty }) {
  if (!courses.length) return empty;
  return (
    <span className="ic-links">
      {courses.map((c) => (
        <Link key={c._id} className="ic-l" to={`/admin/courses/${c._id}`}>
          {c.courseCode} · {c.courseName} →
        </Link>
      ))}
    </span>
  );
}

const cardNumber = (code) => {
  const digits = String(code || '').replace(/\D/g, '');
  return digits ? `No. ${digits.padStart(4, '0')}` : undefined;
};

export default function CourseDetailsPage() {
  const { courseId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const listPath = `/admin/courses${readCatalogueView().search || ''}`;

  const [course, setCourse] = useState({ status: 'loading', data: null, error: '' });
  const [catalogue, setCatalogue] = useState({ status: 'loading', data: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [toast, setToast] = useState('');
  const [usage, setUsage] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setUsage(null);
    coursesApi
      .usage(courseId, { signal: controller.signal })
      .then(setUsage)
      .catch(() => {});
    return () => controller.abort();
  }, [courseId, reloadKey]);

  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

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
  const deleteReason = usage
    ? usage.canDelete
      ? ''
      : cleanMessage(usage.reason || 'Something still uses this course.')
    : dependents.length > 0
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
      help="Open a prerequisite to see that course. Edit or delete this course at the bottom."
    >
      <PageHead
        title={data?.courseCode || 'Course details'}
        chip={data && <span className="chip blue">{TYPE_STYLE[data.courseType]?.label || data.courseType}</span>}
        subtitle={
          data ? `In the catalogue since ${formatDate(data.createdAt)}` : course.status === 'error' ? 'This course could not be opened.' : 'Loading the course…'
        }
        actions={
          data && (
            <>
              <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => setConfirming(true)} disabled={Boolean(deleteReason)}>
                Delete…
              </button>
              <Link className="btn pri" to={`/admin/courses/${data._id}/edit`}>
                Edit course →
              </Link>
            </>
          )
        }
        box={
          data &&
          deleteReason && (
            <span className="why">
              <i className="ic ic-warn" aria-hidden="true" />
              {deleteReason}
            </span>
          )
        }
      />

      {course.status === 'error' && (
        <div className="col u-gap-16">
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
        <p className="px" role="status">
          Loading
          <span className="cur" />
        </p>
      )}

      {course.status === 'ready' && (
        <IndexCard
          title={data.courseCode}
          subtitle={data.courseName}
          number={cardNumber(data.courseCode)}
          tail={false}
          rows={[
            ['Credit hours', data.creditHours ?? '—'],
            ['Type', TYPE_STYLE[data.courseType]?.label || data.courseType || '—'],
            ['Faculty / major', data.facultyMajor?.length ? data.facultyMajor.join(', ') : '—'],
            ['Semester', data.recommendedSemester ? `${data.recommendedSemester} (recommended)` : '—'],
            ['Offered in', data.offeringSeason?.length ? data.offeringSeason.join(', ') : '—'],
            ['Updated', data.updatedAt ? formatDate(data.updatedAt) : '—']
          ]}
          wide={[
            ['Requires', <CourseLinks key="r" courses={data.prerequisites || []} empty="Nothing: students can take it without another course first." />],
            [
              'Required by',
              <CourseLinks
                key="b"
                courses={dependents}
                empty={catalogueReady ? 'No course needs it.' : catalogue.status === 'error' ? 'Could not be checked.' : 'Checking…'}
              />
            ]
          ]}
        />
      )}

      {confirming && data && (
        <Modal title={`Delete ${data.courseCode}?`} icon="warn" onClose={closeConfirm} busy={deleting}>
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
            <div className="col u-gap-6">
              <b className="px">What happens</b>
              <span>{data.courseCode} will be removed from the course catalogue. This cannot be undone.</span>
              <span>A course that offerings, schedules, transcripts or requests still use cannot be deleted. The system checks this first.</span>
            </div>
          </div>
          {deleteError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Could not delete the course</b>
                <span className="cd-break">{cleanMessage(deleteError)}</span>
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
