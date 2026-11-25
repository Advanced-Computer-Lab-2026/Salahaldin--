const { ok, USERS, Mock, both, one, expect, seen, notSeen, finish, dd, pick } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');

const BASE = process.env.BASE_URL || 'http://localhost:4173';

const STUDENT = { id: 'st1', _id: 'st1', role: 'AdvisingStudent', fullName: 'Farah Hesham', studentId: '51-10606', isActive: true, assignedAdvisor: { id: 'u-mona', fullName: 'Mona Saleh' } };
const COURSE = { _id: 'c-csen601', courseCode: 'CSEN 601', courseName: 'Computer Architecture', creditHours: 4 };

function lockedBuilder(user = USERS.advisor) {
  const view = {
    student: { _id: 'st1', fullName: STUDENT.fullName, studentId: STUDENT.studentId },
    academicTerm: { _id: TERM._id, year: 2026, season: 'Winter' },
    status: 'Ready for Student Review',
    isFinal: false,
    version: 1,
    bachelorProject: { included: false },
    courses: [{ course: COURSE, isMandatory: true, slots: [{ slotId: 'L2', type: 'Lecture', groupNumber: 2, day: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'H5' }] }],
    totalCreditHours: 4,
    weekly: {}
  };
  return new Mock(user)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/notifications/mine/unread-count', ok({ unreadCount: 0 }))
    .on('GET', '/users/st1', ok(STUDENT))
    .on('GET', '/advisingSchedules/st1', ok(view))
    .on('GET', /^\/advisingSchedules\/st1\/validation-issues/, ok({ isValid: true, issues: [] }))
    .on('GET', /^\/advisingSchedules\/st1\/credit-hours/, ok({ selectedCreditHours: 4, allowedCreditHours: 34, remainingCreditHours: 30, maximumCreditHours: 34 }))
    .on('GET', '/slotChangeRequests', ok({ requests: [], total: 0 }))
    .on('GET', '/extraHoursRequests', ok([]));
}

const coursesFold = (page) => page.locator('#builder').getByRole('button', { name: /^Courses/ });

const PEOPLE = [
  { id: 'p1', fullName: 'Farah Hesham', studentId: '51-10606', studentType: 'Advising', role: 'AdvisingStudent', major: 'MET', workflowStatus: 'Draft', isActive: true, lastUpdate: '2026-11-20T10:00:00Z' },
  { id: 'p2', fullName: 'Omar Khaled', studentId: '52-10101', studentType: 'Normal', role: 'NormalStudent', major: 'IET', workflowStatus: 'Group Assigned', isActive: true, lastUpdate: '2026-11-18T10:00:00Z' },
  { id: 'p3', fullName: 'Nada Adel', studentId: '52-10102', studentType: 'Normal', role: 'NormalStudent', major: 'MET', workflowStatus: 'Group Assigned', isActive: false, lastUpdate: '2026-11-10T10:00:00Z' }
];

function directory() {
  return new Mock(USERS.coordinator)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/notifications/mine/unread-count', ok({ unreadCount: 0 }))
    .on(
      'GET',
      '/users/studentFilters',
      ok({
        studentTypes: [
          { value: 'Normal', label: 'Normal' },
          { value: 'Advising', label: 'Advising' }
        ],
        normalStatuses: ['Group Assigned'],
        advisingStatuses: ['Draft', 'Processed'],
        advisors: [{ id: 'u-mona', fullName: 'Mona Saleh', inAdvisingSystem: true }],
        majors: ['MET', 'IET'],
        semesters: [5, 7],
        standings: ['Good', 'Probation'],
        blockingSteps: ['None']
      })
    )
    .on('GET', '/users', ({ search }) => {
      const type = search.get('studentType');
      const major = search.get('major');
      const q = (search.get('search') || '').toLowerCase();
      const rows = PEOPLE.filter((p) => (!type || p.studentType === type) && (!major || p.major === major) && (!q || p.fullName.toLowerCase().includes(q)));
      return ok({ students: rows, total: rows.length, page: 1, totalPages: 1 });
    });
}

const S = (slotId, code, name, type, day, startTime, endTime, room, groupNumber) => ({ slotId, courseCode: code, courseName: name, type, day, startTime, endTime, room, groupNumber });

function mySchedule(width) {
  const weekly = {
    Saturday: [S('a', 'CSEN 601', 'Computer Architecture', 'Lecture', 'Saturday', '08:15', '09:45', 'H14', 1), S('b', 'DMET 503', 'Image Processing', 'Tutorial', 'Saturday', '08:15', '09:45', 'C7.203', 7)],
    Sunday: [S('c', 'HUMA 701', 'Research Methods', 'Lab', 'Sunday', '09:00', '10:30', 'C3.110', 2)],
    Monday: [],
    Tuesday: [S('d', 'CSEN 601', 'Computer Architecture', 'Tutorial', 'Tuesday', '10:00', '11:30', 'C7.205', 5)],
    Wednesday: [],
    Thursday: []
  };
  return new Mock(USERS.normal)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/notifications/mine/unread-count', ok({ unreadCount: 0 }))
    .on('GET', /^\/normalSchedules\/u-normal$/, ok({ academicTerm: { _id: TERM._id, season: 'Winter', year: 2026 }, groupNumber: 3, isFinal: true, weekly, courses: [], totalCreditHours: 12 }));
}

