const { ok, fail, USERS, Mock, both, one, expect, seen, finish } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const ADMIN = { _id: 'u-admin', id: 'u-admin', role: 'Administrator', fullName: 'Hany Fawzy' };

const person = (id, name, role = 'AdvisingStudent') => ({
  id,
  _id: id,
  fullName: name,
  studentId: `5${id.slice(-1)}-1060${id.slice(-1)}`,
  gucEmail: `${name.split(' ')[0].toLowerCase()}@student.guc.edu.eg`,
  role,
  studentType: role === 'AdvisingStudent' ? 'Advising' : 'Normal',
  isActive: true,
  major: 'MET',
  currentSemester: 7,
  workflowStatus: 'Draft',
  blockingStep: 'None',
  assignedAdvisor: role === 'AdvisingStudent' ? { id: 'u-mona', fullName: 'Mona Saleh', gucEmail: 'mona@guc.edu.eg' } : null
});

const PEOPLE = [person('st1', 'Farah Hesham'), person('st2', 'Nada Khaled'), person('st3', 'Tamer Hossam'), person('st9', 'Omar Khaled', 'NormalStudent')];

function record(user = USERS.advisor, extra = (m) => m) {
  const m = new Mock(user)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/notifications/mine/unread-count', ok({ unreadCount: 0 }))
    .on('GET', /^\/users\/st\d$/, ({ path }) => {
      const s = PEOPLE.find((p) => `/users/${p.id}` === path);
      return s ? ok(s) : fail(404, 'Student not found');
    })
    .on('GET', /^\/users\/st\d\/advising-summary$/, fail(404, 'No summary'))
    .on('GET', /^\/transcripts\/st\d\/mandatory-candidates$/, ok({ candidates: [], pending: {} }))
    .on('GET', /^\/transcripts\/st\d$/, ({ path }) => {
      const s = PEOPLE.find((p) => `/transcripts/${p.id}` === path);
      return ok({ student: s, completed: [], current: [], remaining: [] });
    })
    .on('GET', /^\/activityHistory\/st\d/, ok({ entries: [] }))
    .on('GET', /^\/exitExamRequests\/eligibility\/st\d$/, ok({ eligible: false, failedCourses: [], requests: [] }))
    .on('GET', '/slotChangeRequests', ok({ requests: [], total: 0 }))
    .on('GET', '/extraHoursRequests', ok([]));
  return extra(m);
}

// The graduation plan (and its exit-exam step) is only for semester 9 or later: serve st1 as semester 9.
const semester9 = (m) => m.on('GET', /^\/users\/st1$/, ok({ ...PEOPLE[0], currentSemester: 9 }));

const phone = (page) => page.viewportSize().width < 600;
const nav = (page) => page.getByRole('navigation', { name: 'This student' });
const section = (page) => page.getByRole('combobox', { name: 'Section' });
const tabs = (page) => (phone(page) ? section(page) : nav(page));
const menu = (page) => page.getByRole('navigation', { name: 'Main menu' });
const tabNames = async (page) => (await (phone(page) ? section(page).locator('option') : nav(page).locator('a.tab')).allTextContents()).map((t) => t.trim());
const current = async (page) => {
  await tabs(page).waitFor();
  if (phone(page)) return section(page).evaluate((el) => el.options[el.selectedIndex].textContent.trim());
  return (await nav(page).locator('a.tab[aria-current="page"]').textContent()).trim();
};
const at = (page, path) => page.waitForURL((url) => url.pathname + url.search + url.hash === path, { timeout: 8000 });

