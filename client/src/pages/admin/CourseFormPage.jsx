import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Stepper from '../../components/s3/Stepper.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import { fuzzyMatch } from '../../utils/s3search.js';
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

const SECTIONS = [
  { title: 'Course', help: 'The code and name students see everywhere.', ids: ['cf-code', 'cf-name'] },
  { title: 'Credits and type', help: 'How much the course counts and where it sits in the plan.', ids: ['cf-hours', 'cf-type', 'cf-sem'] },
  { title: 'Majors and seasons', help: 'Who takes it and when it can run.', ids: ['cf-major-CS', 'cf-season-Winter'] },
  { title: 'Prerequisites', help: 'Optional. Courses students must pass first.', ids: ['cf-prereq'] }
];

const LABEL = {
  'cf-code': 'Course code',
  'cf-name': 'Course name',
  'cf-hours': 'Credit hours',
  'cf-type': 'Course type',
  'cf-sem': 'Semester',
  'cf-major-CS': 'Faculty / major',
  'cf-season-Winter': 'Offered in',
  'cf-prereq': 'Prerequisites'
};

const FIELD_OF = {
  'cf-code': 'courseCode',
  'cf-name': 'courseName',
  'cf-hours': 'creditHours',
  'cf-type': 'courseType',
  'cf-sem': 'recommendedSemester',
  'cf-major-CS': 'facultyMajor',
  'cf-season-Winter': 'offeringSeason'
};

function reasonFor(ids) {
  if (!ids.length) return '';
  return ids.length === 1 ? `Fix the ${LABEL[ids[0]].toLowerCase()} first.` : `Fix the ${ids.length} problems first.`;
}

function focusId(id) {
  setTimeout(() => document.getElementById(id)?.focus(), 0);
}

function Checks({ legend, help, name, idPrefix, options, value, onToggle, error }) {
  return (
    <fieldset className={`cf-checks${error ? ' err' : ''}`}>
      <legend>{legend}</legend>
      <span className="help">{help}</span>
      <div className="cf-ck">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <label key={o} className={`chk ck-box${on ? ' on' : ''}`}>
              <input type="checkbox" id={`${idPrefix}-${o}`} name={name} value={o} checked={on} onChange={() => onToggle(o)} />
              {o}
            </label>
          );
        })}
      </div>
      {error && (
        <span className="msg-err">
          <i className="ic ic-warn" aria-hidden="true" />
          {error}
        </span>
      )}
    </fieldset>
  );
}

