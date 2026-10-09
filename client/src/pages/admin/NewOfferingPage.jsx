import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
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
// Lectures are named by their group, tutorials and labs by their number: "group 2 lecture", "tutorial 23", "lab 23".
const slotName = (slot) => (slot.type === 'Lecture' ? `group ${slot.groupNumber} lecture` : `${slot.type.toLowerCase()} ${slot.groupNumber}`);
const NUMBER_LABEL = { Lecture: 'Group number', Tutorial: 'Tutorial number', Lab: 'Lab number' };
// Card title: "Lecture · group 2", "Tutorial 23 · group 2" (the group whose lectures it attends).
function slotTitle(slot) {
  const number = String(slot.groupNumber).trim() || '?';
  if (slot.type === 'Lecture') return `Lecture · group ${number}`;
  return `${slot.type} ${number}${slot.lectureGroup ? ` · group ${slot.lectureGroup}` : ''}`;
}
// The offering's complete eligible groups, as "CS-7" keys and labels.
const groupKey = (g) => `${g.major}-${g.semester}`;
const eligibleKeysOf = (form) => form.eligibleGroups.filter((g) => MAJORS.includes(g.major) && g.semester).map(groupKey);
const keyLabel = (key) => key.replace('-', ' semester ');
// The group numbers of the offering's lectures, e.g. [1, 2].
const lectureGroupsOf = (slots) =>
  [...new Set(slots.filter((s) => s.type === 'Lecture' && isWholeNumber(s.groupNumber)).map((s) => Number(s.groupNumber)))].sort((a, b) => a - b);
const periodText = (index) => (PERIODS[index] ? `${PERIODS[index].startTime}–${PERIODS[index].endTime}` : '');

// Edit mode (req 25): the saved offering as form state. Existing slots keep their id and assigned count.
function toForm(offering) {
  return {
    academicTerm: offering.academicTerm?._id || offering.academicTerm || '',
    course: offering.course?._id || offering.course || '',
    instructors: (offering.instructors || []).join(', '),
    publicationStatus: offering.publicationStatus || 'Unpublished',
    eligibleGroups: (offering.eligibleGroups || []).map((g) => ({ key: newKey(), major: g.major, semester: String(g.semester) })),
    slots: (offering.slots || []).map((slot) => {
      const period = PERIODS.findIndex((p) => p.startTime === slot.startTime && p.endTime === slot.endTime);
      const groups = (offering.eligibleGroups || []).map(groupKey);
      // A lecture saved before the eligible-group link: with one eligible group it can only be that one.
      const attendees = slot.eligibleGroups?.length ? slot.eligibleGroups.map(groupKey) : slot.type === 'Lecture' && groups.length === 1 ? groups : [];
      return {
        key: newKey(),
        id: slot._id,
        assignedCount: slot.assignedCount ?? 0,
        type: slot.type,
        groupNumber: String(slot.groupNumber ?? ''),
        lectureGroup: slot.lectureGroup != null ? String(slot.lectureGroup) : '',
        attendees,
        day: slot.day || '',
        period: period >= 0 ? period : '',
        room: slot.room || '',
        maxCapacity: String(slot.maxCapacity ?? '')
      };
    })
  };
}
// The form slots of toForm() remember where they were, so edit mode only re-checks what moved.
function withOrigin(form) {
  return {
    ...form,
    slots: form.slots.map((slot) => ({ ...slot, orig: { day: slot.day, period: slot.period, room: slot.room, groupNumber: slot.groupNumber, lectureGroup: slot.lectureGroup } }))
  };
}
const sameList = (a, b) => [...a].sort().join('|') === [...b].sort().join('|');
const attendeesToGroups = (keys) => keys.map((k) => ({ major: k.split('-')[0], semester: Number(k.split('-')[1]) }));

