const { ok, Mock, USERS, one, expect, seen, finish } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');
const RW = [
  [
    'Farah Hesham',
    '51-10606',
    'Advising',
    'Karim Fawzy',
    'Pending Approval',
    'Coordinator must approve extra hours',
    ['Extra Hours', 'Exit Exam', 'Graduation Plan'],
    '2026-11-21'
  ],
  ['Rana Samy', '54-11110', 'Advising', 'Karim Fawzy', 'Pending Approval', 'Coordinator must approve extra hours', ['Extra Hours'], '2026-11-20'],
  [
    'Hana Adel',
    '52-10230',
    'Advising',
    'Tarek Adel',
    'Change Request Pending',
    'Advisor must answer a slot change request',
    ['Slot Change', 'Graduation Plan'],
    '2026-11-19'
  ],
  ['Mariam Ali', '55-10202', 'Advising', 'Karim Fawzy', 'Deferred to Next Installment', 'Student must pay the next installment', [], '2026-11-19'],
  [
    'Hassan Wael',
    '52-10510',
    'Advising',
    'Mona Saleh',
    'Awaiting Payment Choice',
    'Student must choose a payment option',
    ['Extra Hours Payment'],
    '2026-11-18'
  ],
  ['Nada Khaled', '54-10404', 'Advising', 'Karim Fawzy', 'Change Request Pending', 'Advisor must answer a slot change request', ['Slot Change'], '2026-11-17'],
  [
    'Laila Fathy',
    '55-10900',
    'Advising',
    'Mona Saleh',
    'Change Request Pending',
    'Advisor must answer a slot change request',
    ['Slot Change', 'Mandatory Course Removal'],
    '2026-11-16'
  ],
  ['Tamer Hossam', '53-10777', 'Advising', 'Tarek Adel', 'Draft', 'Advisor must finish the draft', ['Mandatory Course Removal'], '2026-11-15'],
  ['Omar Tarek', '50-12011', 'Advising', 'Mona Saleh', 'Processed', 'None', [], '2026-11-14'],
  ['Youssef Said', '53-11202', 'Advising', null, 'Not Started', 'Advisor must start the schedule', [], '2026-11-12'],
  ['Ahmed Samir', '52-10303', 'Normal', null, 'Swap Request Open', 'Swap partner must accept the swap request', ['Swap Request'], '2026-11-18'],
  ['Sara Nabil', '55-11001', 'Normal', null, 'Swap Completed', 'None', [], '2026-11-17'],
  ['Ali Hassan', '54-12020', 'Normal', null, 'Schedule Not Assigned', 'Waiting for a schedule to be assigned', [], '2026-11-10'],
  ['Mona Adel', '53-12100', 'Normal', null, 'Schedule Assigned', 'None', [], '2026-11-09']
];
const WAIT = {
  'Swap Request': 'Swap partner',
  'Slot Change': 'Advisor',
  'Extra Hours': 'Coordinator',
  'Extra Hours Payment': 'Student',
  'Mandatory Course Removal': 'Coordinator',
  'Exit Exam': 'Coordinator',
  'Graduation Plan': 'Coordinator'
};
const REQUEST_TYPES = Object.entries(WAIT).map(([type, waitingOn]) => ({ type, waitingOn, studentType: type === 'Swap Request' ? 'Normal' : 'Advising' }));
const ADV = { 'Karim Fawzy': 'a1', 'Mona Saleh': 'a2', 'Tarek Adel': 'a3' };
const students = RW.map(([fullName, studentId, studentType, adv, workflowStatus, blockingStep, reqs, day], i) => ({
  id: 's' + i,
  fullName,
  studentId,
  gucEmail: fullName.toLowerCase().replace(' ', '.') + '@student.guc.edu.eg',
  studentType,
  major: 'DMET',
  currentSemester: 7,
  isActive: true,
  assignedAdvisor: adv ? { id: ADV[adv], fullName: adv, gucEmail: adv.toLowerCase().replace(' ', '.') + '@guc.edu.eg' } : null,
  workflowStatus,
  blockingStep,
  isBlocked: blockingStep !== 'None',
  lastUpdate: day + 'T10:00:00Z',
  pendingRequests: reqs.map((type, j) => ({
    id: `r${i}${j}`,
    type,
    waitingOn: WAIT[type],
    since: day + 'T09:00:00Z',
    detail: type === 'Extra Hours' ? 'DMET 901, HUMA 701' : ''
  }))
}));
const NORMAL = ['Schedule Not Assigned', 'Schedule Assigned', 'Swap Request Open', 'Swap Completed'];
const ADVS = [
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Processed'
];
const count = (list, f) => list.filter(f).length;
const dash = () => ({
  academicTerm: { id: TERM._id, label: 'Winter 2026' },
  generatedAt: '2026-11-26T09:40:00Z',
  students,
  requestTypes: REQUEST_TYPES,
  statuses: { Normal: NORMAL, Advising: ADVS },
  groups: {
    byStudentType: ['Normal', 'Advising'].map((t) => {
      const g = students.filter((s) => s.studentType === t);
      return {
        studentType: t,
        students: g.length,
        blocked: count(g, (s) => s.isBlocked),
        pendingRequests: g.reduce((a, s) => a + s.pendingRequests.length, 0),
        byStatus: (t === 'Normal' ? NORMAL : ADVS).map((status) => ({ status, count: count(g, (s) => s.workflowStatus === status) }))
      };
    }),
    byRequestType: REQUEST_TYPES.map((r) => ({
      ...r,
      count: students.reduce((a, s) => a + count(s.pendingRequests, (p) => p.type === r.type), 0),
      oldestSince: '2026-11-15T09:00:00Z'
    })),
    byAdvisor: [...Object.entries(ADV).map(([n, id]) => ({ advisor: { id, fullName: n, gucEmail: '' } })), { advisor: null }].map((g) => {
      const rows = students.filter((s) => s.studentType === 'Advising' && (g.advisor ? s.assignedAdvisor?.id === g.advisor.id : !s.assignedAdvisor));
      return {
        ...g,
        students: rows.length,
        blocked: count(rows, (s) => s.isBlocked),
        waitingOnAdvisor: count(rows, (s) => s.blockingStep.startsWith('Advisor')),
        pendingRequests: rows.reduce((a, s) => a + s.pendingRequests.length, 0)
      };
    }),
    swaps: [
      { status: 'Open', count: 1 },
      { status: 'Completed', count: 1 },
      { status: 'Withdrawn', count: 0 },
      { status: 'Expired', count: 0 }
    ]
  }
});
const coord = () =>
  new Mock(USERS.coordinator)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/pendingWork', () => ok(dash()))
    .on(
      'GET',
      /^\/users\/s4$/,
      ok({ id: 's4', _id: 's4', fullName: 'Hassan Wael', studentId: '52-10510', role: 'AdvisingStudent', studentType: 'Advising', isActive: true })
    );

