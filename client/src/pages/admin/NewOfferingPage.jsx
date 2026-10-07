import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { coursesApi, offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { DAYS, MAJORS, PERIODS, SLOT_STYLE, SLOT_TYPES, defaultTerm, sortTerms, termLabel, wrongSeason } from '../../utils/offerings.js';
import './NewOfferingPage.css';

// Starting seat counts per slot type, the same as the seed data. The admin can change them.
const DEFAULT_CAPACITY = { Lecture: 120, Tutorial: 25, Lab: 20 };
const MAX_CAPACITY = 500;
const MAX_GROUP = 99;
const MAX_ROOM_LENGTH = 30;
const MAX_INSTRUCTOR_LENGTH = 80;
const SEMESTERS = Array.from({ length: 10 }, (_, i) => i + 1);

let nextKey = 1;
const newKey = () => nextKey++;

const isWholeNumber = (value) => /^\d+$/.test(String(value).trim());
const sameRoom = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const slotName = (slot) => `${SLOT_STYLE[slot.type]?.tag || slot.type} group ${slot.groupNumber}`;
const periodText = (index) => (PERIODS[index] ? `${PERIODS[index].startTime}–${PERIODS[index].endTime}` : '');

function parseInstructors(text) {
  return text
    .split(',')
    .map((name) => name.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

// Every problem in the form, keyed by the id of the control to fix, in the order they appear on the page.
// existing = the other offerings of the chosen term, used to catch a duplicate course or a room already in use.
function validate(form, { existing, courses, terms }) {
  const errors = {};
  const course = courses.find((c) => c._id === form.course);
  const term = terms.find((t) => t._id === form.academicTerm);

  if (!form.academicTerm) errors['nof-term'] = 'Choose the term this offering is for.';

  if (!form.course) {
    errors['nof-course'] = 'Choose the course to offer.';
  } else if (wrongSeason(course, term)) {
    errors['nof-course'] = `${course.courseCode} is a ${course.offeringSeason.join(' and ')} course, so it can't be offered in ${termLabel(term)}. Choose another course or term.`;
  } else if (existing.some((o) => (o.course?._id || o.course) === form.course)) {
    errors['nof-course'] = `${course?.courseCode || 'This course'} is already offered in this term. Edit the existing offering instead.`;
  }

  const instructors = parseInstructors(form.instructors);
  if (instructors.length === 0) errors['nof-instructors'] = 'Enter at least one assigned instructor.';
  else if (instructors.some((name) => name.length > MAX_INSTRUCTOR_LENGTH)) {
    errors['nof-instructors'] = `Each instructor name must be at most ${MAX_INSTRUCTOR_LENGTH} characters.`;
  }

  if (!['Unpublished', 'Published'].includes(form.publicationStatus)) errors['nof-status'] = 'Choose the publication status.';

  if (form.eligibleGroups.length === 0) errors['nof-add-group'] = 'Add at least one eligible major and semester group.';

  const seenGroups = new Set();
  form.eligibleGroups.forEach((group) => {
    if (!MAJORS.includes(group.major)) {
      errors[`grp-${group.key}-major`] = 'Choose a major for this eligible group.';
      return;
    }
    if (!group.semester) {
      errors[`grp-${group.key}-sem`] = 'Choose a semester for this eligible group.';
      return;
    }
    // The catalogue (curriculum) says which majors take the course; the server checks this too.
    if (course && (course.facultyMajor || []).length > 0 && !course.facultyMajor.includes(group.major)) {
      errors[`grp-${group.key}-major`] = `${course.courseCode} is not a ${group.major} course in the catalogue (its majors: ${course.facultyMajor.join(", ")}).`;
      return;
    }
    const id = `${group.major}-${group.semester}`;
    if (seenGroups.has(id)) errors[`grp-${group.key}-sem`] = `${group.major} semester ${group.semester} is listed twice. Remove one.`;
    seenGroups.add(id);
  });

  if (form.slots.length === 0) errors['nof-add-Lecture'] = 'Add at least one lecture, tutorial or lab slot.';

  form.slots.forEach((slot, index) => {
    const at = `slot-${slot.key}`;
    if (!SLOT_TYPES.includes(slot.type)) errors[`${at}-type`] = 'Choose lecture, tutorial or lab.';
    if (!isWholeNumber(slot.groupNumber) || Number(slot.groupNumber) < 1 || Number(slot.groupNumber) > MAX_GROUP) {
      errors[`${at}-group`] = `Group number must be a whole number from 1 to ${MAX_GROUP}.`;
    }
    if (!DAYS.includes(slot.day)) errors[`${at}-day`] = 'Choose a day from Saturday to Thursday.';
    if (!PERIODS[slot.period]) errors[`${at}-time`] = 'Choose one of the five teaching periods.';
    if (!slot.room.trim()) errors[`${at}-room`] = 'Enter the room, for example H14 or C7.201.';
    else if (slot.room.trim().length > MAX_ROOM_LENGTH) errors[`${at}-room`] = `Room must be at most ${MAX_ROOM_LENGTH} characters.`;
    if (!isWholeNumber(slot.maxCapacity) || Number(slot.maxCapacity) < 1 || Number(slot.maxCapacity) > MAX_CAPACITY) {
      errors[`${at}-cap`] = `Maximum capacity must be a whole number from 1 to ${MAX_CAPACITY}.`;
    }

    // A group may meet more than once a week (two lectures, a double lab): one slot per session.
    // Its sessions just can't be at the same time.
    const earlier = form.slots.slice(0, index);
    const sameGroup = (s) => s.type === slot.type && String(s.groupNumber).trim() === String(slot.groupNumber).trim();
    if (!errors[`${at}-group`] && DAYS.includes(slot.day) && PERIODS[slot.period] && earlier.some((s) => sameGroup(s) && s.day === slot.day && s.period === slot.period)) {
      errors[`${at}-time`] = `${slotName(slot)} already meets on ${slot.day} ${periodText(slot.period)}. Pick another time for this session.`;
    }

    const placed = DAYS.includes(slot.day) && PERIODS[slot.period] && slot.room.trim();
    if (!placed || errors[`${at}-room`]) return;
    const startTime = PERIODS[slot.period].startTime;
    const clashHere = earlier.find((s) => s.day === slot.day && s.period === slot.period && sameRoom(s.room, slot.room));
    if (clashHere) {
      errors[`${at}-room`] = `Room ${slot.room.trim()} is already used by ${slotName(clashHere)} on ${slot.day} ${periodText(slot.period)}.`;
      return;
    }
    for (const other of existing) {
      const taken = (other.slots || []).find((s) => s.day === slot.day && s.startTime === startTime && s.room && sameRoom(s.room, slot.room));
      if (taken) {
        errors[`${at}-room`] = `Room ${slot.room.trim()} is taken on ${slot.day} ${periodText(slot.period)} by ${other.course?.courseCode || 'another offering'} ${slotName(taken)}.`;
        return;
      }
    }
  });

  return errors;
}

// An error that belongs to a group of controls (e.g. "add at least one slot") rather than one field.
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

// Admin "New offering" form. req 22: create a course offering for one term with its lecture, tutorial and lab slots.
export default function NewOfferingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedTerm = searchParams.get('term') || '';
  const summaryRef = useRef(null);

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [courses, setCourses] = useState({ status: 'loading', data: [], error: '' });
  const [existing, setExisting] = useState({ status: 'idle', data: [] });
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState({
    academicTerm: '',
    course: '',
    instructors: '',
    publicationStatus: 'Unpublished',
    eligibleGroups: [],
    slots: []
  });
  const [groupsTouched, setGroupsTouched] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Terms for the picker: the one the list page was showing, else the current term.
  useEffect(() => {
    const controller = new AbortController();
    setTerms((prev) => ({ ...prev, status: 'loading', error: '' }));
    termsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const sorted = sortTerms(data || []);
        setTerms({ status: 'ready', data: sorted, error: '' });
        setForm((prev) => {
          if (prev.academicTerm) return prev;
          const chosen = sorted.find((t) => t._id === requestedTerm) || defaultTerm(sorted);
          return chosen ? { ...prev, academicTerm: chosen._id } : prev;
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTerms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  // The course catalogue (req 19) for the course picker.
  useEffect(() => {
    const controller = new AbortController();
    setCourses((prev) => ({ ...prev, status: 'loading', error: '' }));
    coursesApi
      .list({ signal: controller.signal })
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.courses || [];
        setCourses({ status: 'ready', data: [...list].sort((a, b) => String(a.courseCode).localeCompare(String(b.courseCode))), error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setCourses({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  // The chosen term's offerings, to catch a course that is already offered or a room already in use.
  useEffect(() => {
    if (!form.academicTerm) {
      setExisting({ status: 'idle', data: [] });
      return undefined;
    }
    const controller = new AbortController();
    setExisting({ status: 'loading', data: [] });
    offeringsApi
      .list(form.academicTerm, { signal: controller.signal })
      .then((data) => setExisting({ status: 'ready', data: data || [] }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setExisting({ status: 'error', data: [] });
      });
    return () => controller.abort();
  }, [form.academicTerm, reloadKey]);

  const context = useMemo(() => ({ existing: existing.data, courses: courses.data, terms: terms.data }), [existing.data, courses.data, terms.data]);

  // After the first submit, errors update as the admin fixes them.
  useEffect(() => {
    if (submitted) setErrors(validate(form, context));
  }, [form, context, submitted]);

  const offeredIds = useMemo(() => new Set(existing.data.map((o) => o.course?._id || o.course)), [existing.data]);
  const selectedCourse = courses.data.find((c) => c._id === form.course);
  const selectedTerm = terms.data.find((t) => t._id === form.academicTerm);
  const seasonMismatch = wrongSeason(selectedCourse, selectedTerm);
  const backTo = form.academicTerm ? `/admin/offerings?term=${form.academicTerm}` : '/admin/offerings';

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));

  const chooseCourse = (id) => {
    const course = courses.data.find((c) => c._id === id);
    setForm((prev) => {
      const next = { ...prev, course: id };
      // Fill the eligible groups from the catalogue (its majors x recommended semester) until the admin edits them.
      if (!groupsTouched && course) {
        next.eligibleGroups = (course.facultyMajor || [])
          .filter((major) => MAJORS.includes(major))
          .map((major) => ({ key: newKey(), major, semester: course.recommendedSemester ? String(course.recommendedSemester) : '' }));
      }
      return next;
    });
  };

  const updateGroup = (key, name, value) => {
    setGroupsTouched(true);
    setForm((prev) => ({ ...prev, eligibleGroups: prev.eligibleGroups.map((g) => (g.key === key ? { ...g, [name]: value } : g)) }));
  };
  const addGroup = () => {
    setGroupsTouched(true);
    setForm((prev) => ({ ...prev, eligibleGroups: [...prev.eligibleGroups, { key: newKey(), major: '', semester: '' }] }));
  };
  const removeGroup = (key) => {
    setGroupsTouched(true);
    setForm((prev) => ({ ...prev, eligibleGroups: prev.eligibleGroups.filter((g) => g.key !== key) }));
  };

  const addSlot = (type) => {
    const key = newKey();
    setForm((prev) => {
      const numbers = prev.slots.filter((s) => s.type === type).map((s) => Number(s.groupNumber) || 0);
      const groupNumber = String(numbers.length ? Math.max(...numbers) + 1 : 1);
      return { ...prev, slots: [...prev.slots, { key, type, groupNumber, day: '', period: '', room: '', maxCapacity: String(DEFAULT_CAPACITY[type]) }] };
    });
    requestAnimationFrame(() => document.getElementById(`slot-${key}-day`)?.focus());
  };
  // Another weekly session of the same group (e.g. the second lecture): same type, group, room and
  // capacity, placed right after it, with the day and time left to choose.
  const addSession = (key) => {
    const copyKey = newKey();
    setForm((prev) => {
      const index = prev.slots.findIndex((s) => s.key === key);
      if (index < 0) return prev;
      const { type, groupNumber, room, maxCapacity } = prev.slots[index];
      const copy = { key: copyKey, type, groupNumber, day: "", period: "", room, maxCapacity };
      return { ...prev, slots: [...prev.slots.slice(0, index + 1), copy, ...prev.slots.slice(index + 1)] };
    });
    requestAnimationFrame(() => document.getElementById(`slot-${copyKey}-day`)?.focus());
  };
  const updateSlot = (key, name, value) =>
    setForm((prev) => ({ ...prev, slots: prev.slots.map((s) => (s.key === key ? { ...s, [name]: value } : s)) }));
  const removeSlot = (key) => setForm((prev) => ({ ...prev, slots: prev.slots.filter((s) => s.key !== key) }));

  const showSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validate(form, context);
    setSubmitted(true);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length > 0) {
      showSummary();
      return;
    }

    const body = {
      course: form.course,
      academicTerm: form.academicTerm,
      instructors: parseInstructors(form.instructors),
      publicationStatus: form.publicationStatus,
      eligibleGroups: form.eligibleGroups.map((g) => ({ major: g.major, semester: Number(g.semester) })),
      slots: form.slots.map((s) => ({
        type: s.type,
        groupNumber: Number(s.groupNumber),
        day: s.day,
        startTime: PERIODS[s.period].startTime,
        endTime: PERIODS[s.period].endTime,
        room: s.room.trim(),
        maxCapacity: Number(s.maxCapacity)
      }))
    };

    setSubmitting(true);
    try {
      const created = await offeringsApi.create(body);
      // Open the new offering's details page; replace, so Back from there does not reopen this form.
      navigate(created?._id ? `/admin/offerings/${created._id}` : `/admin/offerings?term=${form.academicTerm}`, {
        replace: true,
        state: {
          toast:
            form.publicationStatus === 'Published'
              ? `${selectedCourse?.courseCode || 'The offering'} was created and published. It can now be scheduled.`
              : `${selectedCourse?.courseCode || 'The offering'} was created as unpublished. Publish it before it can be scheduled.`
        }
      });
    } catch (err) {
      setServerError(`The offering was not created. ${err.message}`);
      setSubmitting(false);
      showSummary();
    }
  };

  // Summary links follow the page order: offering fields, then groups, then slots.
  const errorOrder = [
    'nof-term',
    'nof-course',
    'nof-instructors',
    'nof-status',
    ...form.eligibleGroups.flatMap((g) => [`grp-${g.key}-major`, `grp-${g.key}-sem`]),
    'nof-add-group',
    'nof-add-Lecture',
    ...form.slots.flatMap((s) => ['type', 'group', 'day', 'time', 'room', 'cap'].map((f) => `slot-${s.key}-${f}`))
  ];
  const summaryItems = errorOrder.filter((id) => errors[id]).map((id) => ({ id, text: errors[id] }));

  const blocked = terms.status !== 'ready' || courses.status !== 'ready';
  const blockedReason =
    terms.status === 'error' || courses.status === 'error'
      ? 'The terms or the course catalogue could not be loaded, so an offering cannot be created yet.'
      : 'Loading the terms and the course catalogue…';

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS', 'NEW_OFFERING']}
      backTo={backTo}
      tip="Pick the course and term, then add each lecture, tutorial and lab group with its time, room and seats."
      keybar={[
        { label: 'TERM', value: termLabel(selectedTerm) },
        { label: 'SLOTS', value: `${form.slots.length}` },
        { label: 'STATUS', value: form.publicationStatus }
      ]}
    >
      <PageHead title="New offering" subtitle="Offer a catalogue course in one term, with its lecture, tutorial and lab slots." />

      {terms.status === 'error' && <ErrorAlert title="Could not load terms" message={terms.error} onRetry={() => setReloadKey((k) => k + 1)} />}
      {courses.status === 'error' && (
        <ErrorAlert title="Could not load the course catalogue" message={courses.error} onRetry={() => setReloadKey((k) => k + 1)} />
      )}

      <form className="col nof-form" onSubmit={handleSubmit} noValidate aria-label="New offering">
        <ErrorSummary ref={summaryRef} fieldErrors={summaryItems} messages={[serverError]} />

        <Window title="Offering" icon="book">
          <div className="col" style={{ gap: 16 }}>
            <div className="g2 nof-grid">
              <Field
                id="nof-term"
                label="Term"
                as="select"
                value={form.academicTerm}
                onChange={(event) => setField('academicTerm', event.target.value)}
                disabled={terms.status !== 'ready'}
                error={errors['nof-term']}
              >
                <option value="">{terms.status === 'loading' ? 'Loading terms…' : 'Choose a term'}</option>
                {terms.data.map((term) => (
                  <option key={term._id} value={term._id}>
                    {termLabel(term)}
                  </option>
                ))}
              </Field>
              <Field
                id="nof-course"
                label="Course"
                as="select"
                value={form.course}
                onChange={(event) => chooseCourse(event.target.value)}
                disabled={courses.status !== 'ready'}
                error={errors['nof-course']}
                help={
                  seasonMismatch
                    ? `${selectedCourse.courseCode} is a ${selectedCourse.offeringSeason.join(' and ')} course, so it can't be offered in ${selectedTerm.season}.`
                    : selectedCourse
                      ? `${selectedCourse.courseName} · ${selectedCourse.creditHours ?? '?'} credit hours`
                      : existing.status === 'error'
                        ? 'Could not check which courses this term already offers. The server will still check.'
                        : 'Courses already offered in this term, or taught in the other season, are greyed out.'
                }
              >
                <option value="">{courses.status === 'loading' ? 'Loading courses…' : 'Choose a course'}</option>
                {courses.data.map((course) => (
                  <option key={course._id} value={course._id} disabled={offeredIds.has(course._id) || wrongSeason(course, selectedTerm)}>
                    {course.courseCode} · {course.courseName}
                    {offeredIds.has(course._id)
                      ? ' (already offered)'
                      : wrongSeason(course, selectedTerm)
                        ? ` (${course.offeringSeason.join(' and ')} only)`
                        : ''}
                  </option>
                ))}
              </Field>
            </div>

            <div className="g2 nof-grid">
              <Field
                id="nof-instructors"
                label="Assigned instructors"
                value={form.instructors}
                onChange={(event) => setField('instructors', event.target.value)}
                placeholder="e.g. Dr. Amr Talaat, Dr. Heba Farouk"
                help="Separate several names with commas."
                autoComplete="off"
                error={errors['nof-instructors']}
              />
              <Field
                id="nof-status"
                label="Publication status"
                as="select"
                value={form.publicationStatus}
                onChange={(event) => setField('publicationStatus', event.target.value)}
                help="Only a published offering can be scheduled for students in this term."
                error={errors['nof-status']}
              >
                <option value="Unpublished">Unpublished (draft)</option>
                <option value="Published">Published</option>
              </Field>
            </div>

            <fieldset className="nof-fieldset">
              <legend className="px">Eligible groups</legend>
              <span className="help">
                Which majors and semesters may take this offering. Filled from the curriculum (catalogue) when you pick a course; change them if needed.
              </span>
              {form.eligibleGroups.map((group, index) => (
                <div key={group.key} className="row wrap nof-group">
                  <Field
                    id={`grp-${group.key}-major`}
                    label={`Group ${index + 1} major`}
                    as="select"
                    value={group.major}
                    onChange={(event) => updateGroup(group.key, 'major', event.target.value)}
                    error={errors[`grp-${group.key}-major`]}
                  >
                    <option value="">Choose a major</option>
                    {MAJORS.map((major) => (
                      <option key={major} value={major}>
                        {major}
                      </option>
                    ))}
                  </Field>
                  <Field
                    id={`grp-${group.key}-sem`}
                    label={`Group ${index + 1} semester`}
                    as="select"
                    value={group.semester}
                    onChange={(event) => updateGroup(group.key, 'semester', event.target.value)}
                    error={errors[`grp-${group.key}-sem`]}
                  >
                    <option value="">Choose a semester</option>
                    {SEMESTERS.map((semester) => (
                      <option key={semester} value={String(semester)}>
                        Semester {semester}
                      </option>
                    ))}
                  </Field>
                  <button type="button" className="btn sm nof-remove" onClick={() => removeGroup(group.key)} aria-label={`Remove eligible group ${index + 1}`}>
                    <i className="ic ic-x" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              ))}
              <div>
                <button id="nof-add-group" type="button" className="btn sm" onClick={addGroup}>
                  <i className="ic ic-plus" aria-hidden="true" />
                  Add eligible group
                </button>
              </div>
              <InlineError text={errors['nof-add-group']} />
            </fieldset>
          </div>
        </Window>

        <Window
          title={`Slots (${form.slots.length})`}
          icon="cal"
          bodyClassName="win-b col"
          footer={
            <span className="mut">
              A group that meets more than once a week has one slot per session: use Add session. Assigned-student count and remaining capacity are set by the system: a new group has 0 students, so its remaining capacity equals its maximum capacity.
            </span>
          }
        >
          {form.slots.length === 0 && (
            <div className="empty">
              <b className="px">No slots yet</b>
              <br />
              Add the lecture, tutorial and lab groups of this offering.
            </div>
          )}

          {form.slots.map((slot) => {
            const at = `slot-${slot.key}`;
            const style = SLOT_STYLE[slot.type];
            // "session 2 of 2" when the same group meets more than once a week.
            const sessions = form.slots.filter((s) => s.type === slot.type && String(s.groupNumber).trim() === String(slot.groupNumber).trim());
            const session = sessions.length > 1 ? ` · session ${sessions.indexOf(slot) + 1} of ${sessions.length}` : "";
            return (
              <section key={slot.key} className="win in nof-slot" aria-labelledby={`${at}-title`}>
                <div className="win-t">
                  <span className="t" id={`${at}-title`}>
                    <span className={`chip plain ${style?.chip || ''}`}>{style?.tag || 'SLOT'}</span>
                    {slot.type} group {slot.groupNumber || '?'}
                    {session}
                  </span>
                  <button
                    type="button"
                    className="btn sm nof-session"
                    onClick={() => addSession(slot.key)}
                    aria-label={`Add another session of ${slot.type} group ${slot.groupNumber}`}
                  >
                    <i className="ic ic-plus" aria-hidden="true" />
                    Add session
                  </button>
                  <button type="button" className="btn sm nof-remove" onClick={() => removeSlot(slot.key)} aria-label={`Remove ${slot.type} group ${slot.groupNumber}${session}`}>
                    <i className="ic ic-x" aria-hidden="true" />
                    Remove
                  </button>
                </div>
                <div className="win-b nof-slot-grid">
                  <Field id={`${at}-type`} label="Type" as="select" value={slot.type} onChange={(event) => updateSlot(slot.key, 'type', event.target.value)} error={errors[`${at}-type`]}>
                    {SLOT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </Field>
                  <Field
                    id={`${at}-group`}
                    label="Group number"
                    inputMode="numeric"
                    value={slot.groupNumber}
                    onChange={(event) => updateSlot(slot.key, 'groupNumber', event.target.value)}
                    error={errors[`${at}-group`]}
                  />
                  <Field id={`${at}-day`} label="Day" as="select" value={slot.day} onChange={(event) => updateSlot(slot.key, 'day', event.target.value)} error={errors[`${at}-day`]}>
                    <option value="">Choose a day</option>
                    {DAYS.map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </Field>
                  <Field
                    id={`${at}-time`}
                    label="Time"
                    as="select"
                    value={slot.period === '' ? '' : String(slot.period)}
                    onChange={(event) => updateSlot(slot.key, 'period', event.target.value === '' ? '' : Number(event.target.value))}
                    error={errors[`${at}-time`]}
                  >
                    <option value="">Choose a period</option>
                    {PERIODS.map((period, index) => (
                      <option key={period.startTime} value={String(index)}>
                        {period.label} · {period.startTime}–{period.endTime}
                      </option>
                    ))}
                  </Field>
                  <Field
                    id={`${at}-room`}
                    label="Room"
                    value={slot.room}
                    onChange={(event) => updateSlot(slot.key, 'room', event.target.value)}
                    placeholder="H14"
                    autoComplete="off"
                    error={errors[`${at}-room`]}
                  />
                  <Field
                    id={`${at}-cap`}
                    label="Maximum capacity"
                    inputMode="numeric"
                    value={slot.maxCapacity}
                    onChange={(event) => updateSlot(slot.key, 'maxCapacity', event.target.value)}
                    help={
                      isWholeNumber(slot.maxCapacity) && Number(slot.maxCapacity) >= 1 && Number(slot.maxCapacity) <= MAX_CAPACITY
                        ? `Assigned students: 0 · Remaining: ${Number(slot.maxCapacity)} (set by the system)`
                        : undefined
                    }
                    error={errors[`${at}-cap`]}
                  />
                </div>
              </section>
            );
          })}

          <div className="row wrap" style={{ gap: 8 }}>
            {SLOT_TYPES.map((type) => (
              <button key={type} id={`nof-add-${type}`} type="button" className="btn sm" onClick={() => addSlot(type)}>
                <i className="ic ic-plus" aria-hidden="true" />
                Add {type.toLowerCase()}
              </button>
            ))}
          </div>
          <InlineError text={errors['nof-add-Lecture']} />
        </Window>

        <div className="row wrap nof-actions">
          <Link className="btn" to={backTo}>
            Cancel
          </Link>
          <span className="sp" />
          {blocked && <span className="help">{blockedReason}</span>}
          <button type="submit" className="btn pri" disabled={blocked || submitting}>
            <i className="ic ic-check" aria-hidden="true" />
            {submitting ? 'Creating…' : 'Create offering'}
          </button>
        </div>
      </form>
    </Shell>
  );
}
