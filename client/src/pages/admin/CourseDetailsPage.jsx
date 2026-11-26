import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Confirm from '../../components/s3/Confirm.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import { coursesApi } from '../../services/coursesApi.js';
import { formatDate } from '../../utils/formatDate.js';
import { TYPE_STYLE, readCatalogueView, requiredBy, saveCatalogueView } from '../../utils/courses.js';

const codeList = (courses = []) => courses.map((c) => c.courseCode).join(', ');

function CourseRows({ courses }) {
  return (
    <div className="cd-list">
      {courses.map((c) => (
        <Link key={c._id} className="cd-link" to={`/admin/courses/${c._id}`} aria-label={`Open ${c.courseCode} ${c.courseName || ''}`.trim()}>
          <b>{c.courseCode}</b>
          <span>{c.courseName}</span>
          <span className="gobox" aria-hidden="true">
            ›
          </span>
        </Link>
      ))}
    </div>
  );
}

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
  const [why, setWhy] = useState('');
  const [toast, setToast] = useState('');
  const deleteRef = useRef(null);

  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setWhy('');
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
    setTimeout(() => deleteRef.current?.focus(), 0);
  }, []);

  const data = course.data;
  const catalogueReady = catalogue.status === 'ready';
  const dependents = data ? requiredBy(data._id, catalogue.data) : [];
  const prereqs = data?.prerequisites || [];

  /* The delete button is never greyed out: pressing it explains why it can't go ahead. */
  const askDelete = () => {
    if (dependents.length > 0) {
      setWhy(
        `Can’t delete: ${codeList(dependents)} ${dependents.length === 1 ? 'lists' : 'list'} it as a prerequisite. Edit ${
          dependents.length === 1 ? 'that course' : 'those courses'
        } first.`
      );
      return;
    }
    if (catalogue.status === 'error') {
      setWhy('Can’t delete right now: the catalogue could not be loaded to check which courses need this one.');
      return;
    }
    if (!catalogueReady) {
      setWhy('Checking which courses need this one. Try again in a moment.');
      return;
    }
    setWhy('');
    setConfirming(true);
  };

  const deleteCourse = async () => {
    if (deleting || !data) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await coursesApi.remove(data._id);
      saveCatalogueView({ search: readCatalogueView().search });
      navigate(listPath, { replace: true, state: { toast: `${data.courseCode} was deleted from the course catalogue.` } });
    } catch (err) {
      setDeleteError(`${err.message} Nothing was changed.`);
      setDeleting(false);
    }
  };

  const closeToast = useCallback(() => setToast(''), []);
  const type = data?.courseType;

  return (
    <Shell path={['ADMINISTRATOR', 'COURSE_CATALOGUE', 'COURSE_DETAILS']} backTo={listPath} help="Open a prerequisite to see that course. Edit or delete this course at the bottom.">
      <div className="s3">
        <PageHead
          title={data?.courseCode || 'Course details'}
          chip={type ? <span className={`chip ${TYPE_STYLE[type]?.chip || ''}`.trim()}>{type}</span> : undefined}
          subtitle={data ? data.courseName : undefined}
        />

        {course.status === 'error' && (
          <S3State
            mood="worried"
            action={
              <>
                <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                  Try again
                </button>
                <button type="button" className="btn" onClick={() => navigate(listPath)}>
                  Back to the catalogue
                </button>
              </>
            }
          >
            This course could not open. {course.error}
          </S3State>
        )}

        {course.status === 'loading' && (
          <p className="px" role="status">
            Loading…
          </p>
        )}

        {course.status === 'ready' && data && (
          <>
            <section className="win">
              <div className="win-t wt">
                <span className="t">Course details</span>
              </div>
              <dl className="cd-facts">
                <div>
                  <dt>Credit hours</dt>
                  <dd>{data.creditHours ?? '—'}</dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>{TYPE_STYLE[type]?.label || type || '—'}</dd>
                </div>
                <div>
                  <dt>Semester</dt>
                  <dd>{data.recommendedSemester ? `Semester ${data.recommendedSemester}` : '—'}</dd>
                </div>
                <div>
                  <dt>Faculty / major</dt>
                  <dd className="cd-chips">
                    {data.facultyMajor?.length
                      ? data.facultyMajor.map((m) => (
                          <span key={m} className="chip">
                            {m}
                          </span>
                        ))
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>Offered in</dt>
                  <dd className="cd-chips">
                    {data.offeringSeason?.length
                      ? data.offeringSeason.map((s) => (
                          <span key={s} className="chip">
                            {s}
                          </span>
                        ))
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>In the catalogue since</dt>
                  <dd>
                    {data.createdAt ? formatDate(data.createdAt) : '—'}
                    {data.updatedAt ? ` · updated ${formatDate(data.updatedAt)}` : ''}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="win">
              <div className="win-t wt">
                <span className="t">Prerequisites</span>
              </div>
              <div className="cd-pre">
                <div>
                  <h2>Requires · {prereqs.length}</h2>
                  <p>Students must pass these first.</p>
                  {prereqs.length ? <CourseRows courses={prereqs} /> : <p className="cd-none">None. Any student can take it.</p>}
                </div>
                <div>
                  <h2>Required by · {catalogueReady ? dependents.length : '…'}</h2>
                  <p>These courses list {data.courseCode} as a prerequisite.</p>
                  {!catalogueReady ? (
                    <p className="cd-none">{catalogue.status === 'error' ? 'Could not be checked.' : 'Checking…'}</p>
                  ) : dependents.length ? (
                    <CourseRows courses={dependents} />
                  ) : (
                    <p className="cd-none">No course needs it.</p>
                  )}
                </div>
              </div>
            </section>

            <div className="formbar">
              <button ref={deleteRef} type="button" className="btn out-dan" onClick={askDelete} aria-describedby={why ? 'cd-why' : undefined}>
                <i className="ic ic-x" aria-hidden="true" />
                Delete course…
              </button>
              {why && (
                <span className="why bad" id="cd-why" role="alert">
                  <i className="ic ic-warn" aria-hidden="true" />
                  {why}
                </span>
              )}
              <span className="sp" />
              <button type="button" className="btn pri" onClick={() => navigate(`/admin/courses/${data._id}/edit`)}>
                <i className="ic ic-file" aria-hidden="true" />
                Edit course
              </button>
            </div>
          </>
        )}

        {confirming && data && (
          <Confirm
            title={`Delete ${data.courseCode}?`}
            keepLabel="Keep it"
            doLabel="Delete course"
            danger
            busy={deleting}
            error={deleteError}
            onKeep={closeConfirm}
            onDo={deleteCourse}
          >
            <p>
              {data.courseCode} · {data.courseName} is removed from the catalogue.
            </p>
            <p className="mut">If an offering, schedule, transcript or request still uses it, the system refuses and nothing changes.</p>
          </Confirm>
        )}

        <Toast message={toast} onClose={closeToast} />
      </div>
    </Shell>
  );
}