(async () => {
  await one('S8 Display: three modes, picked mode drives a remembered fold', () => lockedBuilder(), '/profile', async (page) => {
    const group = page.getByRole('radiogroup', { name: 'How sections open' });
    await group.waitFor();
    expect((await group.getByRole('radio').count()) === 3, 'three modes');
    expect((await group.getByRole('radio', { name: /Remember my choices/ }).getAttribute('aria-checked')) === 'true', 'remember is the default');
    await group.getByRole('radio', { name: /Always expanded/ }).click();
    await seen(page, 'Sections: always expanded.');
    expect((await page.evaluate(() => localStorage.getItem('campusos-foldmode'))) === 'open', 'mode saved');
    await page.goto(`${BASE}/advisor/students/st1/schedule`);
    await coursesFold(page).waitFor();
    expect((await coursesFold(page).getAttribute('aria-expanded')) === 'true', 'expanded mode opens it');
    await page.goto(`${BASE}/profile`);
    await page.getByRole('radio', { name: /Always collapsed/ }).click();
    await page.goto(`${BASE}/advisor/students/st1/schedule`);
    await coursesFold(page).waitFor();
    expect((await coursesFold(page).getAttribute('aria-expanded')) === 'false', 'collapsed mode shuts it');
    await coursesFold(page).click();
    await page.reload();
    await coursesFold(page).waitFor();
    expect((await coursesFold(page).getAttribute('aria-expanded')) === 'false', 'collapsed mode does not remember a click');
  });

  await one('S8 Remember mode keeps a fold across reloads; Reset forgets it', () => lockedBuilder(), '/advisor/students/st1/schedule', async (page) => {
    await coursesFold(page).waitFor();
    expect((await coursesFold(page).getAttribute('aria-expanded')) === 'false', 'starts at its default');
    await coursesFold(page).click();
    await page.reload();
    await coursesFold(page).waitFor();
    expect((await coursesFold(page).getAttribute('aria-expanded')) === 'true', 'remembered open');
    await page.goto(`${BASE}/profile`);
    await page.getByRole('button', { name: 'Reset remembered sections' }).click();
    await seen(page, 'Sections are back to their defaults.');
    await page.goto(`${BASE}/advisor/students/st1/schedule`);
    await coursesFold(page).waitFor();
    expect((await coursesFold(page).getAttribute('aria-expanded')) === 'false', 'back to default');
  });

  await both('S6 FilterBar: inline filter, chip, caption and Clear all', () => directory(), '/coordinator/people', async (page) => {
    await page.locator('.rescap', { hasText: '3 students' }).waitFor();
    await pick(page, 'Student type', 'Normal');
    await page.locator('.rescap', { hasText: /^2 students/ }).waitFor();
    await page.locator('.chips .chipx', { hasText: 'Student type: Normal' }).waitFor();
    await page.getByRole('button', { name: 'Clear all' }).click();
    await page.locator('.rescap', { hasText: '3 students' }).waitFor();
    expect((await page.getByRole('button', { name: 'Clear all' }).count()) === 0, 'Clear all only when something is set');
  });

  await one('S6 FilterBar: More filters panel, chip removes, Hide filters is remembered', () => directory(), '/coordinator/people', async (page) => {
    await page.locator('.rescap', { hasText: '3 students' }).waitFor();
    await page.getByRole('button', { name: /^More filters/ }).click();
    const panel = page.locator('.fpanel');
    await panel.waitFor();
    await pick(page, 'Major', 'IET');
    await page.locator('.rescap', { hasText: /^1/ }).waitFor();
    await page.getByRole('button', { name: /^More filters \(1\)/ }).waitFor();
    await page.getByRole('button', { name: 'Remove Major: IET' }).click();
    await page.locator('.rescap', { hasText: '3 students' }).waitFor();
    await pick(page, 'Student type', 'Advising');
    await page.getByRole('button', { name: 'Hide filters' }).click();
    await page.getByRole('button', { name: /Show filters \(1 active\)/ }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: /Show filters/ }).waitFor();
    expect((await page.locator('.fb[role="search"]').isVisible()) === false, 'hidden after reload');
  });

  await one('S6 FilterBar: search with no match shows the no-match box', () => directory(), '/coordinator/people', async (page) => {
    await page.locator('.rescap', { hasText: '3 students' }).waitFor();
    await page.getByRole('searchbox').first().fill('zzz');
    await page.locator('.emp3').waitFor();
    await page.locator('.emp3').getByRole('button', { name: /Clear/ }).click();
    await page.locator('.rescap', { hasText: '3 students' }).waitFor();
  });

  await both('S11 calendar: days as rows, Free, Day off, clash, off-period time', () => mySchedule(), '/student/schedule', async (page, mock, width) => {
    const cal = page.getByRole('table', { name: /schedule|week/i }).first();
    await cal.waitFor();
    const rows = await cal.getByRole('rowheader').allTextContents();
    expect(rows.map((r) => r.trim()).join() === 'Saturday,Sunday,Monday,Tuesday,Wednesday,Thursday', `rows: ${rows}`);
    expect((await cal.locator('.off', { hasText: 'Day off' }).count()) === 3, 'three days off');
    expect((await cal.locator('.f', { hasText: 'Free' }).count()) > 0, 'free periods');
    await cal.locator('.x', { hasText: 'Clash' }).first().waitFor();
    await cal.locator('.wk-t', { hasText: '09:00–10:30' }).waitFor();
    if (width === 390) {
      const fits = await page.evaluate(() => {
        const box = document.querySelector('.wk-scroll');
        return box.scrollWidth > box.clientWidth && getComputedStyle(box).overflowX !== 'visible';
      });
      expect(fits, 'the week scrolls inside its box on a phone');
    }
  });

  finish();
})();