export default function CourseFormPage() {
  const { courseId } = useParams();
  const isEdit = Boolean(courseId);
  const navigate = useNavigate();
  const summaryRef = useRef(null);

  const [courses, setCourses] = useState({ status: 'loading', data: [], error: '' });
  const [saved, setSaved] = useState({ status: isEdit ? 'loading' : 'idle', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState(EMPTY_FORM);
  const [query, setQuery] = useState('');
  const [tried, setTried] = useState(false);
  const [step, setStep] = useState(0);
  const [triedStep, setTriedStep] = useState({});
  const [conflict, setConflict] = useState('');
  const [blockedWhy, setBlockedWhy] = useState('');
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
  const errors = useMemo(() => {
    const found = validate(form, context);
    if (conflict && !found['cf-code']) found['cf-code'] = conflict;
    return found;
  }, [form, context, conflict]);

  const byId = useMemo(() => {
    const map = new Map(courses.data.map((c) => [c._id, c]));
    for (const p of saved.data?.prerequisites || []) if (!map.has(p._id)) map.set(p._id, p);
    return map;
  }, [courses.data, saved.data]);

  const code = normalizeCode(form.courseCode);
  const changes = isEdit && saved.data ? changedFields(form, saved.data, (id) => byId.get(id)?.courseCode) : null;
  const changeCount = changes ? Object.keys(changes).length : 0;
  const listPath = `/admin/courses${readCatalogueView().search || ''}`;
  const backTo = isEdit ? `/admin/courses/${courseId}` : listPath;
  const unsaved = useUnsavedChanges(form, 'this course');

  const suggestions = useMemo(() => {
    if (!query.trim()) return [];
    return courses.data
      .filter((c) => c._id !== courseId && !form.prerequisites.includes(c._id) && fuzzyMatch(query, `${c.courseCode} ${c.courseName}`))
      .slice(0, 6);
  }, [query, courses.data, courseId, form.prerequisites]);

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === 'courseCode') setConflict('');
  };
  const toggle = (name, value) =>
    setForm((prev) => ({
      ...prev,
      [name]: prev[name].includes(value) ? prev[name].filter((item) => item !== value) : [...prev[name], value]
    }));
  const addPrerequisite = (id) => {
    setForm((prev) => ({ ...prev, prerequisites: [...prev.prerequisites, id] }));
    setQuery('');
    focusId('cf-prereq');
  };
  const removePrerequisite = (id) => {
    setForm((prev) => ({ ...prev, prerequisites: prev.prerequisites.filter((p) => p !== id) }));
    focusId('cf-prereq');
  };

  const blocked = courses.status !== 'ready' || (isEdit && saved.status !== 'ready');
  const blockedReason =
    courses.status === 'error' ? 'The course catalogue could not be loaded, so the course cannot be saved yet.' : 'Loading the course catalogue… Try again in a moment.';

  const save = async () => {
    const codeOf = (id) => byId.get(id)?.courseCode;
    setSubmitting(true);
    setServerError('');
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
      setSubmitting(false);
      if (err.status === 409) {
        setConflict(err.message);
        if (!isEdit) setStep(0);
        focusId('cf-code');
      } else {
        setServerError(`${isEdit ? 'The changes were not saved.' : 'The course was not created.'} ${err.message}`);
        setTimeout(() => summaryRef.current?.focus(), 0);
      }
    }
  };

  const handleEditSubmit = (event) => {
    event.preventDefault();
    if (submitting) return;
    setTried(true);
    if (blocked) {
      setBlockedWhy(blockedReason);
      return;
    }
    setBlockedWhy('');
    if (changeCount === 0) return;
    const bad = SECTIONS.flatMap((s) => s.ids).filter((id) => errors[id]);
    if (bad.length) {
      focusId(bad[0]);
      return;
    }
    save();
  };

  const handleStepSubmit = (event) => {
    event.preventDefault();
    if (submitting) return;
    setTriedStep((prev) => ({ ...prev, [step]: true }));
    const bad = SECTIONS[step].ids.filter((id) => errors[id]);
    if (bad.length) {
      focusId(bad[0]);
      return;
    }
    if (step < SECTIONS.length - 1) {
      setStep(step + 1);
      focusId(SECTIONS[step + 1].ids[0]);
      return;
    }
    if (blocked) {
      setBlockedWhy(blockedReason);
      return;
    }
    setBlockedWhy('');
    save();
  };

  const codeHelp = code && code !== form.courseCode.trim() ? `Will be saved as ${code}.` : '2 to 8 letters, then a 3 or 4 digit number, e.g. CSEN 501.';

  const sectionBody = (n, show) => {
    const err = (id) => (show ? errors[id] : undefined);
    if (n === 0) {
      return (
        <div className="g2">
          <Field
            id="cf-code"
            label="Course code"
            value={form.courseCode}
            onChange={(e) => setField('courseCode', e.target.value)}
            maxLength={13}
            autoComplete="off"
            spellCheck="false"
            placeholder="e.g. CSEN 705"
            help={codeHelp}
            error={err('cf-code')}
          />
          <Field
            id="cf-name"
            label="Course name"
            value={form.courseName}
            onChange={(e) => setField('courseName', e.target.value)}
            maxLength={MAX_NAME_LENGTH + 20}
            placeholder="e.g. Cloud Systems Lab"
            help={`At most ${MAX_NAME_LENGTH} characters.`}
            error={err('cf-name')}
          />
        </div>
      );
    }
    if (n === 1) {
      return (
        <div className="g3">
          <Field
            id="cf-hours"
            label="Credit hours"
            inputMode="numeric"
            maxLength={2}
            placeholder="4"
            value={form.creditHours}
            onChange={(e) => setField('creditHours', e.target.value.replace(/\D/g, '').slice(0, 2))}
            help={`A whole number from ${MIN_CREDIT_HOURS} to ${MAX_CREDIT_HOURS}.`}
            error={err('cf-hours')}
          />
          <Field id="cf-type" label="Course type" as="select" value={form.courseType} onChange={(e) => setField('courseType', e.target.value)} help="Core, Elective or Huma (humanities)." error={err('cf-type')}>
            <option value="">Choose a type</option>
            {COURSE_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_STYLE[t]?.label || t}
              </option>
            ))}
          </Field>
          <Field
            id="cf-sem"
            label="Semester"
            as="select"
            value={form.recommendedSemester}
            onChange={(e) => setField('recommendedSemester', e.target.value)}
            help="When students usually take it, 1 to 10."
            error={err('cf-sem')}
          >
            <option value="">Choose a semester</option>
            {SEMESTERS.map((x) => (
              <option key={x} value={String(x)}>
                Semester {x}
              </option>
            ))}
          </Field>
        </div>
      );
    }
    if (n === 2) {
      return (
        <div className="g2">
          <Checks
            legend="Faculty / major"
            help="Which majors take this course. Choose one or both."
            name="facultyMajor"
            idPrefix="cf-major"
            options={MAJORS}
            value={form.facultyMajor}
            onToggle={(v) => toggle('facultyMajor', v)}
            error={err('cf-major-CS')}
          />
          <Checks
            legend="Offered in"
            help="The terms in which this course can be offered."
            name="offeringSeason"
            idPrefix="cf-season"
            options={SEASONS}
            value={form.offeringSeason}
            onToggle={(v) => toggle('offeringSeason', v)}
            error={err('cf-season-Winter')}
          />
        </div>
      );
    }
    const prereqError = err('cf-prereq');
    return (
      <div>
        <div className={`field cf-pre${prereqError ? ' err' : ''}`}>
          <label htmlFor="cf-prereq">Add a prerequisite</label>
          <div className="cf-combo">
            <input
              id="cf-prereq"
              type="text"
              role="combobox"
              aria-expanded={suggestions.length > 0}
              aria-controls="cf-prelist"
              aria-autocomplete="list"
              autoComplete="off"
              spellCheck="false"
              placeholder="Type a code or name, e.g. CSEN 301 or algorithms"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (suggestions[0]) addPrerequisite(suggestions[0]._id);
                }
                if (e.key === 'Escape') setQuery('');
              }}
            />
            {suggestions.length > 0 ? (
              <ul className="cf-sugg" id="cf-prelist" role="listbox">
                {suggestions.map((c) => (
                  <li role="option" aria-selected="false" key={c._id}>
                    <button type="button" onClick={() => addPrerequisite(c._id)}>
                      <b>{c.courseCode}</b> {c.courseName}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              query.trim() && (
                <p className="cf-nosugg" id="cf-prelist">
                  No course matches “{query.trim()}”. A prerequisite must already be in the catalogue.
                </p>
              )
            )}
          </div>
          <span className="help">Students must pass these before taking this course. A prerequisite must already be in the catalogue.</span>
          {prereqError && (
            <span className="msg-err">
              <i className="ic ic-warn" aria-hidden="true" />
              {prereqError}
            </span>
          )}
        </div>
        <div className="cf-prelist" aria-live="polite">
          {form.prerequisites.length ? (
            form.prerequisites.map((id) => {
              const c = byId.get(id) || { courseCode: id, courseName: '' };
              return (
                <div className="cf-prei" key={id}>
                  <b>{c.courseCode}</b>
                  <span>{c.courseName}</span>
                  <button type="button" className="btn sm" aria-label={`Remove ${c.courseCode}`} onClick={() => removePrerequisite(id)}>
                    <i className="ic ic-x" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              );
            })
          ) : (
            <p className="cd-none">No prerequisites. Any student can take it.</p>
          )}
        </div>
      </div>
    );
  };

  const section = (n, show, wizard) => (
    <div className="tf-sec" key={SECTIONS[n].title}>
      <div>
        {wizard && (
          <span className="wz-n">
            Step {n + 1} of {SECTIONS.length}
          </span>
        )}
        <h2>{SECTIONS[n].title}</h2>
        <p>{SECTIONS[n].help}</p>
      </div>
      {sectionBody(n, show)}
    </div>
  );

  const why = (text) =>
    text && (
      <span className="why" id="cf-why">
        <i className="ic ic-warn" aria-hidden="true" />
        {text}
      </span>
    );

  let body;
  if (isEdit && saved.status === 'error') {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        }
      >
        This course could not open. {saved.error}
      </S3State>
    );
  } else if (isEdit && saved.status === 'loading') {
    body = (
      <p className="px" role="status">
        Loading…
      </p>
    );
  } else if (isEdit) {
    const bad = tried ? SECTIONS.flatMap((s) => s.ids).filter((id) => errors[id]) : [];
    const reason = blockedWhy || (!tried ? '' : changeCount === 0 ? 'No changes to save yet.' : reasonFor(bad));
    body = (
      <>
        <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[serverError]} />
        <form className="win" id="cform" onSubmit={handleEditSubmit} {...unsaved.formProps} noValidate aria-label={`Edit ${saved.data.courseCode}`}>
          <div className="win-t wt">
            <span className="t">Course details</span>
          </div>
          {SECTIONS.map((_, n) => section(n, tried, false))}
        </form>
        <div className="formbar">
          {changeCount > 0 && (
            <span className="dirty">
              <b>{changeCount}</b>
              {changeCount === 1 ? 'change' : 'changes'} not saved
            </span>
          )}
          <span className="sp" />
          <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate(backTo))}>
            Cancel
          </button>
          {why(reason)}
          <button type="submit" form="cform" className="btn pri" aria-describedby={reason ? 'cf-why' : undefined}>
            <i className="ic ic-check" aria-hidden="true" />
            {submitting ? 'Saving…' : 'Save course'}
          </button>
        </div>
      </>
    );
  } else {
    const shown = Boolean(triedStep[step]);
    const bad = shown ? SECTIONS[step].ids.filter((id) => errors[id]) : [];
    const missing = bad.filter((id) => {
      if (id === 'cf-prereq') return false;
      const v = form[FIELD_OF[id]];
      return Array.isArray(v) ? !v.length : !String(v).trim();
    });
    const reason =
      blockedWhy || (missing.length && missing.length === bad.length ? `Fill in ${missing.map((id) => LABEL[id].toLowerCase()).join(' and ')} first.` : reasonFor(bad));
    const last = step === SECTIONS.length - 1;
    body = (
      <>
        <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[serverError]} />
        <div className="win wz">
          <div className="win-t wt">
            <span className="t">
              Step {step + 1} · {SECTIONS[step].title}
            </span>
          </div>
          <Stepper steps={SECTIONS.map((s) => s.title)} current={step} onJump={(n) => setStep(n)} />
          <form id="cform" onSubmit={handleStepSubmit} {...unsaved.formProps} noValidate aria-label="New course">
            <div className="wz-body">{section(step, shown, true)}</div>
          </form>
        </div>
        <div className="formbar">
          {step === 0 ? (
            <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate(listPath))}>
              <i className="ic ic-left" aria-hidden="true" />
              Back to catalogue
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => setStep(step - 1)}>
              <i className="ic ic-left" aria-hidden="true" />
              Back
            </button>
          )}
          <span className="sp" />
          {why(reason)}
          <button type="submit" form="cform" className="btn pri" aria-describedby={reason ? 'cf-why' : undefined}>
            {last ? (
              <>
                <i className="ic ic-check" aria-hidden="true" />
                {submitting ? 'Creating…' : 'Create course'}
              </>
            ) : (
              <>
                Next
                <i className="ic ic-fwd" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </>
    );
  }

  return (
    <Shell
      onBack={unsaved.guard}
      path={['ADMINISTRATOR', 'COURSE_CATALOGUE', isEdit ? 'EDIT_COURSE' : 'NEW_COURSE']}
      backTo={backTo}
      help={isEdit ? 'Change what you need and save. Only the fields you change are sent.' : 'Fill in the course, then add its prerequisites from the catalogue.'}
    >
      <div className="s3">
        <PageHead
          title={isEdit ? `Edit ${saved.data?.courseCode || 'course'}` : 'New course'}
          subtitle={isEdit ? 'Changes reach students only after you save.' : 'Add a course to the catalogue. Four short steps.'}
        />
        {courses.status === 'error' && (
          <S3State
            mood="worried"
            action={
              <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            }
          >
            The course catalogue could not load, so prerequisites can’t be checked. {courses.error}
          </S3State>
        )}
        {body}
      </div>
      {unsaved.dialog}
    </Shell>
  );
}