async function run() {
  await both(
    'S13 advisor record has four tabs, Overview hides the facts line',
    () => record(),
    '/advisor/students/st1',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      await tabs(page).waitFor();
      expect((await tabNames(page)).join() === 'Overview,Schedule,Records,Graduation', `tabs: ${await tabNames(page)}`);
      expect((await current(page)) === 'Overview', 'Overview is open');
      const hrefs = await page.locator('nav[aria-label="This student"] a.tab').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      expect(
        hrefs.join() === '/advisor/students/st1,/advisor/students/st1/schedule,/advisor/students/st1/records,/advisor/students/st1/graduation',
        `hrefs: ${hrefs}`
      );
      expect((await page.locator('.ph .sub').count()) === 0, 'no facts line on Overview');
    }
  );

  const withDraft = (m) =>
    m
      .on(
        'GET',
        '/advisingSchedules/st1',
        ok({
          student: { _id: 'st1', fullName: 'Farah Hesham', studentId: '51-10601' },
          academicTerm: { _id: TERM._id, year: 2026, season: 'Winter' },
          status: 'Ready for Student Review',
          isFinal: false,
          version: 1,
          bachelorProject: { included: false },
          courses: [],
          totalCreditHours: 0,
          weekly: {}
        })
      )
      .on('GET', /^\/advisingSchedules\/st1\/validation-issues/, ok({ isValid: true, issues: [] }))
      .on(
        'GET',
        /^\/advisingSchedules\/st1\/credit-hours/,
        ok({ selectedCreditHours: 0, allowedCreditHours: 34, remainingCreditHours: 34, maximumCreditHours: 34 })
      )
      .on(
        'GET',
        /^\/preferences\/st1/,
        ok({
          preferences: {
            preferredDays: ['Sunday'],
            avoidedDays: [],
            preferredTimeRanges: [],
            avoidedTimeRanges: [],
            preferredGroups: [],
            desiredDaysOff: [],
            note: ''
          }
        })
      );

  await both(
    'S13 advisor Schedule tab holds the builder with one preferences panel, then the week',
    () => record(USERS.advisor, withDraft),
    '/advisor/students/st1/schedule',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      expect((await current(page)) === 'Schedule', 'Schedule is open');
      expect((await page.locator('.ph', { hasText: '51-10601' }).count()) === 0, 'no student facts under the name');
      await page.getByRole('button', { name: /^Other courses/ }).waitFor();
      if (phone(page)) await page.locator('button.sbx-pbar', { hasText: "Farah's preferences" }).click();
      await page.locator('#preferences', { hasText: 'Sun' }).waitFor();
      expect((await page.locator('#preferences').count()) === 1, 'preferences shown once');
      expect((await page.locator('.rec-sect h2', { hasText: /^Preferences$/ }).count()) === 0, 'no separate Preferences section');
      expect((await page.locator('.ph').count()) === 1, 'one page head');
      expect((await tabs(page).count()) === 1, 'one tab row');
    }
  );

  await both(
    'S13 advisor Records tab opens the transcript, whose Back returns to Records',
    () => record(),
    '/advisor/students/st1/records',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      expect((await current(page)) === 'Records', 'Records is open');
      const link = page.getByRole('link', { name: /^View transcript →/ });
      expect((await link.getAttribute('href')) === '/advisor/students/st1/transcript', 'transcript link');
      await link.click();
      await at(page, '/advisor/students/st1/transcript');
      expect((await page.getByRole('navigation', { name: 'This student' }).count()) === 0, 'sub-page has no tab row');
      await page.locator('.ph').getByRole('button', { name: 'Back' }).click();
      await at(page, '/advisor/students/st1/records');
    }
  );

  const withSummary = (m) =>
    m.on('GET', /^\/users\/st\d\/advising-summary$/, ({ path }) =>
      ok({ student: PEOPLE.find((p) => path === `/users/${p.id}/advising-summary`), allowance: { allowedHours: 34 } })
    );
  await both(
    'S13 advisor Graduation tab: the exit exam is the last step of the graduation plan',
    () => record(USERS.advisor, (m) => semester9(withSummary(m))),
    '/advisor/students/st1/graduation#exit-exam',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      expect((await current(page)) === 'Graduation', 'Graduation is open');
      await page.locator('.gp-of', { hasText: 'Step 3 of 3' }).waitFor();
      await page.locator('.gp-st', { hasText: 'Exit exam' }).waitFor();
      await page.locator('#exit-exam').waitFor();
    }
  );

  for (const [label, reason, shown] of [
    ['no reason', '', false],
    ['a blank reason', '   ', false],
    ['a reason', 'Two failed courses remain (req 39).', true]
  ]) {
    await one(
      `S13 Graduation exit-exam step with ${label} (not possible) and no course in the Exit exam folder: no exit exam needed`,
      () =>
        record(USERS.advisor, (m) =>
          semester9(withSummary(m)).on('GET', /^\/exitExamRequests\/eligibility\/st\d$/, ok({ eligible: false, reason, failedCourses: [], requests: [] }))
        ),
      '/advisor/students/st1/graduation#exit-exam',
      async (page) => {
        // Step 3 is only about the course put in the plan's Exit exam folder; with none (none can go there), nothing is needed.
        const section = page.locator('#exit-exam');
        await section.getByText('No exit exam is needed').waitFor();
        expect((await section.getByText('To use one, move').count()) === 0, 'no hint to move a course: none can take an exit exam');
        expect((await section.locator('.why').count()) === 0, `warning boxes: ${await section.locator('.why').count()} (reason "${reason}", shown before: ${shown})`);
      }
    );
  }

  await one(
    'S13 tab row stays when a tab fails to load',
    () => record(USERS.advisor, (m) => m.on('GET', /^\/transcripts\/st\d$/, fail(500, 'Server error'))),
    '/advisor/students/st1/records',
    async (page) => {
      await seen(page, 'Could not load the academic history');
      expect((await tabNames(page)).length === 4, 'tabs still there');
    }
  );

  await one(
    'S13 old advisor addresses redirect and keep the query',
    () => record(),
    '/advisor/students',
    async (page) => {
      for (const [from, to] of [
        ['/advisor/students/st1/history?view=remaining', '/advisor/students/st1/records?view=remaining'],
        ['/advisor/students/st1/builder?course=c1', '/advisor/students/st1/schedule?course=c1'],
        ['/advisor/students/st1/preferences?term=t1', '/advisor/students/st1/schedule?term=t1#preferences'],
        ['/advisor/students/st1/graduation-plan', '/advisor/students/st1/graduation'],
        ['/advisor/students/st1/exit-exam', '/advisor/students/st1/graduation#exit-exam']
      ]) {
        await page.goto(BASE + from);
        await at(page, to);
      }
    }
  );

  await one(
    'S13 old coordinator and admin addresses redirect',
    () => record(USERS.coordinator),
    '/coordinator/people',
    async (page, mock) => {
      for (const [from, to] of [
        ['/coordinator/people/st1/advising', '/coordinator/people/st1/progress'],
        ['/coordinator/people/st1/builder', '/coordinator/people/st1/schedule'],
        ['/coordinator/people/st1/preferences', '/coordinator/people/st1/schedule#preferences'],
        ['/coordinator/people/st1/history?view=current', '/coordinator/people/st1/records?view=current'],
        ['/coordinator/people/st1/activity?action=Processed', '/coordinator/people/st1/records?action=Processed#schedule-history']
      ]) {
        await page.goto(BASE + from);
        await at(page, to);
      }
      mock.user = ADMIN;
      for (const [from, to] of [
        ['/admin/people/st1/advising', '/admin/people/st1'],
        ['/admin/people/st1/activity?from=2026-01-01', '/admin/people/st1/history?from=2026-01-01']
      ]) {
        await page.goto(BASE + from);
        await at(page, to);
      }
    }
  );

  await both(
    'S13 coordinator: advising student Overview holds profile and advising, Progress holds workflow and mandatory courses',
    () => record(USERS.coordinator),
    '/coordinator/people/st1',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      await tabs(page).waitFor();
      expect((await tabNames(page)).join() === 'Overview,Progress,Schedule,Records', `tabs: ${await tabNames(page)}`);
      expect((await current(page)) === 'Overview', 'Overview open');
      await page.locator('.rec-body .fhr', { hasText: 'Profile' }).waitFor();
      await page.locator('.rec-body .fhr', { hasText: 'Advising' }).first().waitFor();
      expect((await page.locator('.rec-body .fhr', { hasText: 'Mandatory-course candidates' }).count()) === 0, 'mandatory courses are on Progress');
      await page.goto(BASE + '/coordinator/people/st1/progress');
      expect((await current(page)) === 'Progress', 'Progress open');
      await page.locator('.rec-body .fhr', { hasText: 'Mandatory-course candidates' }).waitFor();
      await page.locator('.rec-body .fhr', { hasText: 'Scheduling workflow' }).waitFor();
    }
  );

  await one(
    'S13 coordinator Records tab has the schedule history section',
    () => record(USERS.coordinator),
    '/coordinator/people/st1/records',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      expect((await current(page)) === 'Records', 'Records is open');
      await page.locator('#schedule-history .rec-shd h2', { hasText: 'Schedule history' }).waitFor();
      await page
        .locator('#schedule-history')
        .getByRole('button', { name: /Export/ })
        .waitFor();
    }
  );

  await one(
    'S13 normal student: Overview and Schedule tabs, no advising folds',
    () => record(USERS.coordinator),
    '/coordinator/people/st9',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Omar Khaled' }).waitFor();
      await tabs(page).waitFor();
      expect((await tabNames(page)).join() === 'Overview,Schedule', `tabs: ${await tabNames(page)}`);
      expect((await page.locator('.rec-body .fhr', { hasText: 'Mandatory-course candidates' }).count()) === 0, 'no mandatory courses for a normal student');
    }
  );

  await both(
    'S13 admin: advising student has Overview, Schedule, Schedule history',
    () => record(ADMIN),
    '/admin/people/st1/history',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      await tabs(page).waitFor();
      expect((await tabNames(page)).join() === 'Overview,Schedule,Schedule history', `tabs: ${await tabNames(page)}`);
      expect((await current(page)) === 'Schedule history', 'history open');
      await page
        .locator('.ph')
        .getByRole('button', { name: /Export/ })
        .waitFor();
    }
  );

  await one(
    'S13 every tab records a recent student',
    () => record(USERS.advisor, withSummary),
    '/advisor/students',
    async (page) => {
      const names = async () => (await menu(page).locator('a.rec').allTextContents()).map((t) => t.trim()).join();
      for (const [path, name, list] of [
        ['/advisor/students/st1/records', 'Farah Hesham', 'Farah Hesham'],
        ['/advisor/students/st2/graduation', 'Nada Khaled', 'Nada Khaled,Farah Hesham'],
        ['/advisor/students/st3/schedule', 'Tamer Hossam', 'Tamer Hossam,Nada Khaled,Farah Hesham'],
        ['/advisor/students/st1/records', 'Farah Hesham', 'Farah Hesham,Tamer Hossam,Nada Khaled']
      ]) {
        await page.goto(BASE + path);
        await page.locator('.ph h1', { hasText: name }).waitFor();
        await page
          .waitForFunction(
            (want) => [...document.querySelectorAll('nav[aria-label="Main menu"] a.rec')].map((a) => a.textContent.trim()).join() === want,
            list,
            { timeout: 5000 }
          )
          .catch(async () => {
            throw new Error(`after ${path}: ${await names()}`);
          });
      }
      expect((await names()) === 'Farah Hesham,Tamer Hossam,Nada Khaled', 'newest first, no duplicates');
      await page.goto(`${BASE}/advisor/students/st1/schedule`);
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      const on = menu(page).locator('a.rec[aria-current="page"]');
      expect((await on.count()) === 1 && (await on.textContent()).trim() === 'Farah Hesham', 'the open student is marked on another tab');
      expect((await on.getAttribute('href')) === '/advisor/students/st1', 'recent links to Overview');
    }
  );

  await one(
    'S13 coordinator tabs record recents too',
    () => record(USERS.coordinator),
    '/coordinator/people',
    async (page) => {
      await page.goto(`${BASE}/coordinator/people/st2/records`);
      await page.locator('.ph h1', { hasText: 'Nada Khaled' }).waitFor();
      await page.goto(`${BASE}/coordinator/people/st1/schedule`);
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      await page.waitForFunction(
        () => [...document.querySelectorAll('nav[aria-label="Main menu"] a.rec')].map((a) => a.textContent.trim()).join() === 'Farah Hesham,Nada Khaled'
      );
    }
  );

  await one(
    'S13 a deleted student opened from a tab leaves the recents',
    () => record(),
    '/advisor/students',
    async (page) => {
      await page.goto(`${BASE}/advisor/students/st2/records`);
      await page.locator('.ph h1', { hasText: 'Nada Khaled' }).waitFor();
      await page.goto(`${BASE}/advisor/students/st3/schedule`);
      await page.locator('.ph h1', { hasText: 'Tamer Hossam' }).waitFor();
      const gone = PEOPLE.splice(2, 1);
      await page.goto(`${BASE}/advisor/students/st3/schedule`);
      await page.waitForFunction(
        () => [...document.querySelectorAll('nav[aria-label="Main menu"] a.rec')].map((a) => a.textContent.trim()).join() === 'Nada Khaled'
      );
      PEOPLE.splice(2, 0, ...gone);
      await seen(page, 'Student not found');
    }
  );

  finish();
}

if (require.main === module) run();

module.exports = { record, person };
