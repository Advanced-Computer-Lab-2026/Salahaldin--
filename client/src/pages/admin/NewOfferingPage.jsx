import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Stepper from '../../components/s3/Stepper.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import useFitRows from '../../components/s3/useFitRows.js';
import '../../components/s3/s3.css';
import { fuzzyMatch } from '../../utils/s3search.js';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { coursesApi, offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { DAYS, MAJORS, PERIODS, SLOT_STYLE, SLOT_TYPES, defaultTerm, sortTerms, termLabel, wrongSeason } from '../../utils/offerings.js';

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
const slotName = (slot) => (slot.type === 'Lecture' ? `group ${slot.groupNumber} lecture` : `${slot.type.toLowerCase()} ${slot.groupNumber}`);
const NUMBER_LABEL = { Lecture: 'Group number', Tutorial: 'Tutorial number', Lab: 'Lab number' };
function slotTitle(slot) {
  const number = String(slot.groupNumber).trim() || '?';
  if (slot.type === 'Lecture') return `Lecture · group ${number}`;
  return `${slot.type} ${number}${slot.lectureGroup ? ` · group ${slot.lectureGroup}` : ''}`;
}
const groupKey = (g) => `${g.major}-${g.semester}`;
const eligibleKeysOf = (form) => form.eligibleGroups.filter((g) => MAJORS.includes(g.major) && g.semester).map(groupKey);
const keyLabel = (key) => key.replace('-', ' semester ');
const lectureGroupsOf = (slots) =>
  [...new Set(slots.filter((s) => s.type === 'Lecture' && isWholeNumber(s.groupNumber)).map((s) => Number(s.groupNumber)))].sort((a, b) => a - b);
const periodText = (index) => (PERIODS[index] ? `${PERIODS[index].startTime}–${PERIODS[index].endTime}` : '');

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
function withOrigin(form) {
  return {
    ...form,
    slots: form.slots.map((slot) => ({ ...slot, orig: { day: slot.day, period: slot.period, room: slot.room, groupNumber: slot.groupNumber, lectureGroup: slot.lectureGroup } }))
  };
}
const sameList = (a, b) => [...a].sort().join('|') === [...b].sort().join('|');
const attendeesToGroups = (keys) => keys.map((k) => ({ major: k.split('-')[0], semester: Number(k.split('-')[1]) }));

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
    const ownLecture = slot.type !== 'Lecture' && slot.lectureGroup
      ? form.slots.find((s) => s.type === 'Lecture' && String(s.groupNumber).trim() === String(slot.lectureGroup) && sameTime(s) && !both(s))
      : null;
    if (!errors[`${at}-time`] && ownLecture) {
      errors[`${at}-time`] = `${slotName(slot)} belongs to group ${slot.lectureGroup}, whose lecture is on ${slot.day} ${periodText(slot.period)}. Pick another time.`;
    }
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
    if (settled(slot)) return;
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
  const [groupsTouched, setGroupsTouched] = useState(isEdit);
  const [tried, setTried] = useState(false);
  const [step, setStep] = useState(0);
  const [triedStep, setTriedStep] = useState({});
  const [tab, setTab] = useState('ins');
  const [insQ, setInsQ] = useState('');
  const [courseQ, setCourseQ] = useState('');
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
  }, [reloadKey]);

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

  const errors = useMemo(() => validate(form, context), [form, context]);

  /* The same page serves New and Edit: start clean when the route switches between them. */
  const firstRoute = useRef(true);
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    setTried(false);
    setStep(0);
    setTriedStep({});
    setTab('ins');
    setInsQ('');
    setCourseQ('');
    setServerError('');
    setSubmitting(false);
    if (!offeringId) {
      setGroupsTouched(false);
      setSaved({ status: 'idle', data: null, error: '' });
      const chosen = terms.data.find((t) => t._id === requestedTerm) || defaultTerm(terms.data);
      setForm({ academicTerm: chosen?._id || '', course: '', instructors: '', publicationStatus: 'Unpublished', eligibleGroups: [], slots: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offeringId]);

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
      const groups = lectureGroupsOf(prev.slots);
      const lectureGroup = type !== 'Lecture' && groups.length === 1 ? String(groups[0]) : '';
      const attendees = type === 'Lecture' ? eligibleKeysOf(prev) : [];
      return { ...prev, slots: [...prev.slots, { key, type, groupNumber, lectureGroup, attendees, day: '', period: '', room: '', maxCapacity: String(DEFAULT_CAPACITY[type]) }] };
    });
    setTimeout(() => document.getElementById(`slot-${key}-day`)?.focus(), 0);
  };
  const addSession = (key) => {
    const copyKey = newKey();
    setForm((prev) => {
      const index = prev.slots.findIndex((s) => s.key === key);
      if (index < 0) return prev;
      const { type, groupNumber, lectureGroup, attendees, room, maxCapacity } = prev.slots[index];
      const copy = { key: copyKey, type, groupNumber, lectureGroup, attendees: [...(attendees || [])], day: "", period: "", room, maxCapacity, assignedCount: 0 };
      return { ...prev, slots: [...prev.slots.slice(0, index + 1), copy, ...prev.slots.slice(index + 1)] };
    });
    setTimeout(() => document.getElementById(`slot-${copyKey}-day`)?.focus(), 0);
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

  const slotKeys = (s) => ['group', 'lgroup', 'elig', 'day', 'time', 'room', 'cap'].map((f) => `slot-${s.key}-${f}`);
  const PART_KEYS = {
    course: ['nof-term', 'nof-course'],
    ins: ['nof-instructors'],
    grp: [...form.eligibleGroups.flatMap((g) => [`grp-${g.key}-major`, `grp-${g.key}-sem`]), 'nof-add-group'],
    slots: ['nof-add-Lecture', ...form.slots.flatMap(slotKeys)]
  };
  const badIn = (part) => PART_KEYS[part].filter((id) => errors[id]);
  const STEP_PARTS = [['course'], ['ins', 'grp'], ['slots']];
  const STEP_NAMES = ['Course and term', 'Teaching', 'Slots'];

  const blocked = terms.status !== 'ready' || courses.status !== 'ready' || (isEdit && saved.status !== 'ready');
  const blockedReason =
    terms.status === 'error' || courses.status === 'error'
      ? `The terms or the course catalogue could not load, so the offering can’t be ${isEdit ? 'saved' : 'created'} yet.`
      : 'Loading the terms and the course catalogue… Try again in a moment.';
  const unsaved = useUnsavedChanges(form, 'this offering');
  const slotsRef = useRef(null);
  useFitRows(slotsRef, [form.slots.length, tab, step, saved.status], 5);

  const focusId = (id) => setTimeout(() => document.getElementById(id)?.focus(), 0);

  const save = async () => {
    setServerError('');
    setSubmitting(true);
    if (isEdit) {
      try {
        const updated = await offeringsApi.update(offeringId, changes);
        navigate(`/admin/offerings/${offeringId}`, {
          replace: true,
          state: { toast: `${selectedCourse?.courseCode || 'The offering'} was updated.`, warnings: updated?.warnings || [] }
        });
      } catch (err) {
        setServerError(`The changes were not saved. ${err.message}`);
        setSubmitting(false);
        setTimeout(() => summaryRef.current?.focus(), 0);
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
    try {
      const created = await offeringsApi.create(body);
      navigate(created?._id ? `/admin/offerings/${created._id}` : `/admin/offerings?term=${form.academicTerm}`, {
        replace: true,
        state: { toast: `${selectedCourse?.courseCode || 'The offering'} was added to ${termLabel(selectedTerm)} as unpublished. Publish it before it can be scheduled.` }
      });
    } catch (err) {
      setServerError(`The offering was not created. ${err.message}`);
      setSubmitting(false);
      setTimeout(() => summaryRef.current?.focus(), 0);
    }
  };

  /* Edit: Save with a problem jumps to the first tab that has one. */
  const handleEditSubmit = (event) => {
    event.preventDefault();
    if (submitting) return;
    setTried(true);
    if (blocked || Object.keys(changes || {}).length === 0) return;
    const firstTab = ['ins', 'grp', 'slots'].find((p) => badIn(p).length);
    if (firstTab) {
      setTab(firstTab);
      focusId(badIn(firstTab)[0]);
      return;
    }
    save();
  };

  const handleStepSubmit = (event) => {
    event.preventDefault();
    if (submitting) return;
    setTriedStep((prev) => ({ ...prev, [step]: true }));
    const bad = STEP_PARTS[step].flatMap(badIn);
    if (bad.length) {
      focusId(bad[0]);
      return;
    }
    if (step < STEP_NAMES.length - 1) {
      setStep(step + 1);
      return;
    }
    if (blocked) return;
    save();
  };

  /* ----- pieces shared by the edit tabs and the wizard steps ----- */
  const chosenNames = parseInstructors(form.instructors);
  const knownNames = useMemo(
    () => [...new Set(existing.data.flatMap((o) => o.instructors || []))].sort(),
    [existing.data]
  );
  const insSugg = insQ.trim() ? knownNames.filter((n) => !chosenNames.includes(n) && fuzzyMatch(insQ, n)).slice(0, 6) : [];
  const setNames = (names) => setField('instructors', names.join(', '));
  const addName = (name) => {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (clean && !chosenNames.includes(clean)) setNames([...chosenNames, clean]);
    setInsQ('');
    focusId('nof-instructors');
  };

  const msg = (id, show) =>
    show && errors[id] ? (
      <span className="msg-err" key={id}>
        <i className="ic ic-warn" aria-hidden="true" />
        {errors[id]}
      </span>
    ) : null;

  const instructorsSec = (show) => (
    <div className="tf-sec">
      <div>
        <h2>Instructors</h2>
        <p>Who teaches it. Add as many as needed.</p>
      </div>
      <div className={`field${show && errors['nof-instructors'] ? ' err' : ''}`}>
        <label htmlFor="nof-instructors">Add an instructor</label>
        <div className="cf-combo">
          <input
            id="nof-instructors"
            type="text"
            autoComplete="off"
            spellCheck="false"
            placeholder="Type a name, then press Enter, e.g. Dr. Heba Farouk"
            value={insQ}
            role="combobox"
            aria-expanded={insSugg.length > 0}
            aria-controls="nof-ins-list"
            aria-invalid={Boolean(show && errors['nof-instructors'])}
            onChange={(e) => setInsQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addName(insSugg[0] || insQ);
              }
              if (e.key === 'Escape') setInsQ('');
            }}
          />
          {insSugg.length > 0 && (
            <ul className="cf-sugg" id="nof-ins-list" role="listbox">
              {insSugg.map((n) => (
                <li role="option" aria-selected="false" key={n}>
                  <button type="button" onClick={() => addName(n)}>
                    {n}
                  </button>
                </li>
              ))}
              {!insSugg.some((n) => n.toLowerCase() === insQ.trim().toLowerCase()) && (
                <li role="option" aria-selected="false">
                  <button type="button" onClick={() => addName(insQ)}>
                    Add “{insQ.trim()}” as a new name
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
        <span className="help">Names from this term’s other offerings are suggested. Press Enter to add the first one, or type a new name.</span>
        <div className="oe-chips">
          {chosenNames.map((n) => (
            <span className="chipx" key={n}>
              {n}
              <button type="button" aria-label={`Remove ${n}`} onClick={() => setNames(chosenNames.filter((x) => x !== n))}>
                ×
              </button>
            </span>
          ))}
        </div>
        {msg('nof-instructors', show)}
      </div>
    </div>
  );

  const groupsSec = (show) => (
    <div className="tf-sec">
      <div>
        <h2>Eligible groups</h2>
        <p>Which majors and semesters may take it. Filled from the catalogue; change them if needed.</p>
      </div>
      <div className="oe-groups">
        {form.eligibleGroups.map((g, i) => (
          <div className="oe-grp" key={g.key}>
            <span className="oe-gn">Group {i + 1}</span>
            <select
              id={`grp-${g.key}-major`}
              aria-label={`Group ${i + 1} major`}
              value={g.major}
              aria-invalid={Boolean(show && errors[`grp-${g.key}-major`])}
              onChange={(e) => updateGroup(g.key, 'major', e.target.value)}
            >
              <option value="">Choose a major</option>
              {MAJORS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <select
              id={`grp-${g.key}-sem`}
              aria-label={`Group ${i + 1} semester`}
              value={g.semester}
              aria-invalid={Boolean(show && errors[`grp-${g.key}-sem`])}
              onChange={(e) => updateGroup(g.key, 'semester', e.target.value)}
            >
              <option value="">Choose a semester</option>
              {SEMESTERS.map((n) => (
                <option key={n} value={String(n)}>
                  Semester {n}
                </option>
              ))}
            </select>
            <button type="button" className="btn sm" onClick={() => removeGroup(g.key)} aria-label={`Remove eligible group ${i + 1}`}>
              <i className="ic ic-x" aria-hidden="true" />
              Remove
            </button>
            {msg(`grp-${g.key}-major`, show)}
            {msg(`grp-${g.key}-sem`, show)}
          </div>
        ))}
        <button id="nof-add-group" type="button" className="btn sm" onClick={addGroup}>
          <i className="ic ic-plus" aria-hidden="true" />
          Add eligible group
        </button>
        {msg('nof-add-group', show)}
      </div>
    </div>
  );

  const slotsSec = (show) => {
    const lectureGroups = lectureGroupsOf(form.slots);
    const eligibleKeys = eligibleKeysOf(form);
    return (
      <div className="tf-sec oe-slots-sec">
        <div>
          <h2>Slots</h2>
          <p>
            One row per weekly session. A group that meets more than once a week gets one row per session: use + session. Seats taken are set by the system.
          </p>
        </div>
        <div>
          {form.slots.length > 0 && (
            <div className="cap oe-cap" aria-live="polite">
              <span>
                {form.slots.length} {form.slots.length === 1 ? 'slot' : 'slots'}
              </span>
            </div>
          )}
          <div className="oe-slots">
            {form.slots.length > 0 ? (
              <div className={`oe-sh s3x${isEdit ? '' : ' nw'}`}>
                <span>Type · number</span>
                <span>Day</span>
                <span>Time</span>
                <span>Room</span>
                <span>Capacity</span>
                {isEdit && <span>Taken</span>}
                <span />
              </div>
            ) : (
              <p className="cd-none">No slots yet. Add the lectures of each group first, then the tutorials and labs.</p>
            )}
            <div className="oe-sb" ref={slotsRef} tabIndex={form.slots.length ? 0 : -1} role="region" aria-label="Slots, scrolls">
              {form.slots.map((slot) => {
                const at = `slot-${slot.key}`;
                const style = SLOT_STYLE[slot.type];
                const bad = (f) => Boolean(show && errors[`${at}-${f}`]);
                const name = slotName(slot);
                return (
                  <div className={`oe-sr s3x${isEdit ? '' : ' nw'}`} key={slot.key}>
                    <span className="oe-k">
                      <span className={`chip ${style?.chip || ''}`.trim()}>{style?.tag || slot.type}</span>
                      <input
                        id={`${at}-group`}
                        className={`oe-num${bad('group') ? ' bad' : ''}`}
                        inputMode="numeric"
                        maxLength={2}
                        value={slot.groupNumber}
                        aria-label={NUMBER_LABEL[slot.type]}
                        aria-invalid={bad('group')}
                        onChange={(e) => updateSlot(slot.key, 'groupNumber', e.target.value.replace(/\D/g, '').slice(0, 2))}
                      />
                    </span>
                    <div className="oe-c">
                      <span className="oe-ml" aria-hidden="true">
                        Day
                      </span>
                      <select id={`${at}-day`} aria-label={`${name} day`} value={slot.day} aria-invalid={bad('day')} onChange={(e) => updateSlot(slot.key, 'day', e.target.value)}>
                        <option value="">Choose a day</option>
                        {DAYS.map((d) => (
                          <option key={d}>{d}</option>
                        ))}
                      </select>
                    </div>
                    <div className="oe-c tm">
                      <span className="oe-ml" aria-hidden="true">
                        Time
                      </span>
                      <select
                        id={`${at}-time`}
                        aria-label={`${name} time`}
                        value={slot.period === '' ? '' : String(slot.period)}
                        aria-invalid={bad('time')}
                        onChange={(e) => updateSlot(slot.key, 'period', e.target.value === '' ? '' : Number(e.target.value))}
                      >
                        <option value="">Choose a period</option>
                        {PERIODS.map((p, i) => (
                          <option key={p.startTime} value={String(i)}>
                            {p.label} · {p.startTime}–{p.endTime}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="oe-c">
                      <span className="oe-ml" aria-hidden="true">
                        Room
                      </span>
                      <input
                        id={`${at}-room`}
                        type="text"
                        placeholder="e.g. H14"
                        autoComplete="off"
                        className={bad('room') ? 'bad' : undefined}
                        aria-label={`${name} room`}
                        aria-invalid={bad('room')}
                        value={slot.room}
                        onChange={(e) => updateSlot(slot.key, 'room', e.target.value)}
                      />
                    </div>
                    <div className="oe-c">
                      <span className="oe-ml" aria-hidden="true">
                        Capacity
                      </span>
                      <input
                        id={`${at}-cap`}
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        className={bad('cap') ? 'bad' : undefined}
                        aria-label={`${name} capacity`}
                        aria-invalid={bad('cap')}
                        value={slot.maxCapacity}
                        onChange={(e) => updateSlot(slot.key, 'maxCapacity', e.target.value.replace(/\D/g, '').slice(0, 3))}
                      />
                    </div>
                    {isEdit && (
                      <div className="oe-c">
                        <span className="oe-ml" aria-hidden="true">
                          Taken
                        </span>
                        <span className="oe-tk">{slot.assignedCount || 0}</span>
                      </div>
                    )}
                    <span className="oe-acts">
                      <button type="button" className="btn sm" onClick={() => addSession(slot.key)} aria-label={`Add another session of ${name}`} title="Add another session">
                        <i className="ic ic-plus" aria-hidden="true" />
                      </button>
                      {slot.id ? (
                        <span className="oe-saved" title="Saved slots are deleted from the offering’s page.">
                          Saved
                        </span>
                      ) : (
                        <button type="button" className="btn sm" onClick={() => removeSlot(slot.key)} aria-label={`Remove ${name}`}>
                          <i className="ic ic-x" aria-hidden="true" />
                        </button>
                      )}
                    </span>
                    {slot.type !== 'Lecture' && lectureGroups.length > 0 && (
                      <div className="oe-more">
                        <label htmlFor={`${at}-lgroup`}>Belongs to</label>
                        <select id={`${at}-lgroup`} value={slot.lectureGroup} aria-invalid={bad('lgroup')} onChange={(e) => updateSlot(slot.key, 'lectureGroup', e.target.value)}>
                          <option value="">Choose a group</option>
                          {lectureGroups.map((g) => (
                            <option key={g} value={String(g)}>
                              Group {g}
                            </option>
                          ))}
                        </select>
                        <span className="help">The group whose lectures {name} attends.</span>
                      </div>
                    )}
                    {slot.type === 'Lecture' && eligibleKeys.length > 0 && (
                      <fieldset className={`oe-more${bad('elig') ? ' err' : ''}`}>
                        <legend>Attending</legend>
                        {eligibleKeys.map((gid, i) => {
                          const on = (slot.attendees || []).includes(gid);
                          return (
                            <label key={gid} className={`chk ck-box${on ? ' on' : ''}`}>
                              <input id={i === 0 ? `${at}-elig` : `${at}-elig-${gid}`} type="checkbox" checked={on} onChange={() => toggleAttendee(slot.key, gid)} />
                              {keyLabel(gid)}
                            </label>
                          );
                        })}
                      </fieldset>
                    )}
                    {slotKeys(slot).map((id) => msg(id, show))}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="row wrap oe-add">
            {SLOT_TYPES.map((type) => (
              <button key={type} id={`nof-add-${type}`} type="button" className="btn sm" onClick={() => addSlot(type)}>
                <i className="ic ic-plus" aria-hidden="true" />
                Add {type.toLowerCase()}
              </button>
            ))}
          </div>
          {msg('nof-add-Lecture', show)}
        </div>
      </div>
    );
  };

  /* course picker for the wizard's first step */
  const courseSugg = courseQ.trim() ? courses.data.filter((c) => fuzzyMatch(courseQ, `${c.courseCode} ${c.courseName}`)).slice(0, 6) : [];
  const pickCourse = (c) => {
    chooseCourse(c._id);
    setCourseQ('');
    focusId('nof-course');
  };
  const courseSec = (show) => (
    <div className="tf-sec">
      <div>
        <h2>Course and term</h2>
        <p>Pick the term and the catalogue course to teach in it.</p>
      </div>
      <div className="g2">
        <div className={`field${show && errors['nof-term'] ? ' err' : ''}`}>
          <label htmlFor="nof-term">Term</label>
          <select id="nof-term" value={form.academicTerm} onChange={(e) => setField('academicTerm', e.target.value)}>
            <option value="">{terms.status === 'loading' ? 'Loading terms…' : 'Choose a term'}</option>
            {terms.data.map((t) => (
              <option key={t._id} value={t._id}>
                {termLabel(t)}
              </option>
            ))}
          </select>
          <span className="help">It starts unpublished. Publish it from its page when it’s ready.</span>
          {msg('nof-term', show)}
        </div>
        <div className={`field${show && errors['nof-course'] ? ' err' : ''}`}>
          <label htmlFor="nof-course">Course</label>
          <div className="cf-combo">
            <input
              id="nof-course"
              type="text"
              role="combobox"
              aria-expanded={courseSugg.length > 0}
              aria-controls="nof-course-list"
              autoComplete="off"
              spellCheck="false"
              placeholder="Type a code or name, e.g. CSEN 915"
              value={courseQ || (selectedCourse ? `${selectedCourse.courseCode} · ${selectedCourse.courseName}` : '')}
              onChange={(e) => {
                setCourseQ(e.target.value);
                if (form.course) setField('course', '');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (courseSugg[0]) pickCourse(courseSugg[0]);
                }
                if (e.key === 'Escape') setCourseQ('');
              }}
            />
            {courseSugg.length > 0 && (
              <ul className="cf-sugg" id="nof-course-list" role="listbox">
                {courseSugg.map((c) => {
                  const note = offeredIds.has(c._id) ? ' (already offered)' : wrongSeason(c, selectedTerm) ? ` (${c.offeringSeason.join(' and ')} only)` : '';
                  return (
                    <li role="option" aria-selected="false" key={c._id}>
                      <button type="button" onClick={() => pickCourse(c)}>
                        <b>{c.courseCode}</b> {c.courseName}
                        {note}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <span className="help">
            {selectedCourse ? `${selectedCourse.creditHours ?? '?'} credit hours. ` : ''}A course must be in the catalogue first.
          </span>
          {msg('nof-course', show)}
          {!show && seasonMismatch && (
            <span className="msg-err">
              <i className="ic ic-warn" aria-hidden="true" />
              {selectedCourse.courseCode} is a {selectedCourse.offeringSeason.join(' and ')} course, so it can’t be offered in {selectedTerm.season}.
            </span>
          )}
        </div>
      </div>
    </div>
  );

  const why = (text) =>
    text && (
      <span className="why" id="nof-why">
        <i className="ic ic-warn" aria-hidden="true" />
        {text}
      </span>
    );
  const reasonOf = (ids) => (ids.length === 0 ? '' : ids.length === 1 ? errors[ids[0]] : `Fix the ${ids.length} problems first.`);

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
        This offering could not open. {saved.error}
      </S3State>
    );
  } else if (isEdit && saved.status !== 'ready') {
    body = (
      <p className="px" role="status">
        Loading…
      </p>
    );
  } else if (isEdit) {
    const changed = {
      ins: !sameList(parseInstructors(form.instructors), saved.data.instructors || []),
      grp: Boolean(changes?.eligibleGroups),
      slots: Boolean(changes?.slots)
    };
    const counts = { ins: chosenNames.length, grp: form.eligibleGroups.length, slots: form.slots.length };
    const TABS = [
      ['ins', 'Instructors'],
      ['grp', 'Eligible groups'],
      ['slots', 'Slots']
    ];
    const changeCount = Object.keys(changes || {}).length;
    const allBad = tried ? ['ins', 'grp', 'slots'].flatMap(badIn) : [];
    const reason = !tried ? '' : blocked ? blockedReason : changeCount === 0 ? 'No changes to save yet.' : reasonOf(allBad);
    const status = saved.data.publicationStatus || 'Unpublished';
    body = (
      <>
        <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[serverError]} />
        <form className="win" id="nof-form" onSubmit={handleEditSubmit} {...unsaved.formProps} noValidate aria-label="Edit offering">
          <div className="win-t wt">
            <span className="t">Offering details</span>
          </div>
          <div className="oe-top">
            <div className="oe-fixed">
              <b>{selectedCourse?.courseCode || saved.data.course?.courseCode}</b> · {selectedCourse?.courseName || saved.data.course?.courseName} · {termLabel(selectedTerm || saved.data.academicTerm)}{' '}
              <span className={`chip ${status === 'Published' ? 'green' : 'amber'}`}>{status}</span>
            </div>
            <span className="mut">The course and term can’t change. Publish or unpublish it from its page.</span>
          </div>
          <div className="oe-tabs" role="tablist" aria-label="Offering parts">
            {TABS.map(([id, label]) => {
              const on = tab === id;
              const hasBad = tried && badIn(id).length > 0;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`oe-tab-${id}`}
                  className={`oe-tab${on ? ' on' : ''}${hasBad ? ' bad' : ''}`}
                  aria-selected={on}
                  aria-controls="oe-panel"
                  tabIndex={on ? 0 : -1}
                  onClick={() => setTab(id)}
                  onKeyDown={(e) => {
                    const ids = TABS.map((t) => t[0]);
                    const at = ids.indexOf(id);
                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                      const next = ids[(at + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
                      setTab(next);
                      focusId(`oe-tab-${next}`);
                    }
                  }}
                >
                  {hasBad && <i className="ic ic-warn" aria-hidden="true" />}
                  {label} <span className="qn">{counts[id]}</span>
                  {changed[id] && (
                    <span className="oe-dot" aria-label="changed">
                      •
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div id="oe-panel" className="oe-panel" role="tabpanel" aria-labelledby={`oe-tab-${tab}`}>
            {tab === 'ins' && instructorsSec(tried)}
            {tab === 'grp' && groupsSec(tried)}
            {tab === 'slots' && slotsSec(tried)}
          </div>
        </form>
        <div className="formbar">
          {changeCount > 0 && (
            <span className="dirty">
              <b>{changeCount}</b>
              {changeCount === 1 ? 'part' : 'parts'} changed, not saved
            </span>
          )}
          <span className="sp" />
          <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate(backTo))}>
            Cancel
          </button>
          {why(reason)}
          <button type="submit" form="nof-form" className="btn pri" aria-describedby={reason ? 'nof-why' : undefined}>
            <i className="ic ic-check" aria-hidden="true" />
            {submitting ? 'Saving…' : 'Save offering'}
          </button>
        </div>
      </>
    );
  } else {
    const shown = Boolean(triedStep[step]);
    const bad = shown ? STEP_PARTS[step].flatMap(badIn) : [];
    const last = step === STEP_NAMES.length - 1;
    const reason = shown && last && blocked ? blockedReason : reasonOf(bad);
    body = (
      <>
        <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[serverError]} />
        <div className="win wz">
          <div className="win-t wt">
            <span className="t">
              Step {step + 1} · {STEP_NAMES[step]}
            </span>
          </div>
          <Stepper steps={STEP_NAMES} current={step} onJump={(n) => setStep(n)} />
          <form id="nof-form" onSubmit={handleStepSubmit} {...unsaved.formProps} noValidate aria-label="New offering">
            <div className="wz-body">
              {step === 0 && courseSec(shown)}
              {step === 1 && (
                <>
                  {instructorsSec(shown)}
                  {groupsSec(shown)}
                </>
              )}
              {step === 2 && slotsSec(shown)}
            </div>
          </form>
        </div>
        <div className="formbar">
          {step === 0 ? (
            <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate(backTo))}>
              <i className="ic ic-left" aria-hidden="true" />
              Back to offerings
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => setStep(step - 1)}>
              <i className="ic ic-left" aria-hidden="true" />
              Back
            </button>
          )}
          <span className="sp" />
          {why(reason)}
          <button type="submit" form="nof-form" className="btn pri" aria-describedby={reason ? 'nof-why' : undefined}>
            {last ? (
              <>
                <i className="ic ic-check" aria-hidden="true" />
                {submitting ? 'Creating…' : 'Create offering'}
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
      path={['ADMINISTRATOR', 'OFFERINGS', isEdit ? 'EDIT_OFFERING' : 'NEW_OFFERING']}
      backTo={backTo}
      help={
        isEdit
          ? 'Change what you need and save. Only the changes are sent; existing slots keep their students.'
          : 'Pick the course and term, then the instructors and groups, then each lecture, tutorial and lab slot.'
      }
    >
      <div className="s3">
        <PageHead
          title={isEdit ? `Edit ${selectedCourse?.courseCode || 'offering'}` : 'New offering'}
          subtitle={isEdit ? 'Changes reach students only after you save.' : 'Add one course to a term. It starts unpublished.'}
        />
        {(terms.status === 'error' || courses.status === 'error') && (
          <S3State
            mood="worried"
            action={
              <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            }
          >
            {terms.status === 'error' ? `The terms could not load. ${terms.error}` : `The course catalogue could not load. ${courses.error}`}
          </S3State>
        )}
        {body}
      </div>
      {unsaved.dialog}
    </Shell>
  );
}
