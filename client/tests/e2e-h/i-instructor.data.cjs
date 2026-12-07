const INSTRUCTOR = { _id: 'u-ins', id: 'u-ins', role: 'Instructor', fullName: 'Rami Fouad', gucEmail: 'rami.fouad@guc.edu.eg' };

const C701 = { _id: 'c1', courseCode: 'CSEN 701', courseName: 'Embedded Systems', creditHours: 4 };
const C703 = { _id: 'c2', courseCode: 'CSEN 703', courseName: 'Analysis and Design of Algorithms', creditHours: 4 };
const TERM_VIEW = { _id: 't1', year: 2026, season: 'Winter', label: 'Winter 2026' };

const SESSIONS = [
  {
    offeringId: 'o1',
    course: C701,
    type: 'Lecture',
    groupNumber: 1,
    lectureGroup: null,
    slotId: 's1',
    day: 'Sunday',
    startTime: '08:15',
    endTime: '09:45',
    room: 'H13'
  },
  {
    offeringId: 'o1',
    course: C701,
    type: 'Tutorial',
    groupNumber: 4,
    lectureGroup: 1,
    slotId: 's2',
    day: 'Monday',
    startTime: '10:00',
    endTime: '11:30',
    room: 'C6.206'
  },
  {
    offeringId: 'o2',
    course: C703,
    type: 'Tutorial',
    groupNumber: 7,
    lectureGroup: 1,
    slotId: 's3',
    day: 'Wednesday',
    startTime: '13:45',
    endTime: '15:15',
    room: 'C7.101'
  },
  {
    offeringId: 'o2',
    course: C703,
    type: 'Lab',
    groupNumber: 2,
    lectureGroup: 1,
    slotId: 's4',
    day: 'Thursday',
    startTime: '15:45',
    endTime: '17:15',
    room: 'C7.301'
  }
];

const SCHEDULE = {
  instructor: { _id: 'u-ins', fullName: 'Rami Fouad', gucEmail: 'rami.fouad@guc.edu.eg' },
  academicTerm: TERM_VIEW,
  courses: [
    { offeringId: 'o1', course: C701 },
    { offeringId: 'o2', course: C703 }
  ],
  sessions: SESSIONS
};

const group = (s, studentCount, maxCapacity) => ({
  offeringId: s.offeringId,
  course: s.course,
  type: s.type,
  groupNumber: s.groupNumber,
  lectureGroup: s.lectureGroup,
  sessions: [{ slotId: s.slotId, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room }],
  studentCount,
  maxCapacity
});

const GROUPS = { academicTerm: TERM_VIEW, groups: [group(SESSIONS[1], 2, 25), group(SESSIONS[2], 18, 25), group(SESSIONS[3], 12, 20)] };

const STUDENTS = [
  {
    _id: 'st1',
    fullName: 'Ahmed Samir',
    studentId: '52-10303',
    gucEmail: 'ahmed.samir@student.guc.edu.eg',
    major: 'CS',
    currentSemester: 7,
    studentType: 'Normal',
    scheduleStatus: 'Assigned',
    isActive: true
  },
  {
    _id: 'st2',
    fullName: 'Hoda Mansour',
    studentId: '52-12121',
    gucEmail: 'hoda.mansour@student.guc.edu.eg',
    major: 'CS',
    currentSemester: 7,
    studentType: 'Advising',
    scheduleStatus: 'Approved',
    isActive: true
  }
];

const { studentCount, ...FIRST_GROUP } = GROUPS.groups[0];
const GROUP_STUDENTS = { academicTerm: TERM_VIEW, group: FIRST_GROUP, studentCount, students: STUDENTS };

const OFFICE_HOURS = {
  hostId: 'u-ins',
  officeLocation: 'C3.201',
  weeklyWindows: [
    { id: 'w1', dayOfWeek: 2, startTime: '11:45', endTime: '13:15', appointmentDurationMinutes: 15 },
    { id: 'w2', dayOfWeek: 4, startTime: '10:00', endTime: '11:00', appointmentDurationMinutes: 30 }
  ],
  blockedDates: [],
  revision: 1,
  updatedAt: '2026-12-01T10:00:00Z'
};

const soon = (days, hour) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
};

const APPOINTMENTS = () => [
  {
    id: 'a1',
    student: { id: 'st2', fullName: 'Hoda Mansour', gucEmail: 'hoda.mansour@student.guc.edu.eg', role: 'AdvisingStudent', studentId: '52-12121' },
    host: { id: 'u-ins', fullName: 'Rami Fouad', gucEmail: 'rami.fouad@guc.edu.eg', role: 'Instructor', studentId: null },
    startAt: soon(3, 9),
    endAt: soon(3, 9).replace('T09:00', 'T09:15'),
    officeLocation: 'C3.201',
    note: 'Question about tutorial 4',
    status: 'Pending',
    cancellationMessage: '',
    history: [],
    reminderSentAt: null,
    createdAt: soon(-1, 9),
    updatedAt: soon(-1, 9)
  }
];

const LECTURE_STUDENTS = {
  academicTerm: TERM_VIEW,
  group: {
    offeringId: 'o1',
    course: C701,
    type: 'Lecture',
    groupNumber: 1,
    lectureGroup: null,
    sessions: [{ slotId: 's1', day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H13' }],
    maxCapacity: 150
  },
  studentCount: 120,
  students: []
};

module.exports = { INSTRUCTOR, SCHEDULE, GROUPS, GROUP_STUDENTS, LECTURE_STUDENTS, OFFICE_HOURS, APPOINTMENTS };
