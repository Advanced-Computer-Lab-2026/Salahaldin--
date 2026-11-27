const { ok, fail, USERS, Mock, both, one, expect, seen, notSeen, finish } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');

const MONA = { id: 'u-mona', fullName: 'Mona Saleh', gucEmail: 'mona@guc.edu.eg' };
const KARIM = { id: 'u-karim', fullName: 'Karim Fawzy', gucEmail: 'karim@guc.edu.eg' };

const student = (id, name, extra = {}) => ({
  id,
  _id: id,
  fullName: name,
  studentId: `5${id.slice(-1)}-1060${id.slice(-1)}`,
  gucEmail: `${name.split(' ')[0].toLowerCase()}@student.guc.edu.eg`,
  role: 'AdvisingStudent',
  studentType: 'Advising',
  isActive: true,
  major: 'DMET',
  currentSemester: 7,
  gpa: 1.92,
  completedHours: 142,
  workflowStatus: 'Draft',
  blockingStep: 'Advisor must fix the draft',
  advisingReason: 'Unattended Courses',
  pendingRequestTypes: [],
  assignedAdvisor: MONA,
  lastUpdate: '2026-11-20T10:00:00Z',
  ...extra
});

const LIST = [
  student('st1', 'Farah Hesham'),
  student('st2', 'Nada Khaled', { workflowStatus: 'Ready for Student Review', blockingStep: 'Student must review the schedule' }),
  student('st3', 'Tamer Hossam', { assignedAdvisor: KARIM, workflowStatus: 'Not Started', blockingStep: 'Advisor must create the draft' })
];

function base(user = USERS.advisor) {
  return new Mock(user)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/notifications/mine/unread-count', ok({ unreadCount: 0 }))
    .on('GET', /^\/users\/advisors\/students/, ({ search }) => {
      const rows = search.get('advisor') === 'me' ? LIST.filter((s) => s.assignedAdvisor.id === 'u-mona') : LIST;
      return ok({ students: rows, total: rows.length });
    })
    .on('GET', /^\/users\/st\d$/, ({ path }) => {
      const s = LIST.find((p) => `/users/${p.id}` === path);
      return s ? ok(s) : fail(404, 'Student not found');
    })
    .on('GET', /^\/users\/st\d\/advising-summary$/, ({ path }) =>
      ok({
        student: LIST.find((p) => path.startsWith(`/users/${p.id}/`)),
        advisingReason: 'Unattended Courses',
        allowance: { semester: 7, standardHours: 28, allowedHours: 28, onProbation: false, canIncrease: true, maxWithExtraHours: 34, rule: '' },
        workflow: { status: 'Draft', academicTerm: 'Winter 2026' },
        bachelorProject: {
          eligible: true,
          summary: 'Two failed courses from semesters 1–6; every English course passed.',
          englishCourses: [],
          unfinishedCourses: []
        }
      })
    )
    .on('GET', /^\/transcripts\/st\d\/mandatory-candidates$/, ok({ candidates: [], pending: {} }))
    .on('GET', /^\/transcripts\/st\d$/, ({ path }) =>
      ok({
        student: LIST.find((p) => `/transcripts/${p.id}` === path),
        completed: [],
        current: [],
        remaining: []
      })
    )
    .on(
      'GET',
      /^\/exitExamRequests\/eligibility\/st\d$/,
      ok({ eligible: false, reason: 'Farah has 2 remaining failed courses.', failedCourses: [], requests: [] })
    )
    .on('GET', '/slotChangeRequests', ok({ requests: [], total: 0 }))
    .on('GET', '/extraHoursRequests', ok([]))
    .on('GET', /^\/advisingSchedules\/st\d\/credit-hours/, ok({ selectedCreditHours: 18, allowedCreditHours: 28, maximumCreditHours: 34 }))
    .on(
      'GET',
      /^\/advisingSchedules\/st\d\/validation-issues/,
      ok({ isValid: false, issues: [{ code: 'TIMETABLE_CLASH', courseCodes: ['CSEN 601'], message: 'Clashes with DMET 503.' }] })
    );
}

