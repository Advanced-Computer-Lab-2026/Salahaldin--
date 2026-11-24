const TERM = { _id: 't-w26', id: 't-w26', year: 2026, season: 'Winter', termStart: '2026-09-20', advisingDeadline: '2026-11-30T21:59:00Z', isCurrent: true, status: 'Active' };

const slot = (slotId, type, groupNumber, day, startTime, endTime, room) => ({ slotId, type, groupNumber, day, startTime, endTime, room });

function advisingSchedule(status = 'Ready for Student Review') {
  const csen = [slot('s1', 'Lecture', 1, 'Saturday', '08:15', '09:45', 'H14'), slot('s2', 'Tutorial', 4, 'Monday', '10:00', '11:30', 'C7.203')];
  const math = [slot('s3', 'Lecture', 2, 'Saturday', '10:00', '11:30', 'H2')];
  const weekly = { Saturday: [], Sunday: [], Monday: [], Tuesday: [], Wednesday: [], Thursday: [] };
  [...csen.map((s) => ({ ...s, courseCode: 'CSEN 501', courseName: 'Data Structures' })), ...math.map((s) => ({ ...s, courseCode: 'MATH 501', courseName: 'Discrete Math' }))].forEach((s) =>
    weekly[s.day].push(s)
  );
  return {
    student: { _id: 'u-adv', fullName: 'Farah Hesham', studentId: '51-10606' },
    academicTerm: { _id: TERM._id, year: 2026, season: 'Winter' },
    status,
    isFinal: status === 'Processed',
    version: 1,
    bachelorProject: { included: false },
    courses: [
      { course: { _id: 'c-csen501', courseCode: 'CSEN 501', courseName: 'Data Structures', creditHours: 4 }, isMandatory: true, slots: csen },
      { course: { _id: 'c-math501', courseCode: 'MATH 501', courseName: 'Discrete Math', creditHours: 4 }, isMandatory: false, slots: math }
    ],
    totalCreditHours: 8,
    weekly
  };
}

const respondedBy = (fullName, role) => ({ id: 'x', fullName, role });

function myRequests() {
  return [
    {
      id: 'r1',
      status: 'Pending',
      academicTerm: { id: TERM._id, label: 'Winter 2026' },
      course: { id: 'c-csen501', courseCode: 'CSEN 501', courseName: 'Data Structures' },
      currentSlot: slot('s2', 'Tutorial', 4, 'Monday', '10:00', '11:30', 'C7.203'),
      preferenceNote: 'My job starts at 10 on Mondays. Any Tuesday group works.',
      submittedAt: '2026-11-17T16:05:00Z',
      updatedAt: '2026-11-17T16:05:00Z',
      response: null
    },
    {
      id: 'r2',
      status: 'Approved',
      academicTerm: { id: TERM._id, label: 'Winter 2026' },
      course: { id: 'c-math501', courseCode: 'MATH 501', courseName: 'Discrete Math' },
      currentSlot: slot('s3', 'Lecture', 2, 'Saturday', '08:15', '09:45', 'H2'),
      preferenceNote: 'Any lecture after 10.',
      submittedAt: '2026-11-14T10:40:00Z',
      updatedAt: '2026-11-15T07:12:00Z',
      response: {
        decision: 'Approved',
        note: 'Moved you to Lecture 4, Sunday 11:45. It has seats and no clash.',
        respondedBy: respondedBy('Mona Saleh', 'Advisor'),
        respondedAt: '2026-11-15T07:12:00Z',
        replacementSlot: slot('s9', 'Lecture', 4, 'Sunday', '11:45', '13:15', 'H5')
      }
    },
    {
      id: 'r3',
      status: 'Rejected',
      academicTerm: { id: TERM._id, label: 'Winter 2026' },
      course: { id: 'c-csen503', courseCode: 'CSEN 503', courseName: 'Theory of Computation' },
      currentSlot: slot('s5', 'Lab', 3, 'Thursday', '13:45', '15:15', 'C3.110'),
      preferenceNote: 'I would like Lab 5 on Tuesday.',
      submittedAt: '2026-11-13T18:30:00Z',
      updatedAt: '2026-11-14T12:00:00Z',
      response: {
        decision: 'Rejected',
        note: 'Lab 5 is full and every other lab clashes with your tutorials.',
        respondedBy: respondedBy('Salma Nabil', 'Coordinator'),
        respondedAt: '2026-11-14T12:00:00Z',
        replacementSlot: null
      }
    },
    {
      id: 'r4',
      status: 'Withdrawn',
      academicTerm: { id: TERM._id, label: 'Winter 2026' },
      course: { id: 'c-huma501', courseCode: 'HUMA 501', courseName: 'Academic Writing' },
      currentSlot: slot('s6', 'Tutorial', 1, 'Wednesday', '08:15', '09:45', 'B2.101'),
      preferenceNote: '',
      submittedAt: '2026-11-12T07:00:00Z',
      updatedAt: '2026-11-12T09:20:00Z',
      response: null
    }
  ];
}

const counts = (rows) => Object.fromEntries(['Pending', 'Approved', 'Rejected', 'Withdrawn'].map((s) => [s, rows.filter((r) => r.status === s).length]));

module.exports = { TERM, slot, advisingSchedule, myRequests, counts };
