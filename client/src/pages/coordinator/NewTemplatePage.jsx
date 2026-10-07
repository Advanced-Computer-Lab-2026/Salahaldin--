import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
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
    errors['tpl-group'] = `${termLabel(term)} already has a template for ${form.major} semester ${form.semester} group ${ctx.groupNumber}. Choose another group number.`;
  }
  if (!ready) return errors;

  if (chosenCourses.length === 0) errors['tpl-courses'] = 'Choose at least one course for this study group.';
  for (const { offering, picks } of chosenCourses) {
    const code = offering.course?.courseCode || 'this course';
    for (const type of typesOf(offering)) {
      if (picks[type] === '') {
        errors[pickId(offering._id, type)] = type === 'Lecture' ? `Choose the ${code} group whose lectures they attend.` : `Choose the ${code} ${type.toLowerCase()}.`;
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

// Coordinator "New template" form. req 28: create a standard schedule template for normal students by
// major, semester and study group: the courses they take and, per course, the lecture group, tutorial
// and lab they attend. Only published offerings open to that major and semester can be used.
export default function NewTemplatePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const summaryRef = useRef(null);

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [termId, setTermId] = useState('');
  const [offerings, setOfferings] = useState({ status: 'idle', data: [], error: '' });
  const [existing, setExisting] = useState({ status: 'idle', data: [], error: '' });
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
    sessions.map((slot) => ({ slot, code: offering.course?.courseCode || 'Course', offeringId: offering._id }))
  );
  const clashes = findClashes(items);
  const clashing = new Set(clashes.flatMap(([a, b]) => [String(a.slot._id), String(b.slot._id)]));
  const warnings = chosenCourses.flatMap((c) => c.warnings);
  const totalHours = chosenCourses.reduce((sum, c) => sum + (c.offering.course?.creditHours || 0), 0);
  const duplicate =
    isWholeNumber(form.groupNumber) &&
    existing.data.some((t) => t.major === form.major && t.semester === Number(form.semester) && t.groupNumber === Number(form.groupNumber));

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
    if (submitting) return;
    const found = validate({ termId, form, ctx, ready, chosenCourses, clashes, duplicate, term });
    setSubmitted(true);
    setServerError('');
    if (Object.keys(found).length > 0) {
      showSummary();
      return;
    }

    const body = {
      academicTerm: termId,
      major: form.major,
      semester: ctx.semester,
      groupNumber: ctx.groupNumber,
      courses: chosenCourses.map(({ offering, picks }) => ({
        offering: offering._id,
        ...Object.fromEntries(Object.entries(picks).map(([type, number]) => [BODY_FIELD[type], number]))
      }))
    };

    setSubmitting(true);
    try {
      const created = await templatesApi.create(body);
      const notes = created?.warnings?.length ? ` Check: ${created.warnings.join(' ')}` : '';
      // Back to the list with the new row selected; replace, so Back from there does not reopen this form.
      navigate(`/coordinator/templates?term=${termId}`, {
        replace: true,
        state: {
          createdId: created?._id,
          toast: `The ${templateName({ ...form, groupNumber: ctx.groupNumber })} template was created with ${chosenCourses.length} ${chosenCourses.length === 1 ? 'course' : 'courses'}.${notes}`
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
  const summaryItems = errorOrder.filter((id) => errors[id]).map((id) => ({ id: id === 'tpl-courses' ? `tpl-course-${open[0]?._id}` : id, text: errors[id] }));

  const loadError = terms.status === 'error' || offerings.status === 'error' || existing.status === 'error';
  const blocked = terms.status !== 'ready' || offerings.status !== 'ready' || existing.status !== 'ready';
  const backTo = termId ? `/coordinator/templates?term=${termId}` : '/coordinator/templates';
  const groupReady = ready && isWholeNumber(form.groupNumber) && ctx.groupNumber >= 1;

  return (
    <Shell
      path={['COORDINATOR', 'SCHEDULE_TEMPLATES', 'NEW_TEMPLATE']}
      backTo={backTo}
      tip="Pick the study group first. Its tutorials and labs with the same number are chosen for you, and you can change any of them."
      keybar={[
        { label: 'TERM', value: termLabel(term) },
        { label: 'GROUP', value: groupReady ? templateName({ ...form, groupNumber: ctx.groupNumber }) : 'Not chosen' },
        { label: 'LOAD', value: `${chosenCourses.length} ${chosenCourses.length === 1 ? 'course' : 'courses'} · ${totalHours} credit hours` }
      ]}
    >
      <PageHead title="New schedule template" subtitle="The standard weekly schedule a study group of normal students gets." />

      <ErrorSummary ref={summaryRef} fieldErrors={summaryItems} messages={[serverError]} />

      {loadError && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the term</b>
            <span>{terms.error || offerings.error || existing.error} The template cannot be created until this loads.</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <form className="col tpl-form" onSubmit={handleSubmit} noValidate aria-label="New schedule template">
        <Window title="Study group" icon="user">
          <div className="g4 tpl-grid">
            <Field
              id="tpl-term"
              label="Term"
              as="select"
              value={termId}
              onChange={(event) => chooseTerm(event.target.value)}
              disabled={terms.status !== 'ready'}
              error={errors['tpl-term']}
            >
              {terms.status === 'loading' && <option value="">Loading terms…</option>}
              {terms.data.map((t) => (
                <option key={t._id} value={t._id}>
                  {termLabel(t)}
                </option>
              ))}
            </Field>
            <Field id="tpl-major" label="Major" as="select" value={form.major} onChange={(event) => setField('major', event.target.value)} error={errors['tpl-major']}>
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
              label="Study group number"
              inputMode="numeric"
              value={form.groupNumber}
              onChange={(event) => setField('groupNumber', event.target.value)}
              placeholder="e.g. 3"
              autoComplete="off"
              help="Tutorials and labs with this number are chosen by default."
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
              No published offering in {termLabel(term)} is open to {form.major} semester {form.semester}. Ask the Administrator to publish the term&apos;s
              offerings first.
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
                            <span>{course.warnings.join(' ')} This is allowed, but check it is what you meant.</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
              {closedCount > 0 && (
                <p className="mut">
                  {closedCount} other published {closedCount === 1 ? 'offering is' : 'offerings are'} not open to {form.major} semester {form.semester}, so{' '}
                  {closedCount === 1 ? 'it is' : 'they are'} not listed.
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
            sessions={items.map(({ slot, code }) => ({ ...slot, key: String(slot._id), code, clash: clashing.has(String(slot._id)) }))}
          />
        </Window>

        <div className="row tpl-actions">
          <button type="submit" className="btn pri" disabled={blocked || submitting}>
            <i className="ic ic-disk" aria-hidden="true" />
            {submitting ? 'Creating…' : 'Create template'}
          </button>
          <Link className="btn" to={backTo}>
            Cancel
          </Link>
          {blocked && !loadError && <span className="mut">Loading the term…</span>}
        </div>
      </form>
    </Shell>
  );
}
