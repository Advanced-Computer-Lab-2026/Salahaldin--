import { useEffect, useMemo, useState } from 'react';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { coursesApi } from '../../services/coursesApi.js';
import {
  COURSE_TYPES,
  MAJORS,
  MAX_CREDIT_HOURS,
  MAX_NAME_LENGTH,
  MIN_CREDIT_HOURS,
  SEASONS,
  SEMESTERS,
  TYPE_STYLE,
  cleanName,
  normalizeCode,
  prerequisiteLoop,
  readCatalogueView
} from '../../utils/courses.js';
import './CourseFormPage.css';

const EMPTY_FORM = {
  courseCode: '',
  courseName: '',
  creditHours: '',
  courseType: '',
  recommendedSemester: '',
  facultyMajor: [],
  offeringSeason: [],
  prerequisites: []
};

const ERROR_ORDER = ['cf-code', 'cf-name', 'cf-hours', 'cf-type', 'cf-sem', 'cf-major-CS', 'cf-season-Winter', 'cf-prereq'];

const isWholeNumber = (value) => /^\d+$/.test(String(value).trim());
const sameSet = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

function toForm(course) {
  return {
    courseCode: course.courseCode || '',
    courseName: course.courseName || '',
    creditHours: course.creditHours != null ? String(course.creditHours) : '',
    courseType: course.courseType || '',
    recommendedSemester: course.recommendedSemester != null ? String(course.recommendedSemester) : '',
    facultyMajor: course.facultyMajor || [],
    offeringSeason: course.offeringSeason || [],
    prerequisites: (course.prerequisites || []).map((p) => p._id)
  };
}

function validate(form, { courses, courseId }) {
  const errors = {};
  const code = normalizeCode(form.courseCode);

  if (!form.courseCode.trim()) errors['cf-code'] = 'Enter the course code, for example CSEN 501.';
  else if (!code) errors['cf-code'] = 'Course code must look like CSEN 501: 2 to 8 letters, then a 3 or 4 digit number.';
  else if (courses.some((c) => c._id !== courseId && c.courseCode.toLowerCase() === code.toLowerCase())) {
    errors['cf-code'] = `${code} is already in the catalogue. Use another code, or edit that course instead.`;
  }

  const name = cleanName(form.courseName);
  if (!name) errors['cf-name'] = 'Enter the course name.';
  else if (name.length > MAX_NAME_LENGTH) errors['cf-name'] = `Course name must be at most ${MAX_NAME_LENGTH} characters (now ${name.length}).`;

  const hours = Number(form.creditHours);
  if (!isWholeNumber(form.creditHours) || hours < MIN_CREDIT_HOURS || hours > MAX_CREDIT_HOURS) {
    errors['cf-hours'] = `Credit hours must be a whole number from ${MIN_CREDIT_HOURS} to ${MAX_CREDIT_HOURS}.`;
  }

  if (!COURSE_TYPES.includes(form.courseType)) errors['cf-type'] = 'Choose the course type: core, elective or huma.';
  if (!form.recommendedSemester) errors['cf-sem'] = 'Choose the semester this course is recommended in.';
  if (form.facultyMajor.length === 0) errors['cf-major-CS'] = 'Choose at least one faculty/major that takes this course.';
  if (form.offeringSeason.length === 0) errors['cf-season-Winter'] = 'Choose at least one season this course is offered in.';

  const loop = prerequisiteLoop(courseId, code || form.courseCode.trim(), form.prerequisites, courses);
  if (loop) errors['cf-prereq'] = `This would make the prerequisites go in a circle: ${loop.join(' → ')}. Remove ${loop[1]}.`;

  return errors;
}

function changedFields(form, saved, codeOf) {
  const changes = {};
  const code = normalizeCode(form.courseCode);
  if (code !== saved.courseCode) changes.courseCode = code;
  if (cleanName(form.courseName) !== saved.courseName) changes.courseName = cleanName(form.courseName);
  if (Number(form.creditHours) !== saved.creditHours) changes.creditHours = Number(form.creditHours);
  if (form.courseType !== saved.courseType) changes.courseType = form.courseType;
  if (Number(form.recommendedSemester) !== saved.recommendedSemester) changes.recommendedSemester = Number(form.recommendedSemester);
  if (!sameSet(form.facultyMajor, saved.facultyMajor || [])) changes.facultyMajor = form.facultyMajor;
  if (!sameSet(form.offeringSeason, saved.offeringSeason || [])) changes.offeringSeason = form.offeringSeason;
  const savedPrerequisites = (saved.prerequisites || []).map((p) => p._id);
  if (!sameSet(form.prerequisites, savedPrerequisites)) changes.prerequisites = form.prerequisites.map(codeOf);
  return changes;
}

