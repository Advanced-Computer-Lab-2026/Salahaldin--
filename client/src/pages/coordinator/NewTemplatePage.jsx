import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { templatesApi } from '../../services/templatesApi.js';
import { MAJORS, SLOT_STYLE, defaultTerm, slotLeft, sortTerms, termLabel } from '../../utils/offerings.js';
import {
  SEMESTERS,
  chosenSessions,
  effectivePicks,
  findClashes,
  isOpenTo,
  numbersOf,
  pickWarnings,
  sessionName,
  sessionTime,
  sessionsOf,
  templateName,
  typesOf
} from '../../utils/templates.js';
import './NewTemplatePage.css';

const MAX_GROUP = 99;
const PICK_LABEL = { Lecture: 'Group (lectures)', Tutorial: 'Tutorial', Lab: 'Lab' };
const BODY_FIELD = { Lecture: 'lectureGroup', Tutorial: 'tutorialGroup', Lab: 'labGroup' };
const pickId = (offeringId, type) => `tpl-${offeringId}-${type}`;
const isWholeNumber = (value) => /^\d+$/.test(String(value).trim());

// "Group 2: Sat 08:15, Mon 10:00" / "Tutorial 23: Sun 11:45 (group 2)"
function optionText(offering, type, number) {
  const sessions = sessionsOf(offering, type, number);
  const times = sessions.map((s) => `${String(s.day).slice(0, 3)} ${s.startTime}`).join(', ');
  const linked = type !== 'Lecture' ? sessions.find((s) => s.lectureGroup !== undefined && s.lectureGroup !== null) : null;
  const name = type === 'Lecture' ? `Group ${number}` : `${type} ${number}`;
  return `${name}: ${times}${linked ? ` (group ${linked.lectureGroup})` : ''}`;
}

// An error that belongs to a group of controls (e.g. "choose at least one course") rather than one field.
function InlineError({ text }) {
  if (!text) return null;
  return (
    <span className="msg-err">
      <i className="ic ic-warn" aria-hidden="true" />
      {text}
    </span>
  );
}

// A template's courses in the request-body form, sorted, so a saved template and the form compare as text.
const coursesKey = (courses) =>
  JSON.stringify(
    [...courses]
      .map((c) => [String(c.offering), c.lectureGroup ?? null, c.tutorialGroup ?? null, c.labGroup ?? null])
      .sort((a, b) => a[0].localeCompare(b[0]))
  );

// The saved template (GET /scheduleTemplates/:id) as request-body courses.
const savedCourses = (template) =>
  (template?.courses || [])
    .filter((c) => c.offering)
    .map((c) => ({ offering: String(c.offering), lectureGroup: c.groups?.lecture, tutorialGroup: c.groups?.tutorial, labGroup: c.groups?.lab }));

// Every problem the server would reject, keyed by the id of the control to fix.
function validate({ termId, form, ctx, ready, chosenCourses, clashes, duplicate, term }) {
  const errors = {};
  if (!termId) errors['tpl-term'] = 'Choose the term this template is for.';
  if (!form.major) errors['tpl-major'] = 'Choose the major.';
  if (!form.semester) errors['tpl-semester'] = 'Choose the semester.';
  if (!String(form.groupNumber).trim()) errors['tpl-group'] = 'Enter the study group number.';
  else if (!isWholeNumber(form.groupNumber) || ctx.groupNumber < 1 || ctx.groupNumber > MAX_GROUP) {
    errors['tpl-group'] = `The study group number must be a whole number from 1 to ${MAX_GROUP}.`;
  } else if (duplicate) {
    errors['tpl-group'] =
      `${termLabel(term)} already has a template for ${form.major} semester ${form.semester} group ${ctx.groupNumber}. Choose another group number.`;
  }
  if (!ready) return errors;

  if (chosenCourses.length === 0) errors['tpl-courses'] = 'Choose at least one course for this study group.';
  for (const { offering, picks } of chosenCourses) {
    const code = offering.course?.courseCode || 'this course';
    for (const type of typesOf(offering)) {
      if (picks[type] === '') {
        errors[pickId(offering._id, type)] =
          type === 'Lecture' ? `Choose the ${code} group whose lectures they attend.` : `Choose the ${code} ${type.toLowerCase()}.`;
      }
    }
  }
  // A clash is reported on the later of the two controls, so its summary link jumps to a choice that fixes it.
  for (const [a, b] of clashes) {
    const id = pickId(b.offeringId, b.slot.type);
    if (errors[id]) continue;
    errors[id] =
      `Timetable clash on ${a.slot.day}: ${sessionName(a.code, a.slot)} (${a.slot.startTime}–${a.slot.endTime}) ` +
      `overlaps ${sessionName(b.code, b.slot)} (${b.slot.startTime}–${b.slot.endTime}).`;
  }
  return errors;
}

