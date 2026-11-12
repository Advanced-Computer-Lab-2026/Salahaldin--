const SEASONS = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];
const GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F', 'FA'];

export const MAJOR_NAMES = {
  CS: 'Computer Science',
  DMET: 'Digital Media Engineering & Technology'
};

export function termLabel(academicYear, season) {
  if (!Number.isInteger(academicYear)) return season || '—';
  const next = String((academicYear + 1) % 100).padStart(2, '0');
  return `${season || 'Term'} ${academicYear}/${next}`;
}

function termOrder(academicYear, season) {
  return (Number.isInteger(academicYear) ? academicYear : 0) * 10 + Math.max(0, SEASONS.indexOf(season));
}

function gradeRank(grade) {
  const index = GRADES.indexOf(grade);
  return index === -1 ? GRADES.length : index;
}

function idOf(value) {
  if (value && typeof value === 'object') return String(value._id ?? value.id ?? '');
  return String(value ?? '');
}

function toCourse(raw) {
  const source = raw?.course && typeof raw.course === 'object' ? raw.course : raw || {};
  return {
    id: idOf(source),
    code: source.courseCode || '',
    name: source.courseName || '',
    hours: Number.isFinite(source.creditHours) ? source.creditHours : null,
    semester: Number.isFinite(source.recommendedSemester) ? source.recommendedSemester : null,
    type: source.courseType || '', // 'Core', 'Elective' or 'Huma'; a graduation plan only forces the non-electives (req 103)
    seasons: Array.isArray(source.offeringSeason) ? source.offeringSeason : [],
    prerequisites: Array.isArray(source.prerequisites) ? source.prerequisites : []
  };
}

function failureWord(attempt) {
  return attempt.grade === 'FA' ? 'Unattended' : 'Failed';
}

function attemptLabel(attempt) {
  return `${failureWord(attempt)} · ${termLabel(attempt.academicYear, attempt.season)}`;
}

export function normalizeHistory(data) {
  const attempts = (Array.isArray(data?.completed) ? data.completed : []).map((entry) => ({
    ...toCourse(entry),
    academicYear: entry.academicYear,
    season: entry.season,
    grade: entry.grade || '',
    passed: entry.passed !== false,
    order: termOrder(entry.academicYear, entry.season)
  }));

  const completed = attempts
    .filter((attempt) => attempt.passed)
    .map((attempt) => ({
      ...attempt,
      key: `${attempt.id}-${attempt.order}`,
      taken: termLabel(attempt.academicYear, attempt.season),
      rank: gradeRank(attempt.grade)
    }));

  const lastFailed = new Map();
  attempts
    .filter((attempt) => !attempt.passed)
    .sort((a, b) => a.order - b.order)
    .forEach((attempt) => lastFailed.set(attempt.id, attempt));

  const passedIds = new Set(completed.map((course) => course.id));

  const current = (Array.isArray(data?.current) ? data.current : []).map((entry) => {
    const course = toCourse(entry);
    const failed = lastFailed.get(course.id);
    return {
      ...course,
      key: course.id,
      note: failed ? `Retake · ${failureWord(failed).toLowerCase()} ${termLabel(failed.academicYear, failed.season)}` : ''
    };
  });
  const currentIds = new Set(current.map((course) => course.id));

  const remainingCourses = (Array.isArray(data?.remaining) ? data.remaining : []).map((entry) => ({
    course: toCourse(entry),
    attempt: entry?.lastAttempt
  }));

  const codes = new Map();
  [...completed, ...current, ...remainingCourses.map((item) => item.course)].forEach((course) => codes.set(course.id, course.code));

  const remaining = remainingCourses.map(({ course, attempt }) => {
    const failed = attempt || lastFailed.get(course.id);
    return {
      ...course,
      key: course.id,
      lastAttempt: failed ? attemptLabel(failed) : '',
      prerequisites: course.prerequisites.map((item) => {
        const id = idOf(item);
        const code = (item && typeof item === 'object' && item.courseCode) || codes.get(id) || 'Unknown course';
        const status = passedIds.has(id) ? 'passed' : currentIds.has(id) ? 'taking' : 'missing';
        return { id, code, status };
      })
    };
  });

  const student = data?.student || {};
  const advisor = student.assignedAdvisor && typeof student.assignedAdvisor === 'object' ? student.assignedAdvisor : null;
  const term = data?.currentTerm;

  return {
    student: {
      fullName: student.fullName || '',
      studentId: student.studentId || '',
      gucEmail: student.gucEmail || '',
      major: student.major || '',
      gpa: Number.isFinite(student.gpa) ? student.gpa : null,
      completedHours: Number.isFinite(student.completedHours) ? student.completedHours : null,
      currentSemester: Number.isFinite(student.currentSemester) ? student.currentSemester : null,
      advisor: advisor ? { fullName: advisor.fullName || '', gucEmail: advisor.gucEmail || '' } : null
    },
    currentTerm: term?.season && term?.year ? `${term.season} ${term.year}` : '',
    completed,
    current,
    remaining
  };
}