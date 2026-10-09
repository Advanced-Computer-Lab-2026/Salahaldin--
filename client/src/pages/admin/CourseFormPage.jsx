import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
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

// Summary links follow the page order.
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

// Every problem in the form, keyed by the id of the control to fix. Same rules as the server (req 18, 20).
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

// req 20 sends only what changed. codeOf turns a prerequisite id into its course code.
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

// An error that belongs to a group of controls (e.g. "choose at least one season") rather than one field.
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

// Admin course form. req 18: create a catalogue course (/admin/courses/new).
// req 20: update one (/admin/courses/:courseId/edit), sending only the fields that changed.
export default function CourseFormPage() {
  const { courseId } = useParams();
  const isEdit = Boolean(courseId);
  const navigate = useNavigate();
  const summaryRef = useRef(null);

  const [courses, setCourses] = useState({ status: 'loading', data: [], error: '' });
  const [saved, setSaved] = useState({ status: isEdit ? 'loading' : 'idle', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState(EMPTY_FORM);
  const [pick, setPick] = useState('');
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // The catalogue (req 19): the prerequisite picker and the duplicate-code check need it.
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

  // Edit mode: the course as it is saved now, to fill the form and to see what changed.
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

  // After the first submit, errors update as the admin fixes them.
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
  // Edit goes back to the course's details page; New goes back to the catalogue list as it was filtered.
  const listPath = `/admin/courses${readCatalogueView().search || ''}`;
  const backTo = isEdit ? `/admin/courses/${courseId}` : listPath;

  // Courses that can still be added as a prerequisite, grouped by recommended semester.
  const choices = useMemo(() => {
    const groups = new Map();
    courses.data
      .filter((c) => c._id !== courseId && !form.prerequisites.includes(c._id))
      .sort((a, b) => (a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99) || String(a.courseCode).localeCompare(String(b.courseCode)))
      .forEach((c) => {
        const label = c.recommendedSemester ? `Semester ${c.recommendedSemester}` : 'No semester';
        groups.set(label, [...(groups.get(label) || []), c]);
      });
    return [...groups];
  }, [courses.data, courseId, form.prerequisites]);

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));
  const toggle = (name, value) =>
    setForm((prev) => ({
      ...prev,
      [name]: prev[name].includes(value) ? prev[name].filter((item) => item !== value) : [...prev[name], value]
    }));

  const addPrerequisite = () => {
    if (!pick) return;
    setForm((prev) => ({ ...prev, prerequisites: [...prev.prerequisites, pick] }));
    setPick('');
  };
  const removePrerequisite = (id) => {
    setForm((prev) => ({ ...prev, prerequisites: prev.prerequisites.filter((p) => p !== id) }));
    requestAnimationFrame(() => document.getElementById('cf-prereq')?.focus());
  };

  const showSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());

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
        // replace: Back from the details page must not reopen this form.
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
      // 409 = the code is taken (someone added it after this page loaded): show it on the code field.
      if (err.status === 409) setErrors((prev) => ({ ...prev, 'cf-code': err.message }));
      else setServerError(`${isEdit ? 'The changes were not saved.' : 'The course was not created.'} ${err.message}`);
      setSubmitting(false);
      showSummary();
    }
  };

  const summaryItems = ERROR_ORDER.filter((id) => errors[id]).map((id) => ({ id, text: errors[id] }));

  const blocked = courses.status !== 'ready' || (isEdit && saved.status !== 'ready');
  const blockedReason =
    courses.status === 'error'
      ? 'The course catalogue could not be loaded, so the course cannot be saved yet.'
      : isEdit && saved.status === 'error'
        ? 'This course could not be loaded.'
        : 'Loading the course catalogue…';
  const codeHelp =
    code && code !== form.courseCode.trim()
      ? `Will be saved as ${code}.`
      : '2 to 8 letters, then a 3 or 4 digit number, e.g. CSEN 501.';
  const semester = Number(form.recommendedSemester);
  const unsaved = useUnsavedChanges(form, 'this course');
  return (
    <Shell
      onBack={unsaved.guard}
      path={['ADMINISTRATOR', 'COURSE_CATALOGUE', isEdit ? 'EDIT_COURSE' : 'NEW_COURSE']}
      backTo={backTo}
      tip={
        isEdit
          ? 'Change what you need and save. Only the fields you change are sent.'
          : 'Fill in the course, then add its prerequisites from the catalogue.'
      }
      keybar={[
        { label: 'COURSE', value: shownCode },
        { label: 'HOURS', value: isWholeNumber(form.creditHours) ? `${Number(form.creditHours)} hrs` : '–' },
        { label: 'PREREQUISITES', value: `${form.prerequisites.length}` }
      ]}
    >
      <PageHead
        title={isEdit ? 'Edit course' : 'New course'}
        subtitle={
          isEdit
            ? `Update the catalogue details of ${saved.data?.courseCode || 'this course'}.`
            : 'Add a course to the catalogue, with its credit hours, majors, seasons and prerequisites.'
        }
      />

      {courses.status === 'error' && (
        <ErrorAlert title="Could not load the course catalogue" message={courses.error} onRetry={() => setReloadKey((k) => k + 1)} />
      )}

      {isEdit && saved.status === 'error' ? (
        <div className="col" style={{ gap: 16 }}>
          <ErrorAlert title="Could not open this course" message={saved.error} onRetry={() => setReloadKey((k) => k + 1)} />
          <div>
            <Link className="btn" to={listPath}>
              <i className="ic ic-left" aria-hidden="true" />
              Back to the catalogue
            </Link>
          </div>
        </div>
      ) : isEdit && saved.status !== 'ready' ? (
        <Window title="Course" icon="book">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      ) : (
        <form className="col cf-form" onSubmit={handleSubmit} {...unsaved.formProps} noValidate aria-label={isEdit ? 'Edit course' : 'New course'}>
          <ErrorSummary ref={summaryRef} fieldErrors={summaryItems} messages={[serverError]} />

          <Window title="Course" icon="book">
            <div className="col" style={{ gap: 16 }}>
              <div className="g2 cf-grid">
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
              </div>

              <div className="g3 cf-grid">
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
                <Field
                  id="cf-type"
                  label="Course type"
                  as="select"
                  value={form.courseType}
                  onChange={(event) => setField('courseType', event.target.value)}
                  help="Electives are courses of type Elective."
                  error={errors['cf-type']}
                >
                  <option value="">Choose a type</option>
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
                  <option value="">Choose a semester</option>
                  {SEMESTERS.map((s) => (
                    <option key={s} value={String(s)}>
                      Semester {s}
                    </option>
                  ))}
                </Field>
              </div>

              <div className="g2 cf-grid">
                <fieldset className={`cf-fieldset ${errors['cf-major-CS'] ? 'err' : ''}`.trim()}>
                  <legend className="px">Faculty / major</legend>
                  <span className="help">Which majors take this course. Choose one or both.</span>
                  <div className="row wrap cf-checks">
                    {MAJORS.map((major) => (
                      <Checkbox
                        key={major}
                        id={`cf-major-${major}`}
                        checked={form.facultyMajor.includes(major)}
                        onChange={() => toggle('facultyMajor', major)}
                      >
                        {major}
                      </Checkbox>
                    ))}
                  </div>
                  <InlineError text={errors['cf-major-CS']} />
                </fieldset>

                <fieldset className={`cf-fieldset ${errors['cf-season-Winter'] ? 'err' : ''}`.trim()}>
                  <legend className="px">Offered in</legend>
                  <span className="help">The terms in which this course can be offered.</span>
                  <div className="row wrap cf-checks">
                    {SEASONS.map((season) => (
                      <Checkbox
                        key={season}
                        id={`cf-season-${season}`}
                        checked={form.offeringSeason.includes(season)}
                        onChange={() => toggle('offeringSeason', season)}
                      >
                        {season}
                      </Checkbox>
                    ))}
                  </div>
                  <InlineError text={errors['cf-season-Winter']} />
                </fieldset>
              </div>
            </div>
          </Window>

          <Window
            title={`Prerequisites (${form.prerequisites.length})`}
            icon="list"
            bodyClassName="win-b col"
            footer={<span className="mut">A prerequisite must already be in the catalogue. Add missing courses first.</span>}
          >
            <div className="row wrap cf-pick">
              <Field
                id="cf-prereq"
                label="Add a prerequisite"
                as="select"
                value={pick}
                onChange={(event) => setPick(event.target.value)}
                disabled={courses.status !== 'ready'}
                help="Choose a course, then press Add. Students must pass it before taking this course."
                error={errors['cf-prereq']}
                className="cf-pick-field"
              >
                <option value="">{courses.status === 'loading' ? 'Loading courses…' : 'Choose a course'}</option>
                {choices.map(([label, items]) => (
                  <optgroup key={label} label={label}>
                    {items.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.courseCode} · {c.courseName}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Field>
              <button type="button" className="btn cf-add" onClick={addPrerequisite} disabled={!pick}>
                <i className="ic ic-plus" aria-hidden="true" />
                Add
              </button>
            </div>

            {form.prerequisites.length === 0 ? (
              <div className="empty">
                <b className="px">No prerequisites</b>
                <br />
                Students can take this course without passing another course first.
              </div>
            ) : (
              <ul className="cf-prereqs" aria-label="Chosen prerequisites">
                {form.prerequisites.map((id) => {
                  const prereq = byId.get(id);
                  // Prevent a likely mistake: a prerequisite is normally taken in an earlier semester.
                  const late = semester && prereq?.recommendedSemester && prereq.recommendedSemester >= semester;
                  return (
                    <li key={id} className="row wrap">
                      <span className="tag">{prereq?.courseCode || 'Unknown course'}</span>
                      <span className="col cf-prereq-text">
                        <span>{prereq?.courseName}</span>
                        {late && (
                          <span className="help">
                            Check this: it is recommended in semester {prereq.recommendedSemester}, not before semester {semester}.
                          </span>
                        )}
                      </span>
                      <span className="sp" />
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => removePrerequisite(id)}
                        aria-label={`Remove prerequisite ${prereq?.courseCode || ''}`.trim()}
                      >
                        <i className="ic ic-x" aria-hidden="true" />
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Window>

          <div className="row wrap cf-actions">
            <Link className="btn" to={backTo} onClick={unsaved.guardLink(() => navigate(backTo))}>
              Cancel
            </Link>
            <span className="sp" />
            {blocked && <span className="help">{blockedReason}</span>}
            {!blocked && unchanged && <span className="help">No changes to save yet.</span>}
            <button type="submit" className="btn pri" disabled={blocked || submitting || unchanged}>
              <i className="ic ic-check" aria-hidden="true" />
              {isEdit ? (submitting ? 'Saving…' : 'Save changes') : submitting ? 'Creating…' : 'Create course'}
            </button>
          </div>
        </form>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
