const { ok, fail, NET, USERS, Mock, both, one, expect, seen, notSeen, finish, dd, pick } = require('./harness.cjs');
const { slot } = require('./fixtures.cjs');

const advisors = { karim: { id: 'a-karim', fullName: 'Karim Fawzy' }, mona: { id: 'u-mona', fullName: 'Mona Saleh' } };

function row(id, status, name, sid, code, type, group, day, start, submittedAt, advisor, extra = {}) {
  return {
    id,
    status,
    academicTerm: { id: 't-w26', label: 'Winter 2026' },
    course: { id: `c-${code}`, courseCode: code, courseName: `${code} course` },
    currentSlot: slot(`s-${id}`, type, group, day, start, '11:30', 'C7.203'),
    preferenceNote: status === 'Withdrawn' ? '' : 'Any Tuesday group works.',
    submittedAt,
    updatedAt: submittedAt,
    response: null,
    student: { id: `st-${id}`, fullName: name, studentId: sid },
    advisor,
    ...extra
  };
}

const LIST = [
  row('q1', 'Pending', 'Nada Khaled', '54-10404', 'CSEN 501', 'Tutorial', 4, 'Monday', '10:00', '2026-11-17T08:05:00Z', advisors.karim),
  row('q2', 'Pending', 'Laila Fathy', '55-10900', 'MATH 501', 'Lecture', 2, 'Saturday', '08:15', '2026-11-16T12:00:00Z', advisors.mona),
  row('q3', 'Rejected', 'Youssef Said', '53-11202', 'CSEN 703', 'Lab', 2, 'Thursday', '15:45', '2026-11-15T07:30:00Z', null, {
    response: {
      decision: 'Rejected',
      note: 'Every Tuesday tutorial is full.',
      respondedBy: { fullName: 'Salma Nabil', role: 'Coordinator' },
      respondedAt: '2026-11-18T09:05:00Z',
      replacementSlot: null
    }
  }),
  row('q4', 'Approved', 'Ahmed Samir', '52-10303', 'DMET 502', 'Lab', 6, 'Wednesday', '13:45', '2026-11-12T13:30:00Z', advisors.karim, {
    response: {
      decision: 'Approved',
      note: 'Moved you to Tuesday, as you asked.',
      respondedBy: { fullName: 'Karim Fawzy', role: 'Advisor' },
      respondedAt: '2026-11-18T08:42:00Z',
      replacementSlot: slot('s-new', 'Lab', 4, 'Tuesday', '10:00', '11:30', 'C7.205')
    }
  }),
  row('q5', 'Withdrawn', 'Omar Khaled', '52-10101', 'CSEN 501', 'Lab', 2, 'Sunday', '11:45', '2026-11-09T09:00:00Z', advisors.mona)
];

const session = (slotId, day, start, end, room, remaining, max = 30) => ({
  slotId,
  day,
  startTime: start,
  endTime: end,
  room,
  maxCapacity: max,
  assignedCount: max - remaining,
  remainingCapacity: remaining
});
const group = (type, n, sessions, more = {}) => ({
  type,
  groupNumber: n,
  lectureGroup: type === 'Lecture' ? undefined : 1,
  sessions,
  remainingCapacity: Math.min(...sessions.map((s) => s.remainingCapacity)),
  isFull: Math.min(...sessions.map((s) => s.remainingCapacity)) === 0,
  isAssigned: false,
  clashes: [],
  attachedGroups: [],
  isAvailable: true,
  ...more
});

