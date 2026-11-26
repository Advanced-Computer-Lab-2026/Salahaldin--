const { ok, Mock, USERS, one, expect, seen, notSeen, finish, pick } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');

const stu = (id, fullName, studentId) => ({
  id,
  _id: id,
  fullName,
  studentId,
  gucEmail: `${fullName.toLowerCase().replace(' ', '.')}@student.guc.edu.eg`,
  major: 'DMET',
  currentSemester: 7
});
const adv = (id, fullName) => ({ id, _id: id, fullName, gucEmail: `${fullName.toLowerCase().replace(' ', '.')}@guc.edu.eg` });
const crs = (code, name, h = 4, season = ['Winter', 'Spring']) => ({
  id: `c-${code}`,
  _id: `c-${code}`,
  courseCode: code,
  courseName: name,
  creditHours: h,
  offeringSeason: season
});
const KARIM = adv('a1', 'Karim Fawzy');
const MONA = adv('a2', 'Mona Saleh');
const NOUR = adv('a4', 'Nour Hassan');
const TAREK = adv('a3', 'Tarek Adel');
const FARAH = stu('st1', 'Farah Hesham', '51-10606');
const C702 = crs('CSEN 702', 'Operating Systems', 4, ['Winter']);
const term = (id, label, season, year) => ({ id, label, season, year });
const SALMA = { fullName: 'Salma Nabil' };

