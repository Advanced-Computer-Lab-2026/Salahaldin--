const SEASONS = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];

const RESULTS = {
  passed: { text: 'Passed', tone: 'green' },
  failed: { text: 'Failed', tone: 'red' },
  unattended: { text: 'Unattended', tone: 'amber' }
};

export function yearLabel(year) {
  const start = Number(year);
  if (!Number.isInteger(start)) return '—';
  return `${start}/${String((start + 1) % 100).padStart(2, '0')}`;
}

export function readYearParam(value) {
  return /^\d{4}$/.test(value || '') ? Number(value) : null;
}

export function attendedYearsOf(data) {
  const years = new Set((Array.isArray(data?.attendedYears) ? data.attendedYears : []).filter(Number.isInteger));
  return [...years].sort((a, b) => a - b);
}

function resultOf(entry) {
  if (entry.passed === true) return 'passed';
  return entry.grade === 'FA' ? 'unattended' : 'failed';
}

export function normalizeTranscript(data) {
  const year = data?.academicYear;
  const rows = (Array.isArray(data?.results) ? data.results : []).map((entry, index) => {
    const course = entry.course && typeof entry.course === 'object' ? entry.course : {};
    const result = resultOf(entry);
    return {
      key: String(entry.id ?? entry._id ?? index),
      season: entry.season || 'Other',
      code: course.courseCode || 'Unknown course',
      name: course.courseName || '',
      hours: Number.isFinite(course.creditHours) ? course.creditHours : null,
      grade: entry.grade || '—',
      result,
      resultText: RESULTS[result].text,
      tone: RESULTS[result].tone
    };
  });

  const seasons = [...SEASONS, ...new Set(rows.map((row) => row.season).filter((season) => !SEASONS.includes(season)))];
  const sections = seasons
    .map((season) => ({ season, title: `${season} ${yearLabel(year)}`, rows: rows.filter((row) => row.season === season) }))
    .filter((section) => section.rows.length > 0);

  const passed = rows.filter((row) => row.result === 'passed');
  const student = data?.student || {};
  const years = (Array.isArray(data?.attendedYears) ? data.attendedYears : []).filter(Number.isInteger).sort((a, b) => a - b);

  return {
    year,
    years: years.includes(year) || !Number.isInteger(year) ? years : [...years, year].sort((a, b) => a - b),
    student: {
      fullName: student.fullName || '',
      studentId: student.studentId || '',
      major: student.major || '',
      // Cumulative GPA (GUC scale, lower is better); the transcript shows it next to the year.
      gpa: Number.isFinite(student.gpa) ? student.gpa : null
    },
    sections,
    totals: {
      results: rows.length,
      passed: passed.length,
      hoursPassed: passed.reduce((sum, row) => sum + (row.hours || 0), 0),
      failed: rows.filter((row) => row.result === 'failed').length,
      unattended: rows.filter((row) => row.result === 'unattended').length
    }
  };
}