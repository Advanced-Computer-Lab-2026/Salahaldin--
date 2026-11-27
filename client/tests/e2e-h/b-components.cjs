const { ok, USERS, Mock, both, one, expect, seen, notSeen, finish, dd, pick } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');

const BASE = process.env.BASE_URL || 'http://localhost:4173';

const STUDENT = {
  id: 'st1',
  _id: 'st1',
  role: 'AdvisingStudent',
  fullName: 'Farah Hesham',
  studentId: '51-10606',
  isActive: true,
  assignedAdvisor: { id: 'u-mona', fullName: 'Mona Saleh' }
};
const COURSE = { _id: 'c-csen601', courseCode: 'CSEN 601', courseName: 'Computer Architecture', creditHours: 4 };

function lockedBuilder(user = USERS.advisor) {
  const view = {
    student: { _id: 'st1', fullName: STUDENT.fullName, studentId: STUDENT.studentId },
    academicTerm: { _id: TERM._id, year: 2026, season: 'Winter' },
    status: 'Ready for Student Review',
    isFinal: false,
    version: 1,
    bachelorProject: { included: false },
    courses: [
      {
        course: COURSE,
        isMandatory: true,
        slots: [{ slotId: 'L2', type: 'Lecture', groupNumber: 2, day: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'H5' }]
      }
    ],
    totalCreditHours: 4,
    weekly: {}
  };
  return new Mock(user)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/notifications/mine/unread-count', ok({ unreadCount: 0 }))
    .on('GET', '/users/st1', ok(STUDENT))
    .on('GET', '/advisingSchedules/st1', ok(view))
    .on('GET', /^\/advisingSchedules\/st1\/validation-issues/, ok({ isValid: true, issues: [] }))
    .on(
      'GET',
      /^\/advisingSchedules\/st1\/credit-hours/,
      ok({ selectedCreditHours: 4, allowedCreditHours: 34, remainingCreditHours: 30, maximumCreditHours: 34 })
    )
    .on('GET', '/slotChangeRequests', ok({ requests: [], total: 0 }))
    .on('GET', '/extraHoursRequests', ok([]));
}

const coursesFold = (page) => page.getByRole('button', { name: /^Other courses/ });

const PEOPLE = [
  {
    id: 'p1',
    fullName: 'Farah Hesham',
    studentId: '51-10606',
    studentType: 'Advising',
    role: 'AdvisingStudent',
    major: 'MET',
    workflowStatus: 'Draft',
    isActive: true,
    lastUpdate: '2026-11-20T10:00:00Z'
  },
  {
    id: 'p2',
    fullName: 'Omar Khaled',
    studentId: '52-10101',
    studentType: 'Normal',
    role: 'NormalStudent',
    major: 'IET',
    workflowStatus: 'Group Assigned',
    isActive: true,
    lastUpdate: '2026-11-18T10:00:00Z'
  },
  {
    id: 'p3',
    fullName: 'Nada Adel',
    studentId: '52-10102',
    studentType: 'Normal',
    role: 'NormalStudent',
    major: 'MET',
    workflowStatus: 'Group Assigned',
    isActive: false,
    lastUpdate: '2026-11-10T10:00:00Z'
  }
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
          { value: 'NormalStudent', label: 'Normal' },
          { value: 'AdvisingStudent', label: 'Advising' }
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
      const rows = PEOPLE.filter((p) => (!type || p.role === type) && (!major || p.major === major) && (!q || p.fullName.toLowerCase().includes(q)));
      return ok({ students: rows, total: rows.length, page: 1, totalPages: 1 });
    });
}

const S = (slotId, code, name, type, day, startTime, endTime, room, groupNumber) => ({
  slotId,
  courseCode: code,
  courseName: name,
  type,
  day,
  startTime,
  endTime,
  room,
  groupNumber
});

function mySchedule(width) {
  const weekly = {
    Saturday: [
      S('a', 'CSEN 601', 'Computer Architecture', 'Lecture', 'Saturday', '08:15', '09:45', 'H14', 1),
      S('b', 'DMET 503', 'Image Processing', 'Tutorial', 'Saturday', '08:15', '09:45', 'C7.203', 7)
    ],
    Sunday: [S('c', 'HUMA 701', 'Research Methods', 'Lab', 'Sunday', '09:00', '10:30', 'C3.110', 2)],
    Monday: [],
    Tuesday: [S('d', 'CSEN 601', 'Computer Architecture', 'Tutorial', 'Tuesday', '10:00', '11:30', 'C7.205', 5)],
    Wednesday: [],
    Thursday: []
  };
  return new Mock(USERS.normal)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/notifications/mine/unread-count', ok({ unreadCount: 0 }))
    .on(
      'GET',
      /^\/normalSchedules\/u-normal$/,
      ok({ academicTerm: { _id: TERM._id, season: 'Winter', year: 2026 }, groupNumber: 3, isFinal: true, weekly, courses: [], totalCreditHours: 12 })
    );
}