// Coordinator template form. req 28: create a standard schedule template for normal students by
// major, semester and study group: the courses they take and, per course, the lecture group, tutorial
// and lab they attend. Only published offerings open to that major and semester can be used.
// req 29 (/coordinator/templates/:templateId/edit): the same form, filled with a saved template; only
// the changes are sent. Its "Assign students" button opens req 30 for this group. While students are assigned, the group itself (term, major, semester, number)
// is locked, but its courses can change.
export default function NewTemplatePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { templateId } = useParams();
  const isEdit = Boolean(templateId);
  const summaryRef = useRef(null);

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [termId, setTermId] = useState('');
  const [offerings, setOfferings] = useState({ status: 'idle', data: [], error: '' });
  const [existing, setExisting] = useState({ status: 'idle', data: [], error: '' });
  const [saved, setSaved] = useState({ status: isEdit ? 'loading' : 'idle', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState({ major: '', semester: '', groupNumber: '' });
  // null until the Coordinator ticks a box: then every course open to the group is ticked.
  const [selected, setSelected] = useState(null);
  // Per offering, the group numbers picked by hand ({ Tutorial: '23' }); the rest use the defaults.
  const [chosen, setChosen] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  // Terms: the one in the URL (from the list page), else the current term.
  useEffect(() => {
    const controller = new AbortController();
    setTerms((prev) => ({ ...prev, status: 'loading', error: '' }));
    termsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const sorted = sortTerms(data || []);
        setTerms({ status: 'ready', data: sorted, error: '' });
        // Edit mode takes the term from the saved template instead.
        if (isEdit) return;
        setTermId((prev) => {
          if (prev) return prev;
          const fromUrl = sorted.find((t) => t._id === searchParams.get('term'));
          return (fromUrl || defaultTerm(sorted))?._id || '';
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTerms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  // Edit mode: the saved template fills the form (its term, group and, per course, the chosen groups).
  useEffect(() => {
    if (!isEdit) return undefined;
    const controller = new AbortController();
    setSaved((prev) => ({ ...prev, status: 'loading', error: '' }));
    templatesApi
      .detail(templateId, { signal: controller.signal })
      .then((data) => {
        setSaved({ status: 'ready', data, error: '' });
        setTermId(data.academicTerm?._id || '');
        setForm({ major: data.major || '', semester: String(data.semester ?? ''), groupNumber: String(data.groupNumber ?? '') });
        const courses = savedCourses(data);
        setSelected(courses.map((c) => c.offering));
        setChosen(
          Object.fromEntries(
            courses.map((c) => [
              c.offering,
              Object.fromEntries(
                [
                  ['Lecture', c.lectureGroup],
                  ['Tutorial', c.tutorialGroup],
                  ['Lab', c.labGroup]
                ]
                  .filter(([, n]) => n !== null && n !== undefined)
                  .map(([type, n]) => [type, String(n)])
              )
            ])
          )
        );
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setSaved({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [isEdit, templateId, reloadKey]);

  // The term's published offerings (the only ones a Coordinator can see) and its templates (to catch a duplicate group).
  useEffect(() => {
    if (!termId) return undefined;
    const controller = new AbortController();
    setOfferings({ status: 'loading', data: [], error: '' });
    setExisting({ status: 'loading', data: [], error: '' });
    offeringsApi
      .list(termId, { signal: controller.signal })
      .then((data) => setOfferings({ status: 'ready', data: (data || []).filter((o) => o.publicationStatus === 'Published'), error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setOfferings({ status: 'error', data: [], error: err.message });
      });
    templatesApi
      .list(termId, { signal: controller.signal })
      .then((data) => setExisting({ status: 'ready', data: data?.templates || [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setExisting({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [termId, reloadKey]);

  const term = terms.data.find((t) => t._id === termId);
  const ctx = { major: form.major, semester: Number(form.semester), groupNumber: Number(form.groupNumber) };
  const ready = Boolean(form.major && form.semester);

  const open = useMemo(
    () =>
      ready
        ? offerings.data
            .filter((o) => isOpenTo(o, form.major, Number(form.semester)))
            .sort((a, b) => String(a.course?.courseCode).localeCompare(String(b.course?.courseCode)))
        : [],
    [offerings.data, form.major, form.semester, ready]
  );
  const closedCount = ready ? offerings.data.length - open.length : 0;
  const selectedIds = (selected ?? open.map((o) => o._id)).filter((id) => open.some((o) => o._id === id));

  // Per ticked course: the picked group numbers, their sessions and any warnings.
  const chosenCourses = open
    .filter((o) => selectedIds.includes(o._id))
    .map((offering) => {
      const picks = effectivePicks(offering, chosen[offering._id], ctx);
      return { offering, picks, sessions: chosenSessions(offering, picks), warnings: pickWarnings(offering, picks, ctx) };
    });
  const items = chosenCourses.flatMap(({ offering, sessions }) =>
      sessions.map((slot) => ({ slot, code: offering.course?.courseCode || 'Course', name: offering.course?.courseName, offeringId: offering._id }))
  );
  const clashes = findClashes(items);
  const clashing = new Set(clashes.flatMap(([a, b]) => [String(a.slot._id), String(b.slot._id)]));
  const warnings = chosenCourses.flatMap((c) => c.warnings);
  const totalHours = chosenCourses.reduce((sum, c) => sum + (c.offering.course?.creditHours || 0), 0);
  const duplicate =
    isWholeNumber(form.groupNumber) &&
    existing.data.some(
      (t) => t._id !== templateId && t.major === form.major && t.semester === Number(form.semester) && t.groupNumber === Number(form.groupNumber)
    );

  // Edit mode: what differs from the saved template (only that is sent), and whether the group is locked.
  const courseBody = chosenCourses.map(({ offering, picks }) => ({
    offering: offering._id,
    ...Object.fromEntries(Object.entries(picks).map(([type, number]) => [BODY_FIELD[type], number]))
  }));
  const assigned = saved.data?.assignedStudents || 0;
  const groupLocked = isEdit && assigned > 0;
  const changes = {};
  if (isEdit && saved.data) {
    if (termId !== saved.data.academicTerm?._id) changes.academicTerm = termId;
    if (form.major !== saved.data.major) changes.major = form.major;
    if (ctx.semester !== saved.data.semester) changes.semester = ctx.semester;
    if (String(form.groupNumber).trim() !== String(saved.data.groupNumber)) changes.groupNumber = ctx.groupNumber;
    if (coursesKey(courseBody) !== coursesKey(savedCourses(saved.data))) {
      changes.courses = courseBody;
    }
  }
  const unchanged = isEdit && Object.keys(changes).length === 0;
  // Saved courses the form can't show: their offering is no longer published or open to this group.
  const dropped =
    isEdit && saved.data && offerings.status === 'ready'
      ? (saved.data.courses || []).filter((c) => !open.some((o) => o._id === String(c.offering)))
      : [];

  const errors = submitted ? validate({ termId, form, ctx, ready, chosenCourses, clashes, duplicate, term }) : {};

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    // Another major or semester has other courses: start again from all the courses open to it.
    if (name === 'major' || name === 'semester') {
      setSelected(null);
      setChosen({});
    }
  };
  const chooseTerm = (id) => {
    setTermId(id);
    setSelected(null);
    setChosen({});
  };
  const toggleCourse = (id) =>
    setSelected((prev) => {
      const current = (prev ?? open.map((o) => o._id)).filter((k) => open.some((o) => o._id === k));
      return current.includes(id) ? current.filter((k) => k !== id) : [...current, id];
    });
  const pick = (offeringId, type, value) => setChosen((prev) => ({ ...prev, [offeringId]: { ...prev[offeringId], [type]: value } }));

  const showSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || (isEdit && unchanged)) return;
    const found = validate({ termId, form, ctx, ready, chosenCourses, clashes, duplicate, term });
    setSubmitted(true);
    setServerError('');
    if (Object.keys(found).length > 0) {
      showSummary();
      return;
    }

    const name = templateName({ ...form, groupNumber: ctx.groupNumber });
    if (isEdit) {
      setSubmitting(true);
      try {
        const updated = await templatesApi.update(templateId, changes);
        const notes = updated?.warnings?.length ? ` Check: ${updated.warnings.join(' ')}` : '';
        // The server keeps assigned students on the schedule they were given until they are reassigned (req 30).
        const keep =
          changes.courses && assigned > 0
            ? ` Its ${assigned} assigned ${assigned === 1 ? 'student keeps' : 'students keep'} their current schedule until you reassign them.`
            : '';
        navigate(`/coordinator/templates?term=${termId}`, {
          replace: true,
          state: { createdId: templateId, toast: `The ${name} template was updated.${keep}${notes}` }
        });
      } catch (err) {
        setServerError(`The changes were not saved. ${err.message}`);
        setSubmitting(false);
        showSummary();
      }
      return;
    }

    const body = { academicTerm: termId, major: form.major, semester: ctx.semester, groupNumber: ctx.groupNumber, courses: courseBody };

    setSubmitting(true);
    try {
      const created = await templatesApi.create(body);
      const notes = created?.warnings?.length ? ` Check: ${created.warnings.join(' ')}` : '';
      // Back to the list with the new row selected; replace, so Back from there does not reopen this form.
      navigate(`/coordinator/templates?term=${termId}`, {
        replace: true,
        state: {
          createdId: created?._id,
          toast: `The ${name} template was created with ${chosenCourses.length} ${chosenCourses.length === 1 ? 'course' : 'courses'}.${notes}`
        }
      });
    } catch (err) {
      setServerError(`The template was not created. ${err.message}`);
      setSubmitting(false);
      showSummary();
    }
  };

  // Summary links follow the page order: the group, then each course's choices.
  const errorOrder = [
    'tpl-term',
    'tpl-major',
    'tpl-semester',
    'tpl-group',
    'tpl-courses',
    ...open.flatMap((o) => ['Lecture', 'Tutorial', 'Lab'].map((type) => pickId(o._id, type)))
  ];
  const summaryItems = errorOrder
    .filter((id) => errors[id])
    .map((id) => ({ id: id === 'tpl-courses' ? `tpl-course-${open[0]?._id}` : id, text: errors[id] }));

  const loadError = terms.status === 'error' || offerings.status === 'error' || existing.status === 'error' || saved.status === 'error';
  const blocked = terms.status !== 'ready' || offerings.status !== 'ready' || existing.status !== 'ready' || (isEdit && saved.status !== 'ready');
  const lockHelp = groupLocked
    ? `${assigned} ${assigned === 1 ? 'student is' : 'students are'} assigned to this group, so it can't move. Its courses can still change.`
    : undefined;
  const backTo = termId ? `/coordinator/templates?term=${termId}` : '/coordinator/templates';
  const groupReady = ready && isWholeNumber(form.groupNumber) && ctx.groupNumber >= 1;
  const unsaved = useUnsavedChanges({ termId, form, selected, chosen }, 'this template');
  return (
    <Shell
      onBack={unsaved.guard}
      path={['COORDINATOR', 'SCHEDULE_TEMPLATES', isEdit ? 'EDIT_TEMPLATE' : 'NEW_TEMPLATE']}
      backTo={backTo}
      tip={
        isEdit
          ? 'Change the courses or the groups they attend. The weekly preview shows the result before you save.'
          : 'Pick the study group first. Its tutorials and labs with the same number are chosen for you, and you can change any of them.'
      }
      keybar={[
        { label: 'TERM', value: termLabel(term) },
        { label: 'GROUP', value: groupReady ? templateName({ ...form, groupNumber: ctx.groupNumber }) : 'Not chosen' },
        { label: 'LOAD', value: `${chosenCourses.length} ${chosenCourses.length === 1 ? 'course' : 'courses'} · ${totalHours} credit hours` }
      ]}
    >
      <PageHead
        title={isEdit ? 'Edit schedule template' : 'New schedule template'}
        subtitle={
          isEdit && saved.data
            ? `${templateName(saved.data)} · ${termLabel(saved.data.academicTerm)} · ${assigned} ${assigned === 1 ? 'student' : 'students'} assigned`
            : 'The standard weekly schedule a study group of normal students gets.'
        }
        actions={
          isEdit &&
          saved.status === 'ready' && (
            <Link
              className="btn blue"
              to={`/coordinator/templates/${templateId}/students`}
              onClick={unsaved.guardLink(() => navigate(`/coordinator/templates/${templateId}/students`))}
            >
              <i className="ic ic-user" aria-hidden="true" />
              Assign students
            </Link>
          )
        }
      />

      <ErrorSummary ref={summaryRef} fieldErrors={summaryItems} messages={[serverError]} />

      {loadError && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">{saved.status === 'error' ? 'Could not load the template' : 'Could not load the term'}</b>
            <span>
              {saved.error || terms.error || offerings.error || existing.error} The template cannot be {isEdit ? 'saved' : 'created'} until this
              loads.
            </span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A template that could not be loaded has nothing to edit: only the alert above and a way back. */}
      {isEdit && saved.status === 'error' ? (
        <div>
          <Link className="btn" to={backTo}>
            <i className="ic ic-left" aria-hidden="true" />
            Back to templates
          </Link>
        </div>
      ) : (
        <form className="col tpl-form" onSubmit={handleSubmit} {...unsaved.formProps} noValidate aria-label={isEdit ? 'Edit schedule template' : 'New schedule template'}>
          <Window title="Study group" icon="user">
            <div className="g4 tpl-grid">
              <Field
                id="tpl-term"
                label="Term"
                as="select"
                value={termId}
                onChange={(event) => chooseTerm(event.target.value)}
                disabled={terms.status !== 'ready' || groupLocked}
                help={lockHelp}
                error={errors['tpl-term']}
              >
                {terms.status === 'loading' && <option value="">Loading terms…</option>}
                {terms.data.map((t) => (
                  <option key={t._id} value={t._id}>
                    {termLabel(t)}
                  </option>
                ))}
              </Field>
              <Field
                id="tpl-major"
                label="Major"
                as="select"
                value={form.major}
                onChange={(event) => setField('major', event.target.value)}
                disabled={groupLocked}
                error={errors['tpl-major']}
              >
                <option value="">Choose…</option>
                {MAJORS.map((major) => (
                  <option key={major} value={major}>
                    {major}
                  </option>
                ))}
              </Field>
              <Field
                id="tpl-semester"
                label="Semester"
                as="select"
                value={form.semester}
                onChange={(event) => setField('semester', event.target.value)}
                disabled={groupLocked}
                error={errors['tpl-semester']}
              >
                <option value="">Choose…</option>
                {SEMESTERS.map((semester) => (
                  <option key={semester} value={semester}>
                    Semester {semester}
                  </option>
                ))}
              </Field>
              <Field
                id="tpl-group"
                label="Tutorial number"
                inputMode="numeric"
                value={form.groupNumber}
                onChange={(event) => setField('groupNumber', event.target.value)}
                placeholder="e.g. 3"
                autoComplete="off"
                disabled={groupLocked}
                help={isEdit ? undefined : "The study group's tutorial number (23 for T023). Tutorials and labs with this number are chosen by default."}
                error={errors['tpl-group']}
              />
            </div>
            {!errors['tpl-group'] && duplicate && (
              <p className="mut" role="status">
                {termLabel(term)} already has a template for this group. Pick another number.
              </p>
            )}
          </Window>

          <Window
            title={`Courses · ${chosenCourses.length} chosen`}
            icon="book"
            bodyClassName="win-b col tpl-courses"
            footer={<span className="mut">Only published offerings of {termLabel(term)} can be used.</span>}
          >
            {dropped.length > 0 && (
              <div className="alert warn" role="status">
                <i className="ic ic-warn" aria-hidden="true" />
                <span>
                  {dropped.map((c) => c.course?.courseCode || 'A course').join(', ')} {dropped.length === 1 ? 'is' : 'are'} in the saved template, but{' '}
                  {dropped.length === 1 ? 'its offering is' : 'their offerings are'} no longer published or open to {form.major} semester{' '}
                  {form.semester}. {dropped.length === 1 ? 'It is' : 'They are'} removed from the template when you save.
                </span>
              </div>
            )}
            {!ready ? (
              <p className="mut">Choose the major and semester to see the courses offered to them.</p>
            ) : offerings.status === 'loading' ? (
              <p className="mut" role="status">
                Loading offerings…
              </p>
            ) : open.length === 0 ? (
              <div className="empty">
                <b className="px">No courses</b>
                <br />
                No published offering in {termLabel(term)} is open to {form.major} semester {form.semester}. Ask the Administrator to publish the
                term&apos;s offerings first.
              </div>
            ) : (
              <>
                <InlineError text={errors['tpl-courses']} />
                {open.map((offering) => {
                  const course = chosenCourses.find((c) => c.offering._id === offering._id);
                  const code = offering.course?.courseCode || 'Course';
                  return (
                    <div key={offering._id} className={`tpl-course ${course ? 'on' : ''}`.trim()} role="group" aria-label={code}>
                      <Checkbox id={`tpl-course-${offering._id}`} checked={Boolean(course)} onChange={() => toggleCourse(offering._id)}>
                        <b>{code}</b> {offering.course?.courseName}
                        <span className="chip plain">{offering.course?.creditHours ?? '?'} hrs</span>
                      </Checkbox>
                      {course && (
                        <>
                          <div className="tpl-picks">
                            {typesOf(offering).map((type) => (
                              <Field
                                key={type}
                                id={pickId(offering._id, type)}
                                label={PICK_LABEL[type]}
                                as="select"
                                value={course.picks[type] === '' ? '' : String(course.picks[type])}
                                onChange={(event) => pick(offering._id, type, event.target.value)}
                                error={errors[pickId(offering._id, type)]}
                              >
                                <option value="">Choose…</option>
                                {numbersOf(offering, type).map((number) => (
                                  <option key={number} value={number}>
                                    {optionText(offering, type, number)}
                                  </option>
                                ))}
                              </Field>
                            ))}
                          </div>
                          {course.sessions.length > 0 && (
                            <ul className="tpl-sessions" aria-label={`${code} sessions`}>
                              {course.sessions.map((slot) => (
                                <li key={slot._id}>
                                  <span className={`chip ${SLOT_STYLE[slot.type].chip}`}>{SLOT_STYLE[slot.type].tag}</span>
                                  <span>{sessionTime(slot)}</span>
                                  <span className="mut">{slotLeft(slot)} seats left</span>
                                  {clashing.has(String(slot._id)) && <span className="chip red">Clash</span>}
                                </li>
                              ))}
                            </ul>
                          )}
                          {course.warnings.length > 0 && (
                            <div className="alert warn">
                              <i className="ic ic-warn" aria-hidden="true" />
                              <span>{course.warnings.join(' ')} This is allowed, but check that this is what you meant.</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
                {closedCount > 0 && (
                  <p className="mut">
                    {closedCount} other published {closedCount === 1 ? 'offering is' : 'offerings are'} not open to {form.major} semester{' '}
                    {form.semester}, so {closedCount === 1 ? 'it is' : 'they are'} not listed.
                  </p>
                )}
              </>
            )}
          </Window>

          <Window
            title={`Weekly preview · ${totalHours} credit hours`}
            icon="cal"
            footer={
              <span className="mut" aria-live="polite">
                {clashes.length > 0
                  ? `${clashes.length} ${clashes.length === 1 ? 'clash' : 'clashes'}. Change a group, tutorial or lab to fix ${clashes.length === 1 ? 'it' : 'them'}.`
                  : chosenCourses.length > 0
                    ? 'No clashes.'
                    : 'Nothing chosen yet.'}
                {warnings.length > 0 && ` ${warnings.length} ${warnings.length === 1 ? 'warning' : 'warnings'} above.`}
              </span>
            }
          >
            <WeeklyCalendar
              label="Weekly preview of the template"
              sessions={items.map(({ slot, code, name }) => ({ ...slot, key: String(slot._id), code, name, clash: clashing.has(String(slot._id)) }))}
            />
          </Window>

          <div className="row tpl-actions">
            <button type="submit" className="btn pri" disabled={blocked || submitting || unchanged}>
              <i className="ic ic-disk" aria-hidden="true" />
              {isEdit ? (submitting ? 'Saving…' : 'Save changes') : submitting ? 'Creating…' : 'Create template'}
            </button>
            <Link className="btn" to={backTo} onClick={unsaved.guardLink(() => navigate(backTo))}>
              Cancel
            </Link>
            {blocked && !loadError && <span className="mut">{isEdit ? 'Loading the template…' : 'Loading the term…'}</span>}
            {!blocked && unchanged && <span className="mut">Nothing has changed yet.</span>}
          </div>
        </form>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