// Edit mode (req 25): only what changed, in the PATCH shape. Existing slots send { _id, ...changed fields };
// new slots are sent whole (no _id). Returns {} when nothing changed.
function changedFields(form, saved) {
  const body = {};
  const instructors = parseInstructors(form.instructors);
  if (!sameList(instructors, saved.instructors || [])) body.instructors = instructors;
  const groups = form.eligibleGroups.filter((g) => MAJORS.includes(g.major) && g.semester).map(groupKey);
  if (!sameList(groups, (saved.eligibleGroups || []).map(groupKey))) body.eligibleGroups = attendeesToGroups(groups);

  const hasLectures = lectureGroupsOf(form.slots).length > 0;
  const slots = [];
  for (const slot of form.slots) {
    const time = PERIODS[slot.period];
    if (!slot.id) {
      slots.push({
        type: slot.type,
        groupNumber: Number(slot.groupNumber),
        ...(slot.type !== 'Lecture' && hasLectures && slot.lectureGroup ? { lectureGroup: Number(slot.lectureGroup) } : {}),
        ...(slot.type === 'Lecture' && slot.attendees.length > 0 ? { eligibleGroups: attendeesToGroups(slot.attendees) } : {}),
        day: slot.day,
        startTime: time?.startTime,
        endTime: time?.endTime,
        room: slot.room.trim(),
        maxCapacity: Number(slot.maxCapacity)
      });
      continue;
    }
    const before = (saved.slots || []).find((x) => x._id === slot.id);
    if (!before) continue;
    const change = {};
    if (Number(slot.groupNumber) !== before.groupNumber) change.groupNumber = Number(slot.groupNumber);
    if (slot.type !== 'Lecture' && hasLectures && slot.lectureGroup && Number(slot.lectureGroup) !== before.lectureGroup) {
      change.lectureGroup = Number(slot.lectureGroup);
    }
    if (slot.type === 'Lecture' && slot.attendees.length > 0 && !sameList(slot.attendees, (before.eligibleGroups || []).map(groupKey))) {
      change.eligibleGroups = attendeesToGroups(slot.attendees);
    }
    if (slot.day !== before.day) change.day = slot.day;
    if (time && (time.startTime !== before.startTime || time.endTime !== before.endTime)) {
      change.startTime = time.startTime;
      change.endTime = time.endTime;
    }
    if (slot.room.trim() !== before.room) change.room = slot.room.trim();
    if (Number(slot.maxCapacity) !== before.maxCapacity) change.maxCapacity = Number(slot.maxCapacity);
    if (Object.keys(change).length > 0) slots.push({ _id: slot.id, ...change });
  }
  if (slots.length > 0) body.slots = slots;
  return body;
}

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

  const lectureGroups = lectureGroupsOf(form.slots);
  const eligibleKeys = eligibleKeysOf(form);
  form.slots.forEach((slot) => {
    if (slot.type !== 'Lecture' || eligibleKeys.length === 0) return;
    const at = `slot-${slot.key}`;
    const foreign = (slot.attendees || []).filter((k) => !eligibleKeys.includes(k));
    const sameGroup = form.slots.find((s) => s.type === 'Lecture' && s !== slot && String(s.groupNumber).trim() === String(slot.groupNumber).trim());
    if (!slot.attendees || slot.attendees.length === 0) {
      errors[`${at}-elig`] = `Tick the eligible groups that attend ${slotName(slot)}.`;
    } else if (foreign.length > 0) {
      errors[`${at}-elig`] = `${foreign.map(keyLabel).join(', ')} is no longer an eligible group of this offering. Untick it.`;
    } else if (sameGroup && form.slots.indexOf(sameGroup) < form.slots.indexOf(slot) && [...sameGroup.attendees].sort().join('|') !== [...slot.attendees].sort().join('|')) {
      errors[`${at}-elig`] = `The other session of ${slotName(slot)} has different eligible groups. Give all of group ${slot.groupNumber}'s sessions the same ones.`;
    }
  });
  if (lectureGroups.length > 0 && eligibleKeys.length > 0) {
    const covered = new Set(form.slots.filter((s) => s.type === 'Lecture').flatMap((s) => s.attendees || []));
    const missing = eligibleKeys.filter((k) => !covered.has(k));
    if (missing.length > 0) {
      errors['nof-add-Lecture'] = `${missing.map(keyLabel).join(', ')} ${missing.length === 1 ? 'has' : 'have'} no lecture group. Tick ${missing.length === 1 ? 'it' : 'them'} on a lecture, or add a lecture for ${missing.length === 1 ? 'it' : 'them'}.`;
    }
  }
  form.slots.forEach((slot, index) => {
    const at = `slot-${slot.key}`;
    if (!isWholeNumber(slot.groupNumber) || Number(slot.groupNumber) < 1 || Number(slot.groupNumber) > MAX_GROUP) {
      errors[`${at}-group`] = `${NUMBER_LABEL[slot.type]} must be a whole number from 1 to ${MAX_GROUP}.`;
    }
    // Tutorials and labs belong to a group (lecture group) whose lectures their students attend.
    // Tutorial N and lab N are the same students, so they belong to the same group.
    if (slot.type !== 'Lecture' && lectureGroups.length > 0 && !errors[`${at}-group`]) {
      const partner = form.slots
        .slice(0, index)
        .find((s) => s.type !== 'Lecture' && String(s.groupNumber).trim() === String(slot.groupNumber).trim() && s.lectureGroup);
      if (!slot.lectureGroup) {
        errors[`${at}-lgroup`] = `Choose the group ${slotName(slot)} belongs to.`;
      } else if (!lectureGroups.includes(Number(slot.lectureGroup))) {
        errors[`${at}-lgroup`] = `There is no group ${slot.lectureGroup} lecture. Choose one of: ${lectureGroups.join(', ')}.`;
      } else if (partner && partner.lectureGroup !== slot.lectureGroup) {
        errors[`${at}-lgroup`] = `${slotName(partner)} belongs to group ${partner.lectureGroup}. Tutorial ${slot.groupNumber} and lab ${slot.groupNumber} are the same students, so use group ${partner.lectureGroup} here too.`;
      }
    }
    if (!DAYS.includes(slot.day)) errors[`${at}-day`] = 'Choose a day from Saturday to Thursday.';
    if (!PERIODS[slot.period]) errors[`${at}-time`] = 'Choose one of the five teaching periods.';
    if (!slot.room.trim()) errors[`${at}-room`] = 'Enter the room, for example H14 or C7.201.';
    else if (slot.room.trim().length > MAX_ROOM_LENGTH) errors[`${at}-room`] = `Room must be at most ${MAX_ROOM_LENGTH} characters.`;
    if (!isWholeNumber(slot.maxCapacity) || Number(slot.maxCapacity) < 1 || Number(slot.maxCapacity) > MAX_CAPACITY) {
      errors[`${at}-cap`] = `Maximum capacity must be a whole number from 1 to ${MAX_CAPACITY}.`;
    } else if (Number(slot.maxCapacity) < (slot.assignedCount || 0)) {
      errors[`${at}-cap`] = `${slot.assignedCount} students are already assigned, so the maximum can't be below ${slot.assignedCount}.`;
    }

    // A group may meet more than once a week (two lectures, a double lab): one slot per session.
    // Its sessions just can't be at the same time.
    // Edit mode (req 25): a saved session that didn't move isn't re-checked against other unmoved ones
    // (old data may already have a clash; the server also only reports clashes the edit introduces).
    const settled = (x) =>
      Boolean(x.orig) && x.orig.day === x.day && x.orig.period === x.period && sameRoom(x.orig.room, x.room) &&
      x.orig.groupNumber === x.groupNumber && x.orig.lectureGroup === x.lectureGroup;
    const both = (other) => settled(other) && settled(slot);
    const earlier = form.slots.slice(0, index);
    const sameGroup = (s) => s.type === slot.type && String(s.groupNumber).trim() === String(slot.groupNumber).trim();
    const sameTime = (s) => DAYS.includes(slot.day) && PERIODS[slot.period] && s.day === slot.day && s.period === slot.period;
    if (!errors[`${at}-group`] && earlier.some((s) => sameGroup(s) && sameTime(s) && !both(s))) {
      errors[`${at}-time`] = `${slotName(slot)} already meets on ${slot.day} ${periodText(slot.period)}. Pick another time for this session.`;
    }
    // A tutorial or lab can't be at the same time as its group's lectures: its students attend them.
    const ownLecture = slot.type !== 'Lecture' && slot.lectureGroup
      ? form.slots.find((s) => s.type === 'Lecture' && String(s.groupNumber).trim() === String(slot.lectureGroup) && sameTime(s) && !both(s))
      : null;
    if (!errors[`${at}-time`] && ownLecture) {
      errors[`${at}-time`] = `${slotName(slot)} belongs to group ${slot.lectureGroup}, whose lecture is on ${slot.day} ${periodText(slot.period)}. Pick another time.`;
    }
    // Tutorial N and lab N are the same students, so they can't be at the same time.
    const partnerAtSameTime = slot.type !== 'Lecture'
      ? earlier.find((s) => s.type !== 'Lecture' && s.type !== slot.type && String(s.groupNumber).trim() === String(slot.groupNumber).trim() && sameTime(s) && !both(s))
      : null;
    if (!errors[`${at}-time`] && partnerAtSameTime) {
      errors[`${at}-time`] = `${slotName(partnerAtSameTime)} is also on ${slot.day} ${periodText(slot.period)}, and tutorial ${slot.groupNumber} and lab ${slot.groupNumber} are the same students. Pick another time.`;
    }

    const placed = DAYS.includes(slot.day) && PERIODS[slot.period] && slot.room.trim();
    if (!placed || errors[`${at}-room`]) return;
    const startTime = PERIODS[slot.period].startTime;
    const clashHere = earlier.find((s) => s.day === slot.day && s.period === slot.period && sameRoom(s.room, slot.room) && !both(s));
    if (clashHere) {
      errors[`${at}-room`] = `Room ${slot.room.trim()} is already used by ${slotName(clashHere)} on ${slot.day} ${periodText(slot.period)}.`;
      return;
    }
    if (settled(slot)) return; // a saved session that didn't move keeps its room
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

// Admin offering form. req 22: create a course offering for one term with its lecture, tutorial and lab slots
// (/admin/offerings/new). req 25: update one (/admin/offerings/:offeringId/edit): the term, course and
// publication status stay as they are, existing slots keep their type, and only the changes are sent.
export default function NewOfferingPage() {
  const { offeringId } = useParams();
  const isEdit = Boolean(offeringId);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedTerm = searchParams.get('term') || '';
  const summaryRef = useRef(null);

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [courses, setCourses] = useState({ status: 'loading', data: [], error: '' });
  const [existing, setExisting] = useState({ status: 'idle', data: [] });
  const [saved, setSaved] = useState({ status: isEdit ? 'loading' : 'idle', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState({
    academicTerm: '',
    course: '',
    instructors: '',
    publicationStatus: 'Unpublished',
    eligibleGroups: [],
    slots: []
  });
  // In edit mode the eligible groups are the saved ones, never refilled from the catalogue.
  const [groupsTouched, setGroupsTouched] = useState(isEdit);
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

  // Edit mode: the offering as it is saved now, to fill the form and to see what changed.
  useEffect(() => {
    if (!isEdit) return undefined;
    const controller = new AbortController();
    setSaved((prev) => ({ ...prev, status: 'loading', error: '' }));
    offeringsApi
      .detail(offeringId, { signal: controller.signal })
      .then((data) => {
        setSaved({ status: 'ready', data, error: '' });
        setForm(withOrigin(toForm(data)));
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setSaved({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [isEdit, offeringId, reloadKey]);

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
      .then((data) => setExisting({ status: 'ready', data: (data || []).filter((o) => o._id !== offeringId) }))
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
  const backTo = isEdit ? `/admin/offerings/${offeringId}` : form.academicTerm ? `/admin/offerings?term=${form.academicTerm}` : '/admin/offerings';
  const changes = isEdit && saved.data ? changedFields(form, saved.data) : null;
  const unchanged = isEdit && changes && Object.keys(changes).length === 0;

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
      // A new tutorial or lab belongs to the only group there is; with several groups the admin picks one.
      const groups = lectureGroupsOf(prev.slots);
      const lectureGroup = type !== 'Lecture' && groups.length === 1 ? String(groups[0]) : '';
      // A new lecture is for every eligible group (CS and DMET usually share lectures); untick the others.
      const attendees = type === 'Lecture' ? eligibleKeysOf(prev) : [];
      return { ...prev, slots: [...prev.slots, { key, type, groupNumber, lectureGroup, attendees, day: '', period: '', room: '', maxCapacity: String(DEFAULT_CAPACITY[type]) }] };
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
      const { type, groupNumber, lectureGroup, attendees, room, maxCapacity } = prev.slots[index];
      const copy = { key: copyKey, type, groupNumber, lectureGroup, attendees: [...(attendees || [])], day: "", period: "", room, maxCapacity, assignedCount: 0 };
      return { ...prev, slots: [...prev.slots.slice(0, index + 1), copy, ...prev.slots.slice(index + 1)] };
    });
    requestAnimationFrame(() => document.getElementById(`slot-${copyKey}-day`)?.focus());
  };
  const toggleAttendee = (key, groupId) =>
    setForm((prev) => ({
      ...prev,
      slots: prev.slots.map((s) => {
        if (s.key !== key) return s;
        const list = s.attendees || [];
        return { ...s, attendees: list.includes(groupId) ? list.filter((k) => k !== groupId) : [...list, groupId] };
      })
    }));
  const updateSlot = (key, name, value) =>
    setForm((prev) => ({ ...prev, slots: prev.slots.map((s) => (s.key === key ? { ...s, [name]: value } : s)) }));
  const removeSlot = (key) => setForm((prev) => ({ ...prev, slots: prev.slots.filter((s) => s.key !== key) }));

  const showSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isEdit && (unchanged || blocked || submitting)) return;
    const found = validate(form, context);
    setSubmitted(true);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length > 0) {
      showSummary();
      return;
    }

    if (isEdit) {
      setSubmitting(true);
      try {
        const updated = await offeringsApi.update(offeringId, changes);
        // warnings: e.g. a new session joined a group's template, whose students must be assigned again (req 30).
        navigate(`/admin/offerings/${offeringId}`, {
          replace: true,
          state: { toast: `${selectedCourse?.courseCode || 'The offering'} was updated.`, warnings: updated?.warnings || [] }
        });
      } catch (err) {
        setServerError(`The changes were not saved. ${err.message}`);
        setSubmitting(false);
        showSummary();
      }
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
        ...(s.type !== 'Lecture' && lectureGroupsOf(form.slots).length > 0 && s.lectureGroup ? { lectureGroup: Number(s.lectureGroup) } : {}),
        day: s.day,
        startTime: PERIODS[s.period].startTime,
        endTime: PERIODS[s.period].endTime,
        room: s.room.trim(),
        maxCapacity: Number(s.maxCapacity),
        ...(s.type === 'Lecture' && (s.attendees || []).length > 0
          ? { eligibleGroups: s.attendees.map((k) => ({ major: k.split('-')[0], semester: Number(k.split('-')[1]) })) }
          : {})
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
    ...form.slots.flatMap((s) => ['group', 'lgroup', 'elig', 'day', 'time', 'room', 'cap'].map((f) => `slot-${s.key}-${f}`))
  ];
  const summaryItems = errorOrder.filter((id) => errors[id]).map((id) => ({ id, text: errors[id] }));

  const blocked = terms.status !== 'ready' || courses.status !== 'ready' || (isEdit && saved.status !== 'ready');
  const blockedReason =
    terms.status === 'error' || courses.status === 'error'
      ? `The terms or the course catalogue could not be loaded, so the offering cannot be ${isEdit ? 'saved' : 'created'} yet.`
      : isEdit && saved.status === 'error'
        ? 'This offering could not be loaded.'
        : 'Loading the terms and the course catalogue…';
  const unsaved = useUnsavedChanges(form, 'this offering');
  return (
    <Shell
      onBack={unsaved.guard} 
      path={['ADMINISTRATOR', 'OFFERINGS', isEdit ? 'EDIT_OFFERING' : 'NEW_OFFERING']}
      backTo={backTo}
      tip={
        isEdit
          ? 'Change what you need and save. Only the changes are sent; existing sessions keep their students.'
          : 'Pick the course and term, then add each lecture, tutorial and lab group with its time, room and seats.'
      }
      keybar={[
        { label: 'TERM', value: termLabel(selectedTerm) },
        { label: 'SLOTS', value: `${form.slots.length}` },
        { label: 'STATUS', value: form.publicationStatus }
      ]}
    >
      <PageHead
        title={isEdit ? 'Edit offering' : 'New offering'}
        subtitle={
          isEdit
            ? `Update ${selectedCourse?.courseCode || 'this offering'}${selectedTerm ? ` in ${termLabel(selectedTerm)}` : ''}: instructors, eligible groups and slots.`
            : 'Offer a catalogue course in one term, with its lecture, tutorial and lab slots.'
        }
      />

      {terms.status === 'error' && <ErrorAlert title="Could not load terms" message={terms.error} onRetry={() => setReloadKey((k) => k + 1)} />}
      {courses.status === 'error' && (
        <ErrorAlert title="Could not load the course catalogue" message={courses.error} onRetry={() => setReloadKey((k) => k + 1)} />
      )}

      {isEdit && saved.status === 'error' ? (
        <div className="col" style={{ gap: 16 }}>
          <ErrorAlert title="Could not open this offering" message={saved.error} onRetry={() => setReloadKey((k) => k + 1)} />
          <div>
            <Link className="btn" to="/admin/offerings">
              <i className="ic ic-left" aria-hidden="true" />
              Back to the offerings
            </Link>
          </div>
        </div>
      ) : isEdit && saved.status !== 'ready' ? (
        <Window title="Offering" icon="book">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      ) : (
       <form className="col nof-form" onSubmit={handleSubmit} {...unsaved.formProps} noValidate aria-label={isEdit ? 'Edit offering' : 'New offering'}>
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
                disabled={isEdit || terms.status !== 'ready'}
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
                disabled={isEdit || courses.status !== 'ready'}
                error={errors['nof-course']}
                help={
                  isEdit
                    ? `${selectedCourse ? `${selectedCourse.courseName} · ` : ''}The term and course of an offering can't change.`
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
            {!isEdit && seasonMismatch && (
              <div className="alert warn" role="status">
                <i className="ic ic-warn" aria-hidden="true" />
                <span>
                  {selectedCourse.courseCode} is a {selectedCourse.offeringSeason.join(' and ')} course, so it can&apos;t be offered in {selectedTerm.season}. Pick
                  another course or term.
                </span>
              </div>
            )}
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
                disabled={isEdit}
                help={
                  isEdit
                    ? 'Publishing and unpublishing is a separate action (req 27), so it is not changed here.'
                    : 'Only a published offering can be scheduled for students in this term.'
                }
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
              A lecture is named by its group (group 2), a tutorial or lab by its number (tutorial 23, lab 23); each tutorial and lab belongs to the group whose lectures its students attend. A group that meets more than once a week has one slot per session: use Add session. Assigned-student count and remaining capacity are set by the system: a new group has 0 students, so its remaining capacity equals its maximum capacity.
            </span>
          }
        >
          {form.slots.length === 0 && (
            <div className="empty">
              <b className="px">No slots yet</b>
              <br />
              Add the lectures of each group, then the tutorials and labs with the group they belong to.
            </div>
          )}

          {form.slots.map((slot) => {
            const at = `slot-${slot.key}`;
            const formLectureGroups = lectureGroupsOf(form.slots);
            const style = SLOT_STYLE[slot.type];
            // "session 2 of 2" when the same group meets more than once a week.
            const sessions = form.slots.filter((s) => s.type === slot.type && String(s.groupNumber).trim() === String(slot.groupNumber).trim());
            const session = sessions.length > 1 ? ` · session ${sessions.indexOf(slot) + 1} of ${sessions.length}` : "";
            return (
              <section key={slot.key} className="win in nof-slot" aria-labelledby={`${at}-title`}>
                <div className="win-t">
                  <span className="t" id={`${at}-title`}>
                    <span className={`chip plain ${style?.chip || ''}`}>{style?.tag || 'SLOT'}</span>
                    {slotTitle(slot)}
                    {session}
                  </span>
                  <button
                    type="button"
                    className="btn sm nof-session"
                    onClick={() => addSession(slot.key)}
                    aria-label={`Add another session of ${slotName(slot)}`}
                  >
                    <i className="ic ic-plus" aria-hidden="true" />
                    Add session
                  </button>
                  {slot.id ? (
                    <span className="chip plain nof-saved" title="Saved sessions are deleted from the offering's page (Delete in the slots table).">
                      Saved
                    </span>
                  ) : (
                    <button type="button" className="btn sm nof-remove" onClick={() => removeSlot(slot.key)} aria-label={`Remove ${slotName(slot)}${session}`}>
                      <i className="ic ic-x" aria-hidden="true" />
                      Remove
                    </button>
                  )}
                </div>
                {/* The type is fixed by the button that added the slot (Add lecture / tutorial / lab) and shown in the title. */}
                <div className="win-b nof-slot-grid">
                  <Field
                    id={`${at}-group`}
                    label={NUMBER_LABEL[slot.type]}
                    inputMode="numeric"
                    value={slot.groupNumber}
                    onChange={(event) => updateSlot(slot.key, 'groupNumber', event.target.value)}
                    error={errors[`${at}-group`]}
                  />
                  {slot.type !== 'Lecture' && formLectureGroups.length > 0 && (
                    <Field
                      id={`${at}-lgroup`}
                      label="Group"
                      as="select"
                      value={slot.lectureGroup}
                      onChange={(event) => updateSlot(slot.key, 'lectureGroup', event.target.value)}
                      help={`The group whose lectures ${slotName(slot)} attends.`}
                      error={errors[`${at}-lgroup`]}
                    >
                      <option value="">Choose a group</option>
                      {formLectureGroups.map((group) => (
                        <option key={group} value={String(group)}>
                          Group {group}
                        </option>
                      ))}
                    </Field>
                  )}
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
                        ? `Assigned students: ${slot.assignedCount || 0} · Remaining: ${Math.max(0, Number(slot.maxCapacity) - (slot.assignedCount || 0))} (set by the system)`
                        : undefined
                    }
                    error={errors[`${at}-cap`]}
                  />
                  {slot.type === 'Lecture' && eligibleKeysOf(form).length > 0 && (
                    <fieldset className={`nof-attend ${errors[`${at}-elig`] ? 'err' : ''}`.trim()}>
                      <legend className="lbl">Eligible groups attending</legend>
                      <div className="row wrap" style={{ gap: '4px 20px' }}>
                        {eligibleKeysOf(form).map((groupId, i) => (
                          <Checkbox
                            key={groupId}
                            id={i === 0 ? `${at}-elig` : `${at}-elig-${groupId}`}
                            checked={(slot.attendees || []).includes(groupId)}
                            onChange={() => toggleAttendee(slot.key, groupId)}
                          >
                            {keyLabel(groupId)}
                          </Checkbox>
                        ))}
                      </div>
                      <span className="help">Which students attend this group's lectures. CS and DMET can share a lecture.</span>
                      <InlineError text={errors[`${at}-elig`]} />
                    </fieldset>
                  )}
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
          <Link className="btn" to={backTo} onClick={unsaved.guardLink(() => navigate(backTo))}>
            Cancel
          </Link>
          <span className="sp" />
          {blocked && <span className="help">{blockedReason}</span>}
          {!blocked && unchanged && <span className="help">No changes to save yet.</span>}
          <button type="submit" className="btn pri" disabled={blocked || submitting || unchanged}>
            <i className="ic ic-check" aria-hidden="true" />
            {isEdit ? (submitting ? 'Saving…' : 'Save changes') : submitting ? 'Creating…' : 'Create offering'}
          </button>
        </div>
      </form>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