async function run() {
  await one(
    'S8 Display: three modes, picked mode drives a remembered fold',
    () => lockedBuilder(),
    '/profile',
    async (page) => {
      // the settings open from the Display settings button
      await page.getByRole('button', { name: 'Display settings' }).click();
      const group = page.getByRole('radiogroup', { name: 'How sections open' });
      await group.waitFor();
      expect((await group.getByRole('radio').count()) === 3, 'three modes');
      expect((await group.getByRole('radio', { name: /Always collapsed/ }).getAttribute('aria-checked')) === 'true', 'always collapsed is the default');
      await group.getByRole('radio', { name: /Always expanded/ }).click();
      await seen(page, 'Sections: always expanded.');
      expect((await page.evaluate(() => localStorage.getItem('campusos-foldmode:Advisor'))) === 'open', 'mode saved');
      await page.goto(`${BASE}/advisor/students/st1/schedule`);
      await coursesFold(page).waitFor();
      expect((await coursesFold(page).getAttribute('aria-expanded')) === 'true', 'expanded mode opens it');
      await page.goto(`${BASE}/profile`);
      await page.getByRole('button', { name: 'Display settings' }).click();
      await page.getByRole('radio', { name: /Always collapsed/ }).click();
      await page.goto(`${BASE}/advisor/students/st1/schedule`);
      await coursesFold(page).waitFor();
      expect((await coursesFold(page).getAttribute('aria-expanded')) === 'false', 'collapsed mode shuts it');
      await coursesFold(page).click();
      await page.reload();
      await coursesFold(page).waitFor();
      expect((await coursesFold(page).getAttribute('aria-expanded')) === 'false', 'collapsed mode does not remember a click');
    }
  );

  await one(
    'S8 Remember mode keeps a fold across reloads; Reset forgets it',
    () => lockedBuilder(),
    '/advisor/students/st1/schedule',
    async (page) => {
      // Always collapsed is the default, so pick Remember my choices first
      await page.evaluate(() => localStorage.setItem('campusos-foldmode:Advisor', 'remember'));
      await page.reload();
      await coursesFold(page).waitFor();
      const start = await coursesFold(page).getAttribute('aria-expanded');
      const flipped = start === 'true' ? 'false' : 'true';
      await coursesFold(page).click();
      await page.reload();
      await coursesFold(page).waitFor();
      expect((await coursesFold(page).getAttribute('aria-expanded')) === flipped, 'remembered after a reload');
      await page.goto(`${BASE}/profile`);
      await page.getByRole('button', { name: 'Display settings' }).click();
      await page.getByRole('button', { name: 'Reset remembered sections' }).click();
      await seen(page, 'Sections are back to their defaults.');
      await page.goto(`${BASE}/advisor/students/st1/schedule`);
      await coursesFold(page).waitFor();
      expect((await coursesFold(page).getAttribute('aria-expanded')) === start, 'back to default');
    }
  );

  await both(
    'S6 FilterBar: starts on advising students, inline filter, chip, caption and Clear all',
    () => directory(),
    '/coordinator/people',
    async (page, mock, width) => {
      await page.locator('.rescap', { hasText: /^1 of 3 students/ }).waitFor();
      await page.getByRole('button', { name: 'Clear all' }).click();
      await page.locator('.rescap', { hasText: /^3 of 3 students/ }).waitFor();
      if (width < 600)
        await page
          .locator('.fb-ph')
          .getByRole('button', { name: /^Filters/ })
          .click();
      await pick(page, 'Student type', 'Normal');
      await page.locator('.rescap', { hasText: /^2 of 3 students/ }).waitFor();
      await page.locator('.chips .chipx', { hasText: 'Student type: Normal' }).waitFor();
      await page.getByRole('button', { name: 'Clear all' }).click();
      await page.locator('.rescap', { hasText: /^3 of 3 students/ }).waitFor();
      expect((await page.getByRole('button', { name: 'Clear all' }).count()) === 0, 'Clear all only when something is set');
    }
  );

  await one(
    'S6 FilterBar: More filters opens in the same row and the button turns into Close; Hide filters keeps the search',
    () => directory(),
    '/coordinator/people',
    async (page) => {
      await page.locator('.rescap', { hasText: /^1 of 3 students/ }).waitFor();
      await page.getByRole('button', { name: 'Clear all' }).click();
      await page.locator('.rescap', { hasText: /^3 of 3 students/ }).waitFor();
      await page.getByRole('button', { name: /^More filters/ }).click();
      expect((await page.locator('.fpanel, .fpanel-c').count()) === 0, 'no separate filters box');
      const close = page.getByRole('button', { name: 'Close more filters' });
      await close.waitFor();
      expect((await page.locator('.fb .fb-more').count()) > 0, 'extra filters sit in the bar');
      await pick(page, 'Major', 'IET');
      await page.locator('.rescap', { hasText: /^1 of 3/ }).waitFor();
      await close.click();
      await page.getByRole('button', { name: /^More filters \(1\)/ }).waitFor();
      expect((await page.locator('.fb .fb-more').count()) === 0, 'extra filters closed');
      await page.getByRole('button', { name: 'Remove Major: IET' }).click();
      await page.locator('.rescap', { hasText: /^3 of 3 students/ }).waitFor();
      await pick(page, 'Student type', 'Advising');
      await page.getByRole('button', { name: 'Hide filters' }).click();
      await page.getByRole('button', { name: /Show filters \(1 active\)/ }).waitFor();
      expect(await page.getByRole('searchbox').first().isVisible(), 'search stays when filters are hidden');
      await page.reload();
      await page.getByRole('button', { name: /Show filters/ }).waitFor();
      expect(await page.getByRole('searchbox').first().isVisible(), 'search stays after reload');
      expect((await page.getByRole('button', { name: /^More filters/ }).count()) === 0, 'filters hidden after reload');
    }
  );

  await one(
    'S6 FilterBar: search with no match shows the no-match box',
    () => directory(),
    '/coordinator/people',
    async (page) => {
      await page.locator('.rescap', { hasText: /^1 of 3 students/ }).waitFor();
      await page.getByRole('searchbox').first().fill('zzz');
      await page.locator('.emp3').waitFor();
      await page.locator('.emp3').getByRole('button', { name: /Clear/ }).click();
      await page.locator('.rescap', { hasText: /of 3 students/ }).waitFor();
      expect((await page.locator('.emp3').count()) === 0, 'no-match box goes away');
    }
  );

  await both(
    'S11 calendar: days as rows, Free, Day off, clash, off-period time',
    () => mySchedule(),
    '/student/schedule',
    async (page, mock, width) => {
      const cal = page.getByRole('table', { name: /schedule|week/i }).first();
      await cal.waitFor();
      const rows = await cal.getByRole('rowheader').allTextContents();
      expect(rows.map((r) => r.trim()).join() === 'Saturday,Sunday,Monday,Tuesday,Wednesday,Thursday', `rows: ${rows}`);
      expect((await cal.locator('.off', { hasText: 'Day off' }).count()) === 3, 'three days off');
      expect((await cal.locator('.f', { hasText: 'Free' }).count()) > 0, 'free periods');
      await cal.locator('.x', { hasText: 'Clash' }).first().waitFor();
      await cal.locator('.wk-t', { hasText: '09:00–10:30' }).waitFor();
      const heads = await cal.getByRole('columnheader').allTextContents();
      expect(heads.length === 6, `one day column and five periods, got ${heads.length}`);
      const geo = await cal.evaluate((table) => {
        const box = (el) => el.getBoundingClientRect();
        const periods = [...table.querySelectorAll('[role="columnheader"]')].slice(1).map(box);
        const rows = {};
        let row = null;
        for (const el of table.children) {
          if (el.getAttribute('role') === 'rowheader') row = rows[el.textContent.trim()] = [];
          else if (row && el.getAttribute('role') === 'cell') row.push(box(el));
        }
        return {
          periods: periods.map((b) => [b.left, b.right]),
          rows: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.map((b) => [b.left, b.right])]))
        };
      });
      const near = (a, b) => Math.abs(a - b) <= 1.5;
      const [first] = geo.periods;
      const lastP = geo.periods[geo.periods.length - 1];
      for (const day of ['Monday', 'Wednesday', 'Thursday']) {
        const cells = geo.rows[day];
        expect(cells.length === 1 && near(cells[0][0], first[0]) && near(cells[0][1], lastP[1]), `${day} off fills all five periods: ${JSON.stringify(cells)}`);
      }
      for (const [day, cells] of Object.entries(geo.rows)) {
        const sorted = [...cells].sort((a, b) => a[0] - b[0]);
        expect(near(sorted[0][0], first[0]) && near(sorted[sorted.length - 1][1], lastP[1]), `${day} row covers the five periods`);
        for (let i = 1; i < sorted.length; i += 1) expect(near(sorted[i][0], sorted[i - 1][1]), `${day} has no gap between cells`);
        for (const [l, r] of cells)
          expect(geo.periods.some((p) => near(p[0], l)) && geo.periods.some((p) => near(p[1], r)), `${day} cell sits on period edges`);
      }
      const sunday = await cal.locator('[role="cell"]', { hasText: 'HUMA 701' }).boundingBox();
      expect(near(sunday.x, first[0]) && near(sunday.x + sunday.width, first[1]), 'the 09:00 lab sits inside the 1st period');
      expect((await cal.locator('[role="cell"]', { hasText: 'Free' }).filter({ hasText: 'Free' }).count()) >= 4, 'Sunday keeps four free periods');
      if (width === 390) {
        const off = cal.locator('.off', { hasText: 'Day off' }).first();
        const start = await off.evaluate((el) => {
          const cell = el.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el);
          const text = range.getBoundingClientRect();
          return { gap: text.left - cell.left, right: cell.right - text.right };
        });
        expect(start.gap < 16 && start.right > start.gap, `Day off sits at the start of the row on phones: ${JSON.stringify(start)}`);
        const fits = await page.evaluate(() => {
          const box = document.querySelector('.wk-scroll');
          return box.scrollWidth > box.clientWidth && getComputedStyle(box).overflowX !== 'visible';
        });
        expect(fits, 'the week scrolls inside its box on a phone');
      }
    }
  );

  finish();
}

if (require.main === module) run();

module.exports = { lockedBuilder, directory, mySchedule };