const main = (page) => page.locator('main');
const groupHeads = async (page) => (await main(page).locator('.pw-group h3').allTextContents()).map((t) => t.trim());

async function run() {
  await one(
    'N7 head: term subtitle, Updated beside Refresh, Your turn box counts every request a coordinator decides, slot changes included, no KPI row',
    coord,
    '/coordinator/pending',
    async (page) => {
      await page.locator('.ph .pw-upd', { hasText: /^Updated / }).waitFor();
      expect((await page.getByText('every student, worked out from what was done').count()) === 0, 'no fixed subtitle sentence');
      await page.locator('.ph .nextbox', { hasText: '10 requests wait for a coordinator.' }).waitFor();
      expect((await page.locator('.facts').count()) === 0, 'no KPI facts row');
    }
  );

  await one(
    'N7 Waiting on you strip: one card per request type with a count, zero types hidden, cards open the inbox',
    coord,
    '/coordinator/pending',
    async (page) => {
      const strip = page.getByRole('group', { name: 'Requests waiting on you' });
      await strip.waitFor();
      const cards = (await strip.locator('a small').allTextContents()).map((t) => t.trim());
      expect(cards.join('|') === 'Course removals|Extra hours|Slot changes|Exit exams|Graduation plans', `cards: ${cards.join('|')}`);
      await strip.locator('a', { hasText: 'Exit exams' }).click();
      await page.waitForURL('**/coordinator/inbox/exit-exams');
    }
  );

  await one(
    'N7 nothing waiting: a plain sentence instead of the strip',
    () => {
      const m = coord();
      const empty = dash();
      empty.groups.byRequestType = empty.groups.byRequestType.map((g) => ({ ...g, count: 0 }));
      return m.on('GET', '/pendingWork', ok(empty));
    },
    '/coordinator/pending',
    async (page) => {
      await seen(page, 'No request waits for a coordinator right now.');
      await page.locator('.ph .nextbox', { hasText: 'nothing waits for a coordinator.' }).waitFor();
    }
  );

  await one(
    'N7 groups are folds in one window: advising first, 5 rows a page with a pager, Your turn chip and mark',
    coord,
    '/coordinator/pending',
    async (page) => {
      await main(page).locator('.pw-group').first().waitFor();
      expect((await groupHeads(page)).join('|') === 'Advising students|Normal students', 'advising first');
      const advising = main(page).locator('.pw-group').first();
      await advising.locator('.chip.amber', { hasText: '2 your turn' }).waitFor();
      expect((await advising.locator('.tr').count()) === 5, 'five rows on page 1');
      await advising.locator('.pager-r', { hasText: '1–5 of 10 students' }).waitFor();
      let marks = await advising.locator('.pw-blk b', { hasText: 'Your turn:' }).count();
      await advising.getByRole('button', { name: 'Next page' }).click();
      await advising.locator('.pager-r', { hasText: '6–10 of 10 students' }).waitFor();
      expect((await advising.locator('.tr').count()) === 5, 'five rows on page 2');
      marks += await advising.locator('.pw-blk b', { hasText: 'Your turn:' }).count();
      expect(marks === 2, `coordinator steps marked: ${marks}`);
      expect((await advising.getByRole('button', { name: /Show all/ }).count()) === 0, 'no Show all');
      const overlap = await page.evaluate(() =>
        [...document.querySelectorAll('.pw-table .tr')].some((tr) => {
          const chip = tr.children[2]?.querySelector('.chip');
          const next = tr.children[3];
          return chip && next && chip.getBoundingClientRect().right > next.getBoundingClientRect().left;
        })
      );
      expect(!overlap, 'no status chip runs into the blocking step');
      const blue = await main(page).locator('.tr', { hasText: 'Youssef Said' }).locator('.chip').first().getAttribute('class');
      expect(/blue/.test(blue), `Not Started is blue: ${blue}`);
      await seen(page, 'group swaps this term: 1 open, 1 completed');
      const all = page.getByRole('button', { name: 'Collapse all' });
      await all.click();
      await page.getByRole('button', { name: 'Expand all' }).waitFor();
      expect((await main(page).locator('.pw-table').count()) === 0, 'every group collapsed');
      await page.getByRole('button', { name: 'Expand all' }).click();
      await main(page).locator('.pw-table').first().waitFor();
    }
  );

  await one('N7 group by request type and by advisor', coord, '/coordinator/pending', async (page) => {
    const by = page.getByRole('group', { name: 'Group by' });
    await by.getByRole('button', { name: 'Request type' }).click();
    const req = await groupHeads(page);
    expect(req.includes('Extra hours') && req.includes('No request waiting') && req.includes('Swap request'), `request groups: ${req.join('|')}`);
    await main(page).locator('.pw-group', { hasText: 'Extra hours' }).first().locator('.chip.amber', { hasText: 'waiting on you' }).waitFor();
    await by.getByRole('button', { name: 'Advisor' }).click();
    const adv = await groupHeads(page);
    expect(adv.includes('No advisor') && adv.includes('Normal students (no advisor)') && adv.includes('Karim Fawzy'), `advisor groups: ${adv.join('|')}`);
  });

  await one(
    'N7 filters: blocking step, date range error, no match with Clear all, rows open the student',
    coord,
    '/coordinator/pending?blocking=Student%20must%20choose%20a%20payment%20option',
    async (page) => {
      await main(page).locator('.pw-group').first().waitFor();
      expect((await main(page).locator('.tr').count()) === 1, 'one student blocked on a payment choice');
      await seen(page, '1 of 14 students');
      await main(page).locator('.tr', { hasText: 'Hassan Wael' }).click();
      await page.waitForURL('**/coordinator/people/s4');
      await page.goto(page.url().replace(/\/coordinator.*$/, '/coordinator/pending?from=2026-11-20&to=2026-11-10'));
      await seen(page, 'The from date must be on or before the to date.');
      await page.goto(page.url().replace(/\/coordinator.*$/, '/coordinator/pending?search=zzz'));
      await seen(page, 'No student matches.');
      await main(page).getByRole('button', { name: 'Clear all' }).last().click();
      await seen(page, '14 students');
    }
  );

  await finish();
}

if (require.main === module) run();

module.exports = { coord, dash };