const EXTRA = [
  {
    _id: 'x1',
    student: { _id: 'st1', fullName: 'Farah Hesham', studentId: '51-10601' },
    requestedBy: { _id: 'u-mona', fullName: 'Mona Saleh' },
    courses: [{ course: { _id: 'c1', courseCode: 'CSEN 1042', courseName: 'Thesis' }, hours: 4 }],
    coordinatorDecision: 'Pending',
    createdAt: '2026-11-16T11:20:00Z'
  },
  {
    _id: 'x2',
    student: { _id: 'st2', fullName: 'Nada Khaled', studentId: '52-10602' },
    requestedBy: { _id: 'u-mona', fullName: 'Mona Saleh' },
    courses: [{ course: { _id: 'c2', courseCode: 'HUMA 701', courseName: 'Research Methods' }, hours: 2 }],
    coordinatorDecision: 'Approved',
    settlementStatus: 'Paid',
    settlementOption: 'Wallet',
    createdAt: '2026-11-03T13:45:00Z'
  }
];

const PLANS = [
  {
    id: 'g1',
    student: { id: 'st1', fullName: 'Farah Hesham', studentId: '51-10601' },
    status: 'Submitted',
    submittedAt: '2026-11-21T12:40:00Z',
    terms: ['Winter 2026', 'Spring 2027'],
    totalHours: 40,
    exitExamCourse: { courseCode: 'CSEN 702' }
  },
  {
    id: 'g2',
    student: { id: 'st2', fullName: 'Nada Khaled', studentId: '52-10602' },
    status: 'Draft',
    returnedByCoordinator: true,
    submittedAt: '2026-11-18T09:00:00Z',
    terms: ['Spring 2027'],
    totalHours: 38
  },
  {
    id: 'g3',
    student: { id: 'st3', fullName: 'Tamer Hossam', studentId: '53-10603' },
    status: 'Draft',
    returnedByCoordinator: false,
    terms: [],
    totalHours: 0
  },
  {
    id: 'g4',
    student: { id: 'st4', fullName: 'Omar Adel', studentId: '54-10604' },
    status: 'Accepted',
    submittedAt: '2026-11-09T09:00:00Z',
    terms: ['Winter 2026'],
    totalHours: 26
  }
];