function alternatives(kind = 'tut') {
  if (kind === 'lec') {
    return {
      type: 'Lecture',
      current: group('Lecture', 1, [session('L1', 'Saturday', '08:15', '09:45', 'H14', 2)], { isAssigned: true }),
      alternatives: [
        group('Lecture', 2, [session('L2', 'Sunday', '11:45', '13:15', 'H5', 12)], {
          attachedGroups: [
            { type: 'Tutorial', groupNumber: 4 },
            { type: 'Lab', groupNumber: 4 }
          ],
          isAvailable: false
        })
      ],
      summary: { alternatives: 1, available: 0 }
    };
  }
  if (kind === 'none') {
    return {
      type: 'Tutorial',
      current: group('Tutorial', 4, [session('T4', 'Monday', '10:00', '11:30', 'C7.203', 2)], { isAssigned: true }),
      alternatives: [],
      summary: { alternatives: 0, available: 0 }
    };
  }
  return {
    type: 'Tutorial',
    current: group('Tutorial', 4, [session('T4', 'Monday', '10:00', '11:30', 'C7.203', 2)], { isAssigned: true }),
    alternatives: [
      group('Tutorial', 6, [session('T6', 'Tuesday', '10:00', '11:30', 'C7.205', 4)]),
      group('Tutorial', 8, [session('T8', 'Tuesday', '13:45', '15:15', 'C7.206', 0)], { isAvailable: false }),
      group('Tutorial', 9, [session('T9', 'Wednesday', '11:45', '13:15', 'C7.210', 6)], {
        isAvailable: false,
        clashes: [{ courseCode: 'CSEN 503', type: 'Lab', groupNumber: 2, day: 'Wednesday', startTime: '11:45', endTime: '13:15' }]
      })
    ],
    summary: { alternatives: 3, available: 1 }
  };
}

function detail(r) {
  return {
    ...r,
    studentAdvising: { major: 'CS', currentSemester: 5, academicStanding: 'Good standing', advisingReason: 'Unattended courses' },
    schedule: { id: 'sch', academicTerm: { id: 't-w26', label: 'Winter 2026' }, status: 'Ready for Student Review', workflowStatus: 'Change Request Pending' },
    courseSlots: [
      { ...slot('s1', 'Lecture', 1, 'Saturday', '08:15', '09:45', 'H14'), isRequested: false },
      { ...r.currentSlot, isRequested: r.status === 'Pending' },
      ...(r.response?.replacementSlot ? [{ ...r.response.replacementSlot, isRequested: false }] : [])
    ]
  };
}

function base(user = USERS.coordinator, extra = (m) => m) {
  const m = new Mock(user)
    .on('GET', '/slotChangeRequests', ok({ requests: LIST, total: LIST.length }))
    .on('GET', /^\/slotChangeRequests\/q\d$/, ({ path }) => ok(detail(LIST.find((r) => path.endsWith(r.id)))))
    .on('GET', /^\/slotChangeRequests\/q\d\/alternatives$/, ok(alternatives()));
  return extra(m);
}

const LIST_URL = '/coordinator/inbox/slot-changes';