const REM = [
  {
    id: 'rm3',
    student: stu('st6', 'Omar Khaled', '52-10101'),
    advisor: KARIM,
    course: crs('CSEN 402', 'Computer Organization'),
    reason: 'Clash with a mandatory lab',
    status: 'Rejected',
    submittedAt: '2026-11-04T06:00:00Z',
    responseNote: 'The lab moves next term.',
    respondedAt: '2026-11-05T09:00:00Z',
    respondedBy: SALMA
  },
  {
    id: 'rm1',
    student: FARAH,
    advisor: MONA,
    course: crs('CSEN 601', 'Computer Architecture'),
    reason: 'Deferral: taking it now means a restricted CS, Math or Physics pair.',
    status: 'Pending',
    submittedAt: '2026-11-17T07:40:00Z',
    studentAdvising: { advisingReason: 'Unattended Courses' },
    affectedSchedules: []
  },
  {
    id: 'rm2',
    student: stu('st5', 'Mariam Adel', '53-10202'),
    advisor: NOUR,
    course: crs('DMET 502', 'Computer Graphics II'),
    reason: 'Not offered with a free slot',
    status: 'Pending',
    submittedAt: '2026-11-15T10:10:00Z'
  }
];
const CHECKS = [
  { rule: 'Not on probation', passed: true },
  { rule: '24 of 34 hours with this request (limit 34)', passed: true },
  { rule: 'No other request waiting for the coordinator', passed: true }
];
const EH = [
  {
    _id: 'x1',
    student: FARAH,
    requestedBy: KARIM,
    courses: [
      { course: crs('DMET 901', 'Computer Vision'), hours: 4, costType: 'New' },
      { course: crs('HUMA 701', 'Research Methods', 2), hours: 2, costType: 'Repeated' }
    ],
    itemizedCost: [
      { course: 'c-DMET 901', ratePerHour: 2150, subtotal: 8600 },
      { course: 'c-HUMA 701', ratePerHour: 1450, subtotal: 2900 }
    ],
    totalCost: 11500,
    coordinatorDecision: 'Pending',
    createdAt: '2026-11-18T19:05:00Z',
    eligibilityChecks: CHECKS
  },
  {
    _id: 'x3',
    student: stu('st8', 'Hassan Wael', '50-10707'),
    requestedBy: TAREK,
    courses: [{ course: crs('CSEN 1042', 'Thesis'), hours: 4 }],
    totalCost: 8600,
    coordinatorDecision: 'Approved',
    settlementStatus: 'Deferred to Next Installment',
    settlementOption: 'Next Installment',
    createdAt: '2026-11-06T08:00:00Z'
  }
];
const PLACEMENT = {
  terms: [
    { id: 't1', season: 'Winter', year: 2026, offered: true },
    { id: 't2', season: 'Spring', year: 2027, offered: false },
    { id: 't3', season: 'Summer', year: 2027, offered: false }
  ],
  missingSeasons: [],
  offeredInNextTerms: true
};
const WHY = 'CSEN 702 is only offered in Winter, and Winter 2026 already has its prerequisite CSEN 601.';
const EX = [
  { id: 'e1', student: FARAH, advisor: KARIM, course: C702, justification: WHY, status: 'Pending', submittedAt: '2026-11-21T08:15:00Z', placement: PLACEMENT },
  {
    id: 'e2c30e1',
    student: FARAH,
    advisor: KARIM,
    course: C702,
    justification: WHY,
    status: 'Approved',
    submittedAt: '2026-11-21T08:15:00Z',
    placement: PLACEMENT,
    responseNote: 'Both Winter sections clash with CSEN 601. Approved.',
    respondedAt: '2026-11-21T13:30:00Z',
    respondedBy: SALMA
  }
];
const BY_TERM = [
  {
    academicTerm: term('t1', 'Winter 2026', 'Winter', 2026),
    courses: [crs('DMET 503', 'Image Processing'), crs('CSEN 601', 'Computer Architecture'), crs('DMET 701', 'Media Engineering', 6, ['Winter'])],
    totalHours: 14
  },
  { academicTerm: term('t2', 'Spring 2027', 'Spring', 2027), courses: [crs('BACH 801', 'Bachelor project', 8)], totalHours: 8 },
  { academicTerm: term('t3', 'Summer 2027', 'Summer', 2027), courses: [crs('DMET 702', 'Media Lab', 6, ['Spring', 'Summer'])], totalHours: 6 }
];
const plan = (extra) => ({
  id: 'g1',
  student: FARAH,
  advisor: KARIM,
  status: 'Submitted',
  submittedAt: '2026-11-21T10:40:00Z',
  courseCount: 5,
  totalHours: 28,
  terms: ['Winter 2026', 'Spring 2027', 'Summer 2027'],
  exitExamCourse: C702,
  byTerm: BY_TERM,
  acceptanceProblems: [],
  ...extra
});
const PL = [
  plan({
    id: 'g4',
    student: stu('st4', 'Laila Fathy', '55-10900'),
    advisor: MONA,
    status: 'Accepted',
    submittedAt: '2026-11-03T07:45:00Z',
    exitExamCourse: null
  }),
  plan({}),
  plan({
    id: 'g3',
    student: stu('st3', 'Hana Adel', '52-10230'),
    advisor: TAREK,
    terms: ['Winter 2026', 'Spring 2027'],
    exitExamCourse: null,
    submittedAt: '2026-11-19T13:10:00Z'
  })
];
const SUMMARY = {
  student: {
    id: 'st1',
    fullName: 'Farah Hesham',
    studentId: '51-10606',
    major: 'DMET',
    currentSemester: 7,
    academicStanding: 'Good standing',
    gpa: 1.92,
    completedHours: 142
  },
  advisingReason: 'Unattended Courses',
  allowance: { allowedHours: 28 }
};
const HISTORY = {
  student: { fullName: 'Farah Hesham' },
  completed: [
    { course: C702, academicYear: 2024, season: 'Winter', grade: 'F', passed: false },
    { course: C702, academicYear: 2025, season: 'Winter', grade: 'FA', passed: false }
  ],
  current: [],
  remaining: []
};
const list = (rows, key) => () => ok({ [key]: rows, total: rows.length });

