import { apiRequest } from './api.js';

const termQuery = (termId) => (termId ? `?academicTermId=${encodeURIComponent(termId)}` : '');
const list = (data) => (Array.isArray(data) ? data : []);
const capacity = (value) => (Number.isFinite(value) && value > 0 ? value : null);

export const isNotReady = (err) => err?.status === 501 || (err?.status === 404 && /^The request failed \(error 404\)/.test(err?.message || ''));

const sessionRow = (s) => ({
  slotId: s.slotId,
  day: s.day,
  startTime: s.startTime,
  endTime: s.endTime,
  room: s.room || ''
});

const fromSession = (s) => ({
  offeringId: s.offeringId,
  courseCode: s.course?.courseCode || '',
  courseName: s.course?.courseName || '',
  type: s.type,
  group: s.groupNumber,
  ...sessionRow(s)
});

const fromGroup = (g, studentCount) => {
  const sessions = list(g?.sessions).map(sessionRow);
  return {
    offeringId: g.offeringId,
    courseCode: g.course?.courseCode || '',
    courseName: g.course?.courseName || '',
    type: g.type,
    group: g.groupNumber,
    sessions,
    ...(sessions[0] || { day: '', startTime: '', endTime: '', room: '' }),
    enrolled: studentCount ?? g.studentCount ?? 0,
    maxCapacity: capacity(g.maxCapacity)
  };
};

const fromStudent = (s) => ({
  id: s._id,
  name: s.fullName || '',
  gucId: s.studentId || '',
  email: s.gucEmail || '',
  major: s.major || '',
  semester: s.currentSemester ?? null,
  studentType: s.studentType || '',
  isActive: s.isActive !== false
});

const studentsPath = (offeringId, type, groupNumber) =>
  `/instructors/me/groups/${encodeURIComponent(offeringId)}/${encodeURIComponent(type)}/${encodeURIComponent(groupNumber)}/students`;

function lectureGroups(sessions) {
  const groups = new Map();
  sessions
    .filter((s) => s.type === 'Lecture')
    .forEach((s) => {
      const key = `${s.offeringId}-${s.group}`;
      if (!groups.has(key)) groups.set(key, { ...s, sessions: [], enrolled: null, maxCapacity: null });
      groups.get(key).sessions.push({ slotId: s.slotId, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room });
    });
  return [...groups.values()];
}

async function withCounts(lecture, options) {
  try {
    const data = await apiRequest(studentsPath(lecture.offeringId, 'lecture', lecture.group), options);
    return data?.group ? { ...fromGroup(data.group, data.studentCount), sessions: lecture.sessions } : lecture;
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    return lecture;
  }
}

export const instructorApi = {
  schedule: (termId, options) => apiRequest(`/instructors/me/schedule${termQuery(termId)}`, options).then((data) => list(data?.sessions).map(fromSession)),
  groups: (termId, options) => apiRequest(`/instructors/me/groups${termQuery(termId)}`, options).then((data) => list(data?.groups).map((g) => fromGroup(g))),
  classes: async (termId, options) => {
    const [groups, sessions] = await Promise.all([instructorApi.groups(termId, options), instructorApi.schedule(termId, options)]);
    const lectures = await Promise.all(lectureGroups(sessions).map((lecture) => withCounts(lecture, options)));
    return [...lectures, ...groups];
  },
  group: (offeringId, type, groupNumber, options) =>
    apiRequest(studentsPath(offeringId, type, groupNumber), options).then((data) => ({
      slot: data?.group ? fromGroup(data.group, data.studentCount) : null,
      students: list(data?.students).map(fromStudent)
    }))
};

export const officeHoursApi = {
  mine: (options) => apiRequest('/officeHours/mine', options).then(list),
  create: (body, options) => apiRequest('/officeHours', { ...options, method: 'POST', body }),
  update: (id, body, options) => apiRequest(`/officeHours/${encodeURIComponent(id)}`, { ...options, method: 'PATCH', body }),
  remove: (id, options) => apiRequest(`/officeHours/${encodeURIComponent(id)}`, { ...options, method: 'DELETE' })
};