async function run() {
  await both(
    'H3 filters: status, advisor, chips, caption',
    () => base(),
    LIST_URL,
    async (page, mock, width) => {
      await seen(page, '5 of 5 requests');
      if (width < 600)
        await page
          .locator('.fb-ph')
          .getByRole('button', { name: /^Filters/ })
          .click();
      await pick(page, 'Status', 'Pending');
      await seen(page, '2 of 5 requests');
      await seen(page, 'Status: Pending');
      await pick(page, 'Advisor', 'Karim Fawzy');
      await seen(page, '1 of 5 requests');
      await seen(page, 'Advisor: Karim Fawzy');
      expect(/status=Pending/.test(page.url()) && /advisor=a-karim/.test(page.url()), 'filters in the URL');
      await page.reload();
      await seen(page, '1 of 5 requests');
      await page.getByRole('button', { name: 'Clear all' }).click();
      await seen(page, '5 of 5 requests');
    }
  );

  await one(
    'H3 advisor filter hidden for an Advisor',
    () => base(USERS.advisor),
    '/advisor/plans/slot-changes',
    async (page) => {
      await seen(page, '5 of 5 requests');
      expect((await dd(page, 'Advisor').count()) === 0, 'no advisor filter for an Advisor');
    }
  );

  await one(
    'H3 more filters: course, dates, reversed range, junk ignored',
    () => base(),
    `${LIST_URL}?status=Nope&advisor=zzz&course=XYZ&from=bad`,
    async (page) => {
      await seen(page, '5 of 5 requests');
      await page.getByRole('button', { name: /More filters/ }).click();
      await pick(page, 'Course', 'CSEN 501');
      await seen(page, '2 of 5 requests');
      await page.getByLabel('Submitted from', { exact: true }).fill('2026-11-10');
      await seen(page, '1 of 5 requests');
      await page.getByLabel('Submitted to', { exact: true }).fill('2026-11-01');
      await seen(page, 'The from date must be on or before the to date.');
      await seen(page, '2 of 5 requests');
      await page.getByLabel('Submitted to', { exact: true }).fill('2026-11-20');
      await seen(page, '1 of 5 requests');
      await pick(page, 'Course', 'DMET 502');
      await page.getByLabel('Submitted from', { exact: true }).fill('2026-11-13');
      await seen(page, 'No slot-change request matches these filters.');
      await page.locator('.emp3').getByRole('button', { name: 'Clear all' }).click();
      await seen(page, '5 of 5 requests');
    }
  );

  for (const r of LIST) {
    await one(
      `H3 row opens the ${r.status} request`,
      () => base(),
      LIST_URL,
      async (page) => {
        await page.getByRole('link', { name: `Open the request from ${r.student.fullName}` }).click();
        await seen(page, 'Slot-change request');
        expect(page.url().endsWith(`/slot-changes/${r.id}`), 'request URL');
        await page.locator('.ph .chip', { hasText: r.status }).waitFor();
      }
    );
  }

  await one(
    'H3 old compare URL redirects',
    () => base(),
    `${LIST_URL}/q1/compare`,
    async (page) => {
      await seen(page, 'Approve and move…');
      expect(page.url().endsWith('/slot-changes/q1'), `redirected, got ${page.url()}`);
    }
  );

  await both(
    'H3 pending: rows, pick, approve 200',
    () => base(USERS.coordinator, (m) => m.on('POST', '/slotChangeRequests/q1/decide', ok({ ...LIST[0], status: 'Approved' }))),
    `${LIST_URL}/q1`,
    async (page, mock) => {
      const approve = page.getByRole('button', { name: 'Approve and move…' });
      expect(await approve.isDisabled(), 'approve disabled before a pick');
      await seen(page, 'pick a new group in the table to approve, or reject.');
      await seen(page, "Student's slot now");
      await seen(page, 'No seats left');
      await seen(page, 'Clashes with 1 session');
      await seen(page, '3 other groups · 1 available');
      expect(await page.getByRole('radio', { name: /Tutorial 8/ }).isDisabled(), 'full row disabled');
      await page.getByRole('radio', { name: /Tutorial 6/ }).click();
      expect(!(await approve.isDisabled()), 'approve enabled after a pick');
      await approve.click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, 'Move Nada to Tutorial 6?');
      await dialog.getByLabel('Response note').fill('Moved you to Tuesday.');
      await seen(dialog, '21 / 1000');
      await dialog.getByRole('button', { name: 'Approve and move' }).click();
      await seen(page, 'Approved. Nada is now in Tutorial 6.');
      const call = mock.last('POST', '/slotChangeRequests/q1/decide');
      expect(
        call.body.decision === 'Approved' && call.body.replacementSlotId === 'T6' && call.body.responseNote === 'Moved you to Tuesday.',
        `body ${JSON.stringify(call.body)}`
      );
    }
  );

  await one(
    'H3 reject without a note, note over 1000',
    () => base(USERS.coordinator, (m) => m.on('POST', '/slotChangeRequests/q1/decide', ok({}))),
    `${LIST_URL}/q1`,
    async (page, mock) => {
      await page.getByRole('button', { name: 'Reject…' }).click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, 'Nada stays in Tutorial 4');
      await dialog.getByLabel('Response note').fill('x'.repeat(1001));
      await seen(dialog, 'The note is over 1,000 characters');
      expect(await dialog.getByRole('button', { name: 'Reject request' }).isDisabled(), 'disabled over 1000');
      await dialog.getByLabel('Response note').fill('');
      await dialog.getByRole('button', { name: 'Reject request' }).click();
      await seen(page, 'Rejected. Nada keeps Tutorial 4.');
      const call = mock.last('POST', '/slotChangeRequests/q1/decide');
      expect(call.body.decision === 'Rejected' && call.body.responseNote === undefined, `body ${JSON.stringify(call.body)}`);
    }
  );

  for (const [label, reply, expectText, inWindow] of [
    ['409 seat gone', () => fail(409, 'CSEN 501 Tutorial 6 has just been filled by someone else'), 'Could not move Nada', false],
    ['409 already decided', () => fail(409, 'Only a Pending request can be decided. This request is already Approved.'), 'Already decided', false],
    [
      '409 not under review',
      () => fail(409, 'The schedule is Processed; a request can only be decided while it is Ready for Student Review'),
      "Nada's schedule is no longer under review",
      false
    ],
    ['404', () => fail(404, 'Slot-change request not found'), 'Not found', false],
    ['network', () => NET, 'Could not save the decision', true]
  ]) {
    await one(
      `H3 decide ${label}`,
      () => base(USERS.coordinator, (m) => m.on('POST', '/slotChangeRequests/q1/decide', reply)),
      `${LIST_URL}/q1`,
      async (page) => {
        await page.getByRole('radio', { name: /Tutorial 6/ }).click();
        await page.getByRole('button', { name: 'Approve and move…' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Approve and move' }).click();
        if (inWindow) {
          await seen(page.getByRole('dialog'), expectText);
          await page.getByRole('dialog').getByRole('button', { name: 'Try again' }).waitFor();
          return;
        }
        await seen(page, expectText);
        expect((await page.getByRole('dialog').count()) === 0, 'window closed');
        if (label === '409 seat gone') expect(await page.getByRole('button', { name: 'Approve and move…' }).isDisabled(), 'pick cleared');
      }
    );
  }

  await one(
    'H3 no alternatives: Approve hidden',
    () => base(USERS.coordinator, (m) => m.on('GET', /alternatives$/, ok(alternatives('none')))),
    `${LIST_URL}/q1`,
    async (page) => {
      await seen(page, 'You can only reject.');
      await seen(page, 'no group is available, so you can only reject.');
      expect((await page.getByRole('button', { name: 'Approve and move…' }).count()) === 0, 'approve hidden');
    }
  );

  await one(
    'H3 lecture with attached tutorial and lab',
    () => base(USERS.coordinator, (m) => m.on('GET', /alternatives$/, ok(alternatives('lec')))),
    `${LIST_URL}/q2`,
    async (page) => {
      await seen(page, "so the lecture can't move alone");
      await seen(page, 'Tutorial 4 and Lab 4');
    }
  );

  for (const r of LIST.filter((x) => x.status !== 'Pending')) {
    await both(
      `H3 decided view ${r.status}`,
      () => base(),
      `${LIST_URL}/${r.id}`,
      async (page) => {
        await seen(page, 'Decision');
        await page.locator('.stamp2', { hasText: r.status.toUpperCase() }).waitFor();
        if (r.status === 'Approved') {
          await seen(page, 'Moved to');
          await seen(page, 'was moved and both groups');
          await page.locator('.pcard.new').waitFor();
        }
        if (r.status === 'Rejected') await seen(page, 'Every Tuesday tutorial is full.');
        if (r.status === 'Withdrawn') await seen(page, 'Withdrawn on');
        await notSeen(page, 'Approve and move…');
      }
    );
  }

  await one(
    'H3 folds and Collapse all',
    () => base(),
    `${LIST_URL}/q1`,
    async (page) => {
      await seen(page, 'Approve and move…');
      await page.getByRole('button', { name: 'Collapse all' }).click();
      await notSeen(page, "Student's slot now");
      await page.getByRole('button', { name: 'Expand all' }).click();
      await seen(page, "Student's slot now");
      expect((await page.locator('main .idc').count()) === 0, 'no student card');
      await page.locator('.ph').getByRole('link', { name: 'Student record →' }).waitFor();
    }
  );

  await one(
    'H3 404 on load',
    () => base(USERS.coordinator, (m) => m.on('GET', '/slotChangeRequests/q1', fail(404, 'Slot-change request not found'))),
    `${LIST_URL}/q1`,
    async (page) => {
      await seen(page, 'Not found');
      await page.getByRole('link', { name: 'Back to the list' }).waitFor();
    }
  );

  await finish();
}

if (require.main === module) run();

module.exports = { base, row, detail, alternatives };