const inbox = () =>
  new Mock(USERS.coordinator)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/advisors', ok([KARIM, MONA, NOUR, TAREK]))
    .on('GET', /^\/mandatoryCourseRemovalRequests/, list(REM, 'requests'))
    .on('GET', /^\/extraHoursRequests/, () => ok({ requests: EH }))
    .on('GET', /^\/exitExamRequests/, list(EX, 'requests'))
    .on('GET', /^\/graduationPlans/, list(PL, 'plans'))
    .on('GET', /^\/slotChangeRequests/, () => ok({ requests: [] }))
    .on('GET', /^\/users\/st1\/advising-summary/, ok(SUMMARY))
    .on('GET', /^\/transcripts\/st1$/, ok(HISTORY))
    .on('GET', /^\/mandatoryCourseRemovalRequests\/rm1$/, ok(REM[1]))
    .on('GET', /^\/extraHoursRequests\/x1$/, ok(EH[0]))
    .on('GET', /^\/extraHoursRequests\/x1\/status$/, ok({ coordinatorDecision: 'Pending', events: [], settlements: [] }))
    .on('GET', /^\/exitExamRequests\/e1$/, ok(EX[0]))
    .on('GET', /^\/exitExamRequests\/e2c30e1$/, ok(EX[1]))
    .on('GET', /^\/graduationPlans\/g1$/, ok(PL[1]))
    .on(
      'GET',
      /^\/graduationPlans\/g4$/,
      ok({ ...PL[0], student: FARAH, advisor: KARIM, respondedAt: '2026-11-22T07:15:00Z', respondedBy: SALMA, responseNote: 'Every course fits.' })
    )
    .on('POST', /^\/mandatoryCourseRemovalRequests\/rm1\/decide$/, ({ body }) =>
      ok({
        ...REM[1],
        status: body.decision,
        responseNote: body.responseNote,
        respondedAt: '2026-11-22T08:00:00Z',
        respondedBy: SALMA,
        removedFromSchedules: 0
      })
    )
    .on('POST', /^\/extraHoursRequests\/x1\/decide$/, ok({}))
    .on('POST', /^\/exitExamRequests\/e1\/decide$/, ({ body }) =>
      ok({ ...EX[0], status: body.decision, responseNote: body.responseNote, respondedAt: '2026-11-22T08:00:00Z', respondedBy: SALMA })
    )
    .on('POST', /^\/graduationPlans\/g1\/decide$/, ({ body }) =>
      ok({
        ...PL[1],
        status: body.decision === 'Accepted' ? 'Accepted' : 'Draft',
        returnedByCoordinator: body.decision !== 'Accepted',
        responseNote: body.responseNote,
        respondedAt: '2026-11-22T08:00:00Z',
        respondedBy: SALMA
      })
    );

const main = (page) => page.locator('main');
const heads = async (page) => (await main(page).locator('.tbl .th > *').allTextContents()).map((t) => t.trim()).filter(Boolean);
const rowNames = async (page) => (await main(page).locator('.tbl .tr .u-fw-400').allTextContents()).map((t) => t.trim());
const foldTitles = async (page) => (await main(page).locator('.fhr .ftx > :first-child').allTextContents()).map((t) => t.trim());