async function run() {
  await both(
    'P1 Advising students: no counts strip, quick views, rows open the student',
    () => base(),
    '/advisor/students',
    async (page, mock, width) => {
      await seen(page, 'Farah Hesham');
      expect((await page.locator('.facts').count()) === 0, 'no facts strip');
      if (width < 600)
        await page
          .locator('select.qsel option', { hasText: /My assigned students/ })
          .first()
          .waitFor({ state: 'attached' });
      else
        await page
          .getByRole('group', { name: 'Show' })
          .getByRole('button', { name: /My students/ })
          .waitFor();
      const row = page.getByRole('link', { name: "Open Farah Hesham's advising details" });
      expect((await row.getAttribute('href')) === '/advisor/students/st1', 'row links to the record');
      // the Status column is only the chip: no blocking-step ("Your turn", "Waiting for …") lines
      expect((await page.locator('.stc-nx').count()) === 0, 'no blocking-step line in the list');
      await seen(page, 'Karim Fawzy');
    }
  );

  await one(
    'P9 Schedule builder list shows hours and problems',
    () => base(),
    '/advisor/schedule-builder?view=all',
    async (page) => {
      await seen(page, 'Farah Hesham');
      await seen(page, '18 of 28 h');
      await seen(page, '1 problem');
    }
  );

  await both(
    'P10 Extra hours: caption, status sentence, Withdraw window says it cannot be undone',
    () =>
      base()
        .on('GET', '/extraHoursRequests', ok(EXTRA))
        .on('POST', '/extraHoursRequests/x1/withdraw', ok({ scheduleStatus: 'Draft' })),
    '/advisor/plans',
    async (page, mock) => {
      await page.locator('.rescap', { hasText: '2 requests' }).waitFor();
      await seen(page, '1 waiting for the coordinator');
      await seen(page, 'Waiting for the coordinator to decide.');
      await seen(page, 'Paid by wallet. The hours are active.');
      expect((await page.getByRole('button', { name: 'Withdraw…' }).count()) === 1, 'only the pending one can be withdrawn');
      await page.getByRole('button', { name: 'Withdraw…' }).click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, "This can't be undone.");
      await dialog.getByRole('button', { name: 'Withdraw request' }).click();
      await seen(page, "Request withdrawn. Farah's schedule is back to Draft.");
      expect(Boolean(mock.last('POST', '/extraHoursRequests/x1/withdraw')), 'withdraw sent');
    }
  );

  await both(
    'P31 Graduation plans: private drafts left out, returned plan is your turn',
    () => base().on('GET', /^\/graduationPlans$/, ok({ plans: PLANS, total: 4 })),
    '/advisor/plans/graduation',
    async (page) => {
      await page.locator('.rescap', { hasText: '3 plans' }).waitFor();
      await seen(page, "Private drafts you haven't submitted are on each student's Graduation tab");
      await notSeen(page, 'Tamer Hossam');
      await page.locator('.stc-nx', { hasText: "Your turn: fix it with the coordinator's note and submit again." }).waitFor();
      await seen(page, 'Omar can see it.');
      await seen(page, '2 terms + exit exam');
      const row = page.getByRole('link', { name: "Open Nada Khaled's graduation plan" });
      expect((await row.getAttribute('href')) === '/advisor/students/st2/graduation', 'opens the Graduation tab');
    }
  );

  for (const [tab, path] of [
    ['Overview', '/advisor/students/st1'],
    ['Records', '/advisor/students/st1/records']
  ]) {
    await both(
      `P3 ${tab} tab: sections are folds, Collapse all shows, the student loads once`,
      () => base().on('GET', '/graduationPlans/draft/st1', ok({ _id: 'g9', status: 'Draft', courseAssignments: [] })),
      path,
      async (page, mock) => {
        await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
        const all = page.locator('.rec-frame').getByRole('button', { name: /Collapse all|Expand all/ });
        await all.waitFor();
        await page.waitForTimeout(300);
        const loads = mock.calls.filter((c) => c.method === 'GET' && c.path === '/users/st1').length;
        expect(loads <= 1, `/users/st1 loaded ${loads} times`);
        await all.click();
        await page.getByRole('button', { name: 'Expand all' }).waitFor();
      }
    );
  }

  await one(
    'P3 Overview: ID card next to the advising card (bachelor project Eligible), no candidates fold (on the Schedule tab)',
    () => base(),
    '/advisor/students/st1',
    async (page) => {
      await page.locator('.details-pair .idc', { hasText: '51-10601' }).waitFor();
      await page.locator('.details-pair .icard .ic-row', { hasText: 'Eligible' }).first().waitFor();
      expect((await page.getByText('Mandatory-course candidates').count()) === 0, 'no mandatory candidates on the overview');
      expect((await page.locator('.facts').count()) === 0, 'no KPI row');
    }
  );

  await one(
    'P3 Records: GPA card with major and advisor, links to remaining courses (own page), current courses (Schedule) and the transcript',
    () => base(),
    '/advisor/students/st1/records',
    async (page) => {
      // the three links sit beside the card (a nav of tiles), each with a one-line hint
      const tiles = page.getByRole('navigation', { name: 'More of the academic history' });
      await tiles.getByRole('link', { name: /^View transcript →/ }).waitFor();
      await tiles.getByRole('link', { name: /^Current courses →/ }).waitFor();
      const remaining = tiles.getByRole('link', { name: /^Remaining courses →/ });
      await remaining.waitFor();
      expect((await remaining.getAttribute('href')) === '/advisor/students/st1/records/remaining', 'opens the remaining courses page');
      for (const key of ['GPA', 'Major', 'Advisor']) await page.locator('.rf-stats dt', { hasText: key }).waitFor();
      for (const name of ['Current courses', 'Completed courses', 'Remaining courses']) {
        expect((await page.locator('.fhr h2', { hasText: name }).count()) === 0, `no ${name} fold`);
      }
    }
  );

  await one(
    'P3 Remaining courses page: only the title and the table of remaining courses, Back to Records',
    () => base(),
    '/advisor/students/st1/records/remaining',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Remaining courses' }).waitFor();
      await page.getByRole('group', { name: /remaining courses/i }).or(page.locator('.rf-remaining')).first().waitFor();
      expect((await page.locator('.fhr').count()) === 0, 'no folds');
      expect((await page.getByRole('navigation', { name: 'This student' }).count()) === 0, 'no record tabs');
    }
  );

  await one(
    'P30 Graduation: below semester 9 the plan is not available (no New graduation plan button, the reason is shown)',
    () => base(),
    '/advisor/students/st1/graduation',
    async (page) => {
      await page.locator('.gp-none', { hasText: 'semester 9 or later' }).waitFor();
      expect((await page.getByRole('button', { name: 'Create graduation plan' }).count()) === 0, 'no Create graduation plan below semester 9');
      expect((await page.locator('#exit-exam').count()) === 0, 'the exit exam is part of the plan, so it is not shown either');
    }
  );

  await one(
    'P30 Exit exam: Send request stays off until the explanation is written, then asks first',
    () =>
      base().on(
        'GET',
        /^\/exitExamRequests\/eligibility\/st1$/,
        ok({
          eligible: true,
          student: { fullName: 'Farah Hesham', studentId: '51-10601' },
          failedCourses: [
            {
              id: 'c7',
              courseCode: 'CSEN 702',
              courseName: 'Operating Systems',
              creditHours: 4,
              reasons: ['Failed'],
              offeringSeason: ['Winter'],
              attempts: [{ season: 'Winter', academicYear: 2025, grade: 'F' }]
            }
          ],
          placement: {
            terms: [
              { id: 't1', season: 'Winter', year: 2026, offered: true },
              { id: 't2', season: 'Spring', year: 2027, offered: false }
            ],
            missingSeasons: [],
            offeredInNextTerms: true
          },
          requests: []
        })
      )
        // semester 9, so the graduation plan (and its exit-exam step) is available
        .on('GET', /^\/users\/st1$/, ok({ ...LIST.find((p) => p.id === 'st1'), currentSemester: 9 }))
        // CSEN 702 is a remaining course of the plan, so it can be moved to the Exit exam folder in step 1
        .on('GET', /^\/transcripts\/st1$/, ({ path }) =>
          ok({
            student: LIST.find((p) => `/transcripts/${p.id}` === path),
            completed: [],
            current: [],
            remaining: [{ _id: 'c7', courseCode: 'CSEN 702', courseName: 'Operating Systems', creditHours: 4, courseType: 'Core', offeringSeason: ['Winter'], prerequisites: [] }]
          })
        ),
    '/advisor/students/st1/graduation#exit-exam',
    async (page) => {
      // Nothing is in the Exit exam folder yet, so step 3 needs no exit exam; put CSEN 702 there in step 1.
      await page.locator('#exit-exam').getByText('No exit exam is needed').waitFor();
      await page.getByRole('button', { name: /^Back to step 2/ }).click();
      await page.getByRole('button', { name: /^Back to step 1/ }).click();
      await page.getByRole('combobox', { name: 'Move CSEN 702 to another term' }).selectOption({ label: 'Exit exam' });
      await page.getByRole('button', { name: /^Next: step 2/ }).click();
      await page.getByRole('button', { name: /^Next: step 3/ }).click();
      const send = page.getByRole('button', { name: 'Request exit exam…' });
      await send.waitFor();
      expect(await send.isDisabled(), 'off without an explanation');
      await seen(page, "Offered in Winter 2026, so explain why it still can't go there.");
      await page.getByLabel(/Why it can't be placed/).fill('Only offered in Winter, and she graduates before the next one.');
      await send.click();
      await seen(page.getByRole('dialog'), "You can't take it back once it is sent.");
    }
  );

  const recordMock = () =>
    base()
      .on('GET', '/graduationPlans/draft/st1', ok({ _id: 'g9', status: 'Draft', courseAssignments: [] }))
      .on(
        'GET',
        '/advisingSchedules/st1',
        ok({
          student: { _id: 'st1', fullName: 'Farah Hesham', studentId: '51-10601' },
          academicTerm: { _id: TERM._id, year: 2026, season: 'Winter' },
          status: 'Draft',
          isFinal: false,
          version: 1,
          bachelorProject: { included: false },
          courses: [],
          totalCreditHours: 0,
          weekly: {}
        })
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

  for (const [tab, path] of [
    ['Overview', '/advisor/students/st1'],
    ['Schedule', '/advisor/students/st1/schedule'],
    ['Records', '/advisor/students/st1/records'],
    ['Graduation', '/advisor/students/st1/graduation']
  ]) {
    await both(`P3 ${tab} tab sits in one paper box joined to the open tab, nothing on the background`, recordMock, path, async (page) => {
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      await page.locator('.rec-body .fhr').first().waitFor();
      await page.waitForTimeout(300);
      const out = await page.evaluate(() => {
        const main = document.querySelector('.main') || document.body;
        const loose = [...main.querySelectorAll('.fhr, .fsec, h2, h3, .win, .tbl, .icard, .idc, .facts, .gp-foot, .btn, .alert')]
          .filter((el) => !el.closest('.ph, .rec-frame, .modal, .back, .toast2, .sbx-pin') && el.getClientRects().length > 0)
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ').join('.')}`);
        const frame = document.querySelector('.rec-frame');
        const body = frame?.querySelector(':scope > .rec-body');
        const on = frame?.querySelector('.rtabs .tab.on');
        const bg = frame ? getComputedStyle(frame).backgroundColor : '';
        const paper = (() => {
          const probe = document.createElement('i');
          probe.style.background = 'var(--paper)';
          document.body.appendChild(probe);
          const c = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return c;
        })();
        const line = frame?.querySelector('.rtabs');
        const gap = on && body && line ? Math.round(line.getBoundingClientRect().bottom - on.getBoundingClientRect().bottom) : null;
        return { loose, bg, paper, gap, frames: document.querySelectorAll('.rec-frame').length };
      });
      expect(out.frames === 1, `one record box, found ${out.frames}`);
      expect(out.loose.length === 0, `on the background: ${out.loose.slice(0, 5).join(', ')}`);
      expect(out.bg === out.paper, `box is paper: ${out.bg} vs ${out.paper}`);
      expect(out.gap !== null && out.gap <= 0, `open tab joins the box (gap ${out.gap})`);
    });
  }

  await one('P3 Schedule tab shows the schedule status once', recordMock, '/advisor/students/st1/schedule', async (page) => {
    await page.locator('.ph .chip', { hasText: 'Draft' }).waitFor();
    // the open draft first shows what is added so far; Edit draft goes to step 1
    await page.getByRole('button', { name: 'Edit draft' }).waitFor();
    await page.getByRole('button', { name: 'Edit draft' }).click();
    await page.locator('.sbx-of', { hasText: 'Step 1 of' }).waitFor();
    await page.waitForTimeout(500);
    const chips = await page.locator('.ph .chip, .rec-body .chip', { hasText: /^\s*Draft\s*$/ }).count();
    expect(chips === 1, `Draft chip shown ${chips} times`);
    await notSeen(page, 'Status Draft');
  });

  const SLOTS = [
    {
      id: 'q1',
      status: 'Pending',
      academicTerm: { id: TERM._id, label: 'Winter 2026' },
      course: { id: 'c1', courseCode: 'CSEN 601', courseName: 'Computer Architecture' },
      currentSlot: { type: 'Tutorial', groupNumber: 4, day: 'Sunday', startTime: '08:30', endTime: '10:00', room: 'C7.301' },
      preferenceNote: 'I work on Sunday mornings, any later tutorial works.',
      submittedAt: '2026-11-24T09:15:00Z',
      updatedAt: '2026-11-24T09:15:00Z',
      response: null,
      student: { id: 'st1', fullName: 'Farah Hesham', studentId: '51-10601' },
      advisor: MONA
    },
    {
      id: 'q2',
      status: 'Approved',
      academicTerm: { id: TERM._id, label: 'Winter 2026' },
      course: { id: 'c2', courseCode: 'DMET 503', courseName: 'Image Processing' },
      currentSlot: { type: 'Lab', groupNumber: 2, day: 'Monday', startTime: '11:45', endTime: '13:15', room: 'C6.204' },
      preferenceNote: '',
      submittedAt: '2026-11-20T10:00:00Z',
      updatedAt: '2026-11-21T10:00:00Z',
      response: { decision: 'Approved', note: '' },
      student: { id: 'st2', fullName: 'Nada Khaled', studentId: '52-10602' },
      advisor: MONA
    }
  ];

  await both(
    "P10 Slot changes list shows the student's note",
    () => base().on('GET', '/slotChangeRequests', ok({ requests: SLOTS, total: 2 })),
    '/advisor/plans/slot-changes',
    async (page, mock, width) => {
      await seen(page, 'Farah Hesham');
      if (width === 1440) await page.locator('.scr-tbl .th', { hasText: "Student's note" }).waitFor();
      await page.locator('.scr-row', { hasText: 'Farah Hesham' }).locator('.scr-note', { hasText: 'I work on Sunday mornings' }).waitFor();
      await page.locator('.scr-row', { hasText: 'Nada Khaled' }).locator('.scr-note', { hasText: 'No note' }).waitFor();
    }
  );

  for (const [label, reason, line] of [
    ['a reason', 'Farah has 2 remaining failed courses.', false],
    ['no reason and no failed course', '', true]
  ]) {
    await one(
      `P30 Exit exam step with ${label} (not possible): no course in the Exit exam folder, so none is needed`,
      () =>
        base()
          .on('GET', /^\/exitExamRequests\/eligibility\/st1$/, ok({ eligible: false, reason, failedCourses: [], requests: [] }))
          // semester 9, so the graduation plan (and its exit-exam step) is available
          .on('GET', /^\/users\/st1$/, ok({ ...LIST.find((p) => p.id === 'st1'), currentSemester: 9 })),
      '/advisor/students/st1/graduation#exit-exam',
      async (page) => {
        const section = page.locator('#exit-exam');
        await section.getByText('No exit exam is needed').waitFor();
        expect((await section.locator('.why').count()) === 0, `no reason box (reason "${reason}", no-failed line before: ${line})`);
      }
    );
  }

  const ORDER = 'Overview,Schedule,Records,Graduation';
  for (const [tab, path] of [
    ['Overview', '/advisor/students/st1'],
    ['Schedule', '/advisor/students/st1/schedule'],
    ['Records', '/advisor/students/st1/records']
  ]) {
    await one(`P3 ${tab} open: tabs keep their order on one row, open tab in view, Collapse all beside them`, recordMock, path, async (page) => {
      const width = 1440;
      const nav = page.getByRole('navigation', { name: 'This student' });
      await nav.locator('a.tab[aria-current="page"]', { hasText: tab }).waitFor();
      await page
        .locator('.rec-frame')
        .getByRole('button', { name: /Collapse all|Expand all/ })
        .waitFor();
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => {
        const nav = document.querySelector('.rtabs');
        const tabs = [...nav.querySelectorAll('a.tab')];
        const on = nav.querySelector('a.tab.on').getBoundingClientRect();
        const box = nav.getBoundingClientRect();
        const all = document.querySelector('.rt-end .disc, .rt-end button').getBoundingClientRect();
        const body = document.querySelector('.rec-body').getBoundingClientRect();
        return {
          names: tabs.map((t) => t.textContent.trim()).join(),
          tops: tabs.map((t) => Math.round(t.getBoundingClientRect().top)),
          inView: on.left >= box.left - 1 && on.right <= box.right + 1,
          allBelow: all.top >= box.bottom - 1,
          allBeside: all.bottom <= box.bottom + 1 && all.left >= box.right - 1,
          gap: Math.round(box.bottom - on.bottom),
          inside: body.top >= box.bottom - 1
        };
      });
      expect(r.names === ORDER, `tab order: ${r.names}`);
      expect(Math.max(...r.tops) - Math.min(...r.tops) <= 6, `one row: ${r.tops}`);
      expect(r.inView, 'open tab scrolled into view');
      expect(r.gap <= 0 && r.inside, `open tab covers the line and joins the box (gap ${r.gap})`);
      if (width === 390) expect(r.allBelow, 'Collapse all sits below the tab row on phones');
      else expect(r.allBeside, 'Collapse all sits beside the tabs on desktop');
    });
    await both(`P3 ${tab} open on a phone: the Section select names the open tab`, recordMock, path, async (page, mock, width) => {
      if (width >= 600) return;
      const select = page.getByRole('combobox', { name: 'Section' });
      await select.waitFor();
      const names = (await select.locator('option').allTextContents()).map((t) => t.trim()).join();
      expect(names === ORDER, `section order: ${names}`);
      expect((await select.evaluate((el) => el.options[el.selectedIndex].textContent.trim())) === tab, 'open tab selected');
    });
  }

  await one('P3 Graduation tab has two folds, so no Collapse all', recordMock, '/advisor/students/st1/graduation', async (page) => {
    await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
    await page.waitForTimeout(500);
    expect((await page.getByRole('button', { name: /Collapse all|Expand all/ }).count()) === 0, 'no Collapse all with two folds');
  });

  await one(
    'P3 Graduation draft: step 1 places the courses, step 2 has the four checks, a Your turn box',
    () =>
      base()
        .on('GET', '/graduationPlans/draft/st1', ok({ _id: 'g9', status: 'Draft', courseAssignments: [] }))
        .on('GET', /^\/users\/st1$/, ok({ ...LIST.find((p) => p.id === 'st1'), currentSemester: 9 })),
    '/advisor/students/st1/graduation',
    async (page) => {
      await page.locator('.gp-of', { hasText: 'Step 1 of 3' }).waitFor();
      await page.locator('[role="tree"]').waitFor();
      await page.locator('.ph .nextbox .yt', { hasText: 'Your turn:' }).waitFor();
      await page.getByRole('button', { name: /^Next: step 2/ }).click();
      const list = page.getByRole('list', { name: 'Checks before you submit' });
      await list.waitFor();
      expect((await list.getByRole('listitem').count()) === 4, 'four checks');
      const order = await page.evaluate(() => {
        const checks = document.querySelector('.gp-checks');
        const foot = document.querySelector('.gp-foot');
        return Boolean(checks && foot && checks.compareDocumentPosition(foot) & 4);
      });
      expect(order, 'checks sit above the Back / Next buttons');
    }
  );

  await one(
    'P10 Extra-hours details: request card and courses and cost on one row, no eligibility or status history',
    () =>
      base()
        .on(
          'GET',
          '/extraHoursRequests/x1/status',
          ok({
            coordinatorDecision: 'Pending',
            events: [{ action: 'Submitted', at: '2026-11-16T11:20:00Z', actor: { fullName: 'Mona Saleh', role: 'Advisor' } }],
            settlements: []
          })
        )
        .on('GET', '/extraHoursRequests/x1', ok(EXTRA[0])),
    '/advisor/plans/extra-hours/x1',
    async (page) => {
      const row = page.locator('.ehr-top');
      await row.waitFor();
      await row.locator('.ehr-copy').waitFor();
      expect((await row.locator('.win-t').count()) === 0, 'no striped title bars inside');
      const heads = (await page.locator('main h2').allTextContents()).map((t) => t.trim());
      // the advisor's view: the request card beside Courses and cost; no eligibility, no status history
      expect(heads.join('|') === 'Courses and cost', `headings: ${heads.join('|')}`);
    }
  );

  await finish();
}

if (require.main === module) run();

module.exports = { base, LIST, MONA, EXTRA, PLANS };