function InlineError({ text }) {
  if (!text) return null;
  return (
    <span className="msg-err">
      <i className="ic ic-warn" aria-hidden="true" />
      {text}
    </span>
  );
}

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

export default function CourseFormPage() {
  const { courseId } = useParams();
  const isEdit = Boolean(courseId);
  const navigate = useNavigate();

  const [courses, setCourses] = useState({ status: 'loading', data: [], error: '' });
  const [saved, setSaved] = useState({ status: isEdit ? 'loading' : 'idle', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState(EMPTY_FORM);
  const [pick, setPick] = useState('');
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setCourses((prev) => ({ ...prev, status: 'loading', error: '' }));
    coursesApi
      .list({ signal: controller.signal })
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setCourses({ status: 'ready', data: [...list].sort((a, b) => String(a.courseCode).localeCompare(String(b.courseCode))), error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setCourses({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    if (!isEdit) return undefined;
    const controller = new AbortController();
    setSaved((prev) => ({ ...prev, status: 'loading', error: '' }));
    coursesApi
      .detail(courseId, { signal: controller.signal })
      .then((data) => {
        setSaved({ status: 'ready', data, error: '' });
        setForm(toForm(data));
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setSaved({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [isEdit, courseId, reloadKey]);

  const context = useMemo(() => ({ courses: courses.data, courseId }), [courses.data, courseId]);

  useEffect(() => {
    if (submitted) setErrors(validate(form, context));
  }, [form, context, submitted]);

  const byId = useMemo(() => {
    const map = new Map(courses.data.map((c) => [c._id, c]));
    for (const p of saved.data?.prerequisites || []) if (!map.has(p._id)) map.set(p._id, p);
    return map;
  }, [courses.data, saved.data]);

  const code = normalizeCode(form.courseCode);
  const shownCode = code || (isEdit ? saved.data?.courseCode || '–' : 'New course');
  const changes = isEdit && saved.data ? changedFields(form, saved.data, (id) => byId.get(id)?.courseCode) : null;
  const unchanged = isEdit && changes && Object.keys(changes).length === 0;
  const listPath = `/admin/courses${readCatalogueView().search || ''}`;
  const backTo = isEdit ? `/admin/courses/${courseId}` : listPath;

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));
  const toggle = (name, value) =>
    setForm((prev) => ({
      ...prev,
      [name]: prev[name].includes(value) ? prev[name].filter((item) => item !== value) : [...prev[name], value]
    }));

  const removePrerequisite = (id) => {
    setForm((prev) => ({ ...prev, prerequisites: prev.prerequisites.filter((p) => p !== id) }));
    requestAnimationFrame(() => document.getElementById('cf-prereq')?.focus());
  };

  const showSummary = () => requestAnimationFrame(() => document.querySelector('.cf-win [aria-invalid="true"]')?.focus());

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (blocked || submitting || unchanged) return;
    const found = validate(form, context);
    setSubmitted(true);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length > 0) {
      showSummary();
      return;
    }

    const codeOf = (id) => byId.get(id)?.courseCode;
    setSubmitting(true);
    try {
      if (isEdit) {
        const updated = await coursesApi.update(courseId, changes);
        navigate(`/admin/courses/${courseId}`, { replace: true, state: { toast: `${updated?.courseCode || code} was updated.` } });
      } else {
        const created = await coursesApi.create({
          courseCode: code,
          courseName: cleanName(form.courseName),
          creditHours: Number(form.creditHours),
          courseType: form.courseType,
          facultyMajor: form.facultyMajor,
          recommendedSemester: Number(form.recommendedSemester),
          offeringSeason: form.offeringSeason,
          prerequisites: form.prerequisites.map(codeOf)
        });
        navigate(created?._id ? `/admin/courses/${created._id}` : listPath, {
          replace: true,
          state: { toast: `${created?.courseCode || code} was added to the course catalogue.` }
        });
      }
    } catch (err) {
      if (err.status === 409) setErrors((prev) => ({ ...prev, 'cf-code': err.message }));
      else setServerError(`${isEdit ? 'The changes were not saved.' : 'The course was not created.'} ${err.message}`);
      setSubmitting(false);
      showSummary();
    }
  };

  const blocked = courses.status !== 'ready' || (isEdit && saved.status !== 'ready');
  const blockedReason =
    courses.status === 'error'
      ? 'The course catalogue could not be loaded, so the course cannot be saved yet.'
      : isEdit && saved.status === 'error'
        ? 'This course could not be loaded.'
        : 'Loading the course catalogue…';
  const codeHelp = code && code !== form.courseCode.trim() ? `Will be saved as ${code}.` : '2 to 8 letters, then a 3 or 4 digit number, e.g. CSEN 501.';
  const semester = Number(form.recommendedSemester);
  const unsaved = useUnsavedChanges(form, 'this course');
  const firstError = ERROR_ORDER.map((id) => errors[id]).find(Boolean);
  const why = blocked ? blockedReason : unchanged ? 'No changes to save yet' : submitted && firstError ? firstError.replace(/\.$/, '') : '';
  const pickQuery = pick.trim().toLowerCase().replace(/\s+/g, '');
  const pickMatches = pickQuery
    ? courses.data
        .filter((c) => c._id !== courseId && !form.prerequisites.includes(c._id))
        .filter((c) => `${c.courseCode}${c.courseName}`.toLowerCase().replace(/\s+/g, '').includes(pickQuery))
        .slice(0, 6)
    : [];
  const addCourse = (id) => {
    setForm((prev) => ({ ...prev, prerequisites: [...prev.prerequisites, id] }));
    setPick('');
    requestAnimationFrame(() => document.getElementById('cf-prereq')?.focus());
  };

  const triField = (name, label, values, errorKey) => (
    <div className="field">
      <span className="cf-lbl" id={`cf-${name}-l`}>
        {label}
      </span>
      <span className="cf-tri" role="group" aria-labelledby={`cf-${name}-l`}>
        {values.map((value) => {
          const on = form[name].includes(value);
          return (
            <button
              key={value}
              id={`cf-${name === 'facultyMajor' ? 'major' : 'season'}-${value}`}
              type="button"
              className={on ? 'on' : undefined}
              aria-pressed={on}
              onClick={() => toggle(name, value)}
            >
              {on ? '✓ ' : ''}
              {value}
            </button>
          );
        })}
      </span>
      <InlineError text={errors[errorKey]} />
    </div>
  );

  return (
    <Shell
      onBack={unsaved.guard}
      path={['ADMINISTRATOR', 'COURSE_CATALOGUE', isEdit ? 'EDIT_COURSE' : 'NEW_COURSE']}
      backTo={backTo}
      help={
        isEdit ? 'Change what you need and save. Only the fields you change are sent.' : 'Fill in the course, then add its prerequisites from the catalogue.'
      }
    >
      <PageHead
        title={isEdit ? 'Edit course' : 'New course'}
        subtitle={`${isEdit ? `${saved.data?.courseCode || 'This course'} · ` : ''}a prerequisite must already be in the catalogue`}
      />

      {courses.status === 'error' && (
        <ErrorAlert title="Could not load the course catalogue" message={courses.error} onRetry={() => setReloadKey((k) => k + 1)} />
      )}

      {isEdit && saved.status === 'error' ? (
        <div className="col u-gap-16">
          <ErrorAlert title="Could not open this course" message={saved.error} onRetry={() => setReloadKey((k) => k + 1)} />
          <div>
            <Link className="btn" to={listPath}>
              Back to the catalogue
            </Link>
          </div>
        </div>
      ) : isEdit && saved.status !== 'ready' ? (
        <p className="px" role="status">
          Loading
          <span className="cur" />
        </p>
      ) : (
        <form className="win cf-win" onSubmit={handleSubmit} {...unsaved.formProps} noValidate aria-label={isEdit ? 'Edit course' : 'New course'}>
          <div className="cf-sect">
            <div className="cf-grid3">
              <Field
                id="cf-code"
                label="Course code"
                value={form.courseCode}
                onChange={(event) => setField('courseCode', event.target.value)}
                placeholder="CSEN 501"
                autoComplete="off"
                help={codeHelp}
                error={errors['cf-code']}
              />
              <Field
                id="cf-name"
                label="Course name"
                value={form.courseName}
                onChange={(event) => setField('courseName', event.target.value)}
                placeholder="Databases I"
                autoComplete="off"
                maxLength={MAX_NAME_LENGTH + 20}
                error={errors['cf-name']}
              />
              <Field
                id="cf-hours"
                label="Credit hours"
                inputMode="numeric"
                value={form.creditHours}
                onChange={(event) => setField('creditHours', event.target.value)}
                placeholder="4"
                autoComplete="off"
                help={`A whole number from ${MIN_CREDIT_HOURS} to ${MAX_CREDIT_HOURS}.`}
                error={errors['cf-hours']}
              />
            </div>
            <div className="cf-row2">
              <Field
                id="cf-type"
                label="Course type"
                as="select"
                value={form.courseType}
                onChange={(event) => setField('courseType', event.target.value)}
                error={errors['cf-type']}
              >
                <option value="">Choose…</option>
                {COURSE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_STYLE[type].label}
                  </option>
                ))}
              </Field>
              <Field
                id="cf-sem"
                label="Recommended semester"
                as="select"
                value={form.recommendedSemester}
                onChange={(event) => setField('recommendedSemester', event.target.value)}
                error={errors['cf-sem']}
              >
                <option value="">Choose…</option>
                {SEMESTERS.map((n) => (
                  <option key={n} value={String(n)}>
                    {n}
                  </option>
                ))}
              </Field>
              {triField('facultyMajor', 'Faculty / major', MAJORS, 'cf-major-CS')}
              {triField('offeringSeason', 'Offered in', SEASONS, 'cf-season-Winter')}
            </div>
            <div className="shd cf-shd">
              <h2>Prerequisites · {form.prerequisites.length}</h2>
            </div>
            <div className="cf-cdn">
              {form.prerequisites.map((id) => {
                const prereq = byId.get(id);
                const late = semester && prereq?.recommendedSemester && prereq.recommendedSemester >= semester;
                return (
                  <span key={id} className="chipx" title={prereq?.courseName}>
                    {prereq?.courseCode || 'Unknown course'}
                    {late ? ` (semester ${prereq.recommendedSemester}: check)` : ''}
                    <button type="button" aria-label={`Remove prerequisite ${prereq?.courseCode || ''}`.trim()} onClick={() => removePrerequisite(id)}>
                      ×
                    </button>
                  </span>
                );
              })}
              <span className="cf-pick">
                <span className="srchw">
                  <i className="ic ic-search" aria-hidden="true" />
                  <input
                    id="cf-prereq"
                    className="srchin"
                    type="search"
                    aria-label="Add a prerequisite: code or name"
                    placeholder="Add a prerequisite: code or name"
                    autoComplete="off"
                    value={pick}
                    disabled={courses.status !== 'ready'}
                    onChange={(event) => setPick(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        if (pickMatches[0]) addCourse(pickMatches[0]._id);
                      }
                    }}
                  />
                </span>
                {pickMatches.length > 0 && (
                  <ul className="ddm cf-opts" role="listbox" aria-label="Matching courses">
                    {pickMatches.map((c) => (
                      <li key={c._id}>
                        <button type="button" role="option" aria-selected="false" onClick={() => addCourse(c._id)}>
                          {c.courseCode} · {c.courseName}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </span>
            </div>
            <InlineError text={errors['cf-prereq']} />
          </div>
          {serverError && (
            <div className="alert cf-err" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{cleanMessage(serverError)}</span>
            </div>
          )}
          <div className="cf-foot">
            {why && <span className="mut">{why}</span>}
            <span className="sp" />
            <Link className="btn" to={backTo} onClick={unsaved.guardLink(() => navigate(backTo))}>
              Cancel
            </Link>
            <button type="submit" className="btn pri" disabled={blocked || submitting || unchanged}>
              {isEdit ? (submitting ? 'Saving…' : 'Save course') : submitting ? 'Creating…' : 'Create course'}
            </button>
          </div>
        </form>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