async function run() {
  await one('12 removals list: board subtitle, tabs, caption, columns, pending first, no Updated footer', inbox, '/coordinator/inbox', async (page) => {
    await seen(page, 'Requests from advisors and students that need you');
    await main(page).locator('.tab', { hasText: 'Course removals' }).waitFor();
    await seen(page, '3 of 3 requests');
    expect(
      JSON.stringify(await heads(page)) === JSON.stringify(['Student', 'Course', 'Requested by · reason', 'Submitted', 'Status · next step']),
      `heads ${await heads(page)}`
    );
    const names = await rowNames(page);
    expect(names[names.length - 2] === 'Omar Khaled' || names.includes('Omar Khaled'), 'rows');
    const firstRow = await main(page).locator('.tbl .tr').first().textContent();
    expect(/Farah Hesham/.test(firstRow) && /Your turn:/.test(firstRow), `pending first: ${firstRow}`);
    await seen(page, 'Done. The course stays mandatory.');
    expect((await main(page).locator('.review-nx b.yt').count()) === 2, 'two Your turn marks');
    expect((await main(page).locator('.win-f').count()) === 0, 'no Updated/Refresh footer');
    await notSeen(page, 'Newest first');
  });

  await one('12 removals list: Submitted Last 7 days asks the server from 7 days ago', inbox, '/coordinator/inbox', async (page, mock) => {
    await seen(page, '3 of 3 requests');
    await pick(page, 'Submitted', 'Last 7 days');
    await page.waitForTimeout(400);
    const call = mock.last('GET', /^\/mandatoryCourseRemovalRequests$/);
    expect(/submittedFrom=\d{4}-\d{2}-\d{2}/.test(call.search), `query ${call.search}`);
    expect(/submitted=7/.test(page.url()), 'kept in the URL');
  });

  await one('12 extra-hours list: courses · hours with cost, decision · settlement', inbox, '/coordinator/inbox/extra-hours', async (page) => {
    await seen(page, '2 of 2 requests');
    expect(
      JSON.stringify(await heads(page)) === JSON.stringify(['Student', 'Courses · hours', 'Requested by', 'Submitted', 'Decision · settlement']),
      `heads ${await heads(page)}`
    );
    await seen(page, '6 hours · 11,500 EGP');
    await seen(page, 'approve or reject these hours and their cost.');
    await seen(page, 'Approved · added to the next installment.');
    await main(page).locator('button.dd', { hasText: 'Coordinator decision: Any' }).waitFor();
  });

  await one('N4 exit-exam list: caption with order, no reason column', inbox, '/coordinator/inbox/exit-exams', async (page) => {
    await seen(page, '2 of 2 requests');
    await seen(page, 'Pending first, then newest');
    expect(
      JSON.stringify(await heads(page)) === JSON.stringify(['Student', 'Course', 'Requested by', 'Submitted', 'Status · next step']),
      `heads ${await heads(page)}`
    );
    await seen(page, 'The plan can use an exit exam.');
    await notSeen(page, 'Why it cannot be placed');
  });

  await one('N3 plans list: plan as terms + exit exam, hours and last term, advisor email', inbox, '/coordinator/inbox/plans', async (page) => {
    await seen(page, '3 of 3 submitted plans');
    await seen(page, 'Waiting first, then newest · drafts stay private to their advisor');
    await seen(page, '3 terms + exit exam');
    await seen(page, '32 hours · ends Summer 2027');
    await seen(page, 'karim.fawzy@guc.edu.eg');
    await seen(page, 'The student can see it.');
    const firstRow = await main(page).locator('.tbl .tr').first().textContent();
    expect(/Farah Hesham/.test(firstRow), `waiting first: ${firstRow}`);
  });

  await one(
    '12 removal request: form copy and Your decision pane; Confirm opens a window, then the receipt',
    inbox,
    '/coordinator/inbox/removals/rm1',
    async (page, mock) => {
      await seen(page, 'Form CR · copy for the coordinator');
      await seen(page, 'your stamp goes here');
      await page.locator('.ph .nextbox', { hasText: 'approve or reject, with a note.' }).waitFor();
      const confirm = main(page).getByRole('button', { name: 'Confirm…' });
      expect(await confirm.isDisabled(), 'Confirm disabled before a choice');
      await seen(page, 'Choose Approve or Reject');
      expect((await main(page).locator('.btn.ok, .btn.dan').count()) === 0, 'no green or red buttons on the page');
      await main(page)
        .getByRole('radio', { name: /Approve/ })
        .click();
      await seen(page, 'Write a response note first');
      await main(page).locator('textarea').fill('Fine, Spring has no clash.');
      await main(page).getByRole('button', { name: 'Confirm approval…' }).click();
      await page.getByRole('dialog').getByText("It is recorded with your name and response note and can't be edited.").waitFor();
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
      await seen(page, 'Course removal decision');
      const call = mock.last('POST', /decide$/);
      expect(call.body.decision === 'Approved' && call.body.responseNote === 'Fine, Spring has no clash.', JSON.stringify(call.body));
      await seen(page, 'Approved. CSEN 601 is no longer mandatory');
    }
  );

  await one(
    '12 extra-hours request: one split window with folds, Collapse all, decision pane',
    inbox,
    '/coordinator/inbox/extra-hours/x1',
    async (page, mock) => {
      await seen(page, 'Farah Hesham · 51-10606 · from Karim Fawzy');
      const titles = await foldTitles(page);
      expect(
        JSON.stringify(titles) === JSON.stringify(['Courses and cost', 'Eligibility checks · saved when sent', 'Settlement', 'Status history']),
        `folds ${titles}`
      );
      await seen(page, 'All 3 checks passed');
      await seen(page, '11,500 EGP');
      await main(page).getByRole('button', { name: 'Collapse all' }).waitFor();
      expect((await main(page).locator('.win-t').count()) === 0, 'no striped title bars');
      await main(page)
        .getByRole('radio', { name: /Reject/ })
        .click();
      await main(page).locator('.dq-pane textarea').fill('Too many hours this term.');
      await main(page).getByRole('button', { name: 'Confirm rejection…' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
      await page.waitForTimeout(300);
      expect(mock.last('POST', /decide$/).body.decision === 'Rejected', 'rejected');
    }
  );

  await one(
    'N4 exit-exam pending: head buttons, request and student folds, confirm window with What happens',
    inbox,
    '/coordinator/inbox/exit-exams/e1',
    async (page, mock) => {
      await seen(page, 'Farah Hesham · 51-10606 · from Karim Fawzy');
      await seen(page, "Farah's only remaining failed course");
      await seen(page, 'Winter 2024: F · Winter 2025: FA · offered in Winter only');
      await seen(page, "Why it can't be placed · Karim Fawzy");
      await seen(page, 'Spring 2027 · not offered');
      await seen(page, 'DMET 7 · 142 hours · unattended courses');
      expect((await main(page).locator('.dq-split').count()) === 0, 'no split before a decision');
      expect((await main(page).locator('.idc').count()) === 0, 'student fold starts closed');
      await page.locator('.ph').getByRole('button', { name: 'Approve…' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByText('Approve the exit exam for CSEN 702?').waitFor();
      await dialog.getByText('Karim Fawzy can use an exit exam for CSEN 702 in Farah').waitFor();
      expect(await dialog.getByRole('button', { name: 'Approve' }).isDisabled(), 'needs a note');
      await dialog.locator('textarea').fill('No Winter section fits.');
      await dialog.getByRole('button', { name: 'Approve' }).click();
      await seen(page, 'Exit-exam decision');
      await seen(page, 'An exit exam can stand in for CSEN 702');
      expect(mock.last('POST', /decide$/).body.decision === 'Approved', 'approved');
    }
  );

  await one(
    'N4 exit-exam decided: receipt with number, note, alert line; ID card only inside the Student fold',
    inbox,
    '/coordinator/inbox/exit-exams/e2c30e1',
    async (page) => {
      await page.locator('.ph .nextbox', { hasText: "Approved. Farah's plan can use an exit exam for CSEN 702." }).waitFor();
      await seen(page, 'No. 2C30E1');
      await seen(page, 'Karim Fawzy and Farah got an alert with this decision.');
      expect((await main(page).locator('.idc').count()) === 0, 'no ID card until the fold opens');
      await main(page)
        .getByRole('button', { name: /^Student/ })
        .click();
      await seen(page, 'Good standing');
    }
  );

  await one('N3 plan submitted: tree, Checks and Student folds, Accept window', inbox, '/coordinator/inbox/plans/g1', async (page, mock) => {
    await seen(page, '3 terms and 1 exit exam · 32 hours · ends Summer 2027');
    await seen(page, '14 of 28 h · 3 courses');
    await seen(page, 'All 4 pass');
    expect((await main(page).locator('.steps, .facts').count()) === 0, 'no step tracker or totals row');
    await main(page)
      .getByRole('button', { name: /^Checks/ })
      .click();
    await seen(page, 'Every remaining course is placed (CSEN 702 by its approved exit exam)');
    await seen(page, "Every term is within Farah's 28-hour limit");
    await page.locator('.ph').getByRole('button', { name: 'Accept…' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('The plan stays read-only for good').waitFor();
    await dialog.locator('textarea').fill('Fits in one year.');
    await dialog.getByRole('button', { name: 'Accept plan' }).click();
    await seen(page, 'Graduation plan decision');
    expect(mock.last('POST', /decide$/).body.decision === 'Accepted', 'accepted');
  });

  await one(
    'N3 plan with a failing check: Accept is off with a reason, the check says what fails',
    () => inbox().on('GET', /^\/graduationPlans\/g1$/, ok(plan({ acceptanceProblems: ['DMET 701 is only offered in Winter, not Spring.'] }))),
    '/coordinator/inbox/plans/g1',
    async (page) => {
      await seen(page, '1 check fails');
      expect(await page.locator('.ph').getByRole('button', { name: 'Accept…' }).isDisabled(), 'Accept off');
      await main(page)
        .getByRole('button', { name: /^Checks/ })
        .click();
      await seen(page, 'DMET 701 is only offered in Winter, not Spring.');
    }
  );

  await one('N3 plan decided: receipt, note, no Checks fold', inbox, '/coordinator/inbox/plans/g4', async (page) => {
    await page.locator('.ph .nextbox', { hasText: 'Accepted. Farah can see the plan.' }).waitFor();
    await seen(page, 'Accepted · Farah can see it');
    const titles = await foldTitles(page);
    expect(JSON.stringify(titles) === JSON.stringify(['The plan', 'Student']), `folds ${titles}`);
  });
}

run().then(finish);
