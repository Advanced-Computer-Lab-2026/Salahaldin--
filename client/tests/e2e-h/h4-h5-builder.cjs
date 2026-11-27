const { ok, fail, NET, USERS, Mock, both, one, expect, seen, notSeen, finish } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');

const S = (id, day, start, end, room, remaining = 10) => ({ slotId: id, day, startTime: start, endTime: end, room, maxCapacity: 30, assignedCount: 30 - remaining, remainingCapacity: remaining });

const OFFER = {
  'c-csen601': [
    { type: 'Lecture', groupNumber: 1, sessions: [S('L1', 'Saturday', '08:15', '09:45', 'H14')] },
    { type: 'Lecture', groupNumber: 2, sessions: [S('L2', 'Sunday', '10:00', '11:30', 'H5')] },
    { type: 'Tutorial', groupNumber: 3, lectureGroup: 2, sessions: [S('T3', 'Tuesday', '11:45', '13:15', 'C7.203')] },
    { type: 'Tutorial', groupNumber: 5, lectureGroup: 2, sessions: [S('T5', 'Tuesday', '08:15', '09:45', 'C7.205', 2)] },
    { type: 'Tutorial', groupNumber: 7, lectureGroup: 1, sessions: [S('T7', 'Monday', '08:15', '09:45', 'C7.210')] },
    { type: 'Lab', groupNumber: 1, lectureGroup: 2, sessions: [S('B1', 'Monday', '10:00', '11:30', 'C3.110')] },
    { type: 'Lab', groupNumber: 3, lectureGroup: 2, sessions: [S('B3', 'Monday', '13:45', '15:15', 'C3.112')] },
    { type: 'Lab', groupNumber: 5, lectureGroup: 2, sessions: [S('B5', 'Wednesday', '13:45', '15:15', 'C3.114', 0)] }
  ],
  'c-huma701': [
    { type: 'Lecture', groupNumber: 1, sessions: [S('H1', 'Monday', '08:15', '09:45', 'B1')] },
    { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, sessions: [S('HT1', 'Tuesday', '13:45', '15:15', 'B2')] }
  ]
};

const COURSES = {
  'c-csen601': { _id: 'c-csen601', courseCode: 'CSEN 601', courseName: 'Computer Architecture', creditHours: 4 },
  'c-huma701': { _id: 'c-huma701', courseCode: 'HUMA 701', courseName: 'Research Methods', creditHours: 4 }
};

const STUDENT = { id: 'st1', _id: 'st1', role: 'AdvisingStudent', fullName: 'Farah Hesham', studentId: '51-10606', assignedAdvisor: { id: 'u-mona', fullName: 'Mona Saleh' } };

function builder({ user = USERS.advisor, status = 'Draft', held = { 'c-csen601': [], 'c-huma701': ['H1'] }, extra = (m) => m, student = STUDENT } = {}) {
  const state = { status, held: JSON.parse(JSON.stringify(held)), version: status === 'Processed' ? 2 : 1 };
  const find = (cid, slotId) => OFFER[cid].find((g) => g.sessions.some((s) => s.slotId === slotId));
  const groupsOf = (cid) =>
    OFFER[cid].map((g) => {
      const isAssigned = g.sessions.some((s) => state.held[cid].includes(s.slotId));
      const remainingCapacity = Math.min(...g.sessions.map((s) => s.remainingCapacity));
      return { ...g, isAssigned, remainingCapacity, isFull: remainingCapacity === 0, clashes: g.groupNumber === 7 && g.type === 'Tutorial' ? [{ courseCode: 'DMET 503', type: 'Lecture', groupNumber: 1, day: 'Monday', startTime: '08:15', endTime: '09:45' }] : [] };
    });
  const view = () => ({
    student: { _id: 'st1', fullName: student.fullName, studentId: student.studentId },
    academicTerm: { _id: TERM._id, year: 2026, season: 'Winter' },
    status: state.status,
    isFinal: state.status === 'Processed',
    version: state.version,
    bachelorProject: { included: false },
    courses: Object.keys(state.held).map((cid) => ({
      course: COURSES[cid],
      isMandatory: true,
      slots: state.held[cid].map((slotId) => {
        const g = find(cid, slotId);
        const s = g.sessions.find((x) => x.slotId === slotId);
        return { slotId, type: g.type, groupNumber: g.groupNumber, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room };
      })
    })),
    totalCreditHours: 8,
    weekly: {}
  });
  const m = new Mock(user)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/users/st1', ok(student))
    .on('GET', '/advisingSchedules/st1', () => ok(view()))
    .on('GET', /^\/advisingSchedules\/st1\/courses\/[^/]+\/slots$/, ({ path }) => {
      const cid = path.split('/')[4];
      return ok({ course: COURSES[cid], groups: groupsOf(cid), assignedSlotIds: state.held[cid] });
    })
    .on('PATCH', '/advisingSchedules/st1/slots', ({ body }) => {
      const cid = body.courseId;
      const g = OFFER[cid].find((x) => x.type === body.type && x.groupNumber === body.groupNumber);
      if (body.action === 'remove') state.held[cid] = state.held[cid].filter((id) => id !== body.slotId);
      if (body.action === 'assign') state.held[cid].push(...g.sessions.map((s) => s.slotId));
      if (body.action === 'change') {
        state.held[cid] = state.held[cid].filter((id) => find(cid, id).type !== body.type);
        state.held[cid].push(...g.sessions.map((s) => s.slotId));
      }
      return ok({ schedule: view() });
    })
    .on('GET', /^\/advisingSchedules\/st1\/validation-issues/, () => {
      const issues = Object.keys(state.held).flatMap((cid) => {
        const have = new Set(state.held[cid].map((id) => find(cid, id).type));
        return [...new Set(OFFER[cid].map((g) => g.type))].filter((type) => !have.has(type)).map((type) => ({ code: 'REQUIRED_SLOT_MISSING', courseCodes: [COURSES[cid].courseCode], message: `Needs a ${type.toLowerCase()}.` }));
      });
      return ok({ isValid: issues.length === 0, issues });
    })
    .on('GET', /^\/advisingSchedules\/st1\/credit-hours/, ok({ selectedCreditHours: 8, allowedCreditHours: 34, remainingCreditHours: 26, maximumCreditHours: 34 }))
    .on('GET', /^\/advisingSchedules\/st1\/eligible-courses/, ok({ courses: [] }))
    .on('GET', '/slotChangeRequests', ok({ requests: [], total: 0 }))
    .on('GET', '/extraHoursRequests', ok([]))
    .on('GET', /^\/transcripts\/st1\/mandatory-candidates$/, ok({ candidates: [{ course: COURSES['c-csen601'], reasons: ['Failed'] }, { course: COURSES['c-huma701'], reasons: ['Unattended'] }], pending: {} }));
  m.state = state;
  return extra(m);
}

const URL = '/advisor/students/st1/schedule';
const slotsFor = async (page, code) => {
  await page.locator('.sbc-grid', { hasText: code }).getByRole('button', { name: /Change slots…/ }).click();
  return page.getByRole('dialog');
};

async function run() {
  await both('H4 nothing assigned: tutorial and lab locked, no lab on HUMA', () => builder(), URL, async (page) => {
    await seen(page, 'CSEN 601');
    const huma = page.locator('.sbc-grid', { hasText: 'HUMA 701' });
    await huma.waitFor();
    expect((await huma.getByText(/^Lab$/i).count()) === 0, 'HUMA 701 lists no lab line');
    await page.locator('.sbc-grid', { hasText: 'CSEN 601' }).getByText('Not chosen').first().waitFor();
    await page.locator('text=(4 slots missing) >> visible=true').first().waitFor();
    const dialog = await slotsFor(page, 'CSEN 601');
    await seen(dialog, 'Assign the lecture first: tutorials and labs come from its lecture group.');
    expect((await dialog.getByRole('radio', { name: /Tutorial/ }).count()) === 0, 'no tutorial rows');
  });

  await one('H4 assign lecture, then tutorials of that lecture only, change and remove', () => builder(), URL, async (page, mock) => {
    const dialog = await slotsFor(page, 'CSEN 601');
    await dialog.getByRole('radio', { name: /Lecture 2/ }).click();
    await seen(dialog, 'Takes a seat in every session of Lecture 2.');
    await dialog.getByRole('button', { name: 'Assign Lecture 2' }).click();
    await seen(page, 'Lecture 2 assigned. Seat taken.');
    let call = mock.last('PATCH', '/advisingSchedules/st1/slots');
    expect(call.body.action === 'assign' && call.body.type === 'Lecture' && call.body.groupNumber === 2 && call.body.courseId === 'c-csen601', JSON.stringify(call.body));
    await seen(dialog, 'Showing the tutorials of Lecture 2 only.');
    expect((await dialog.getByRole('radio', { name: /Tutorial 7/ }).count()) === 0, 'tutorial of lecture 1 hidden');
    await dialog.getByRole('radio', { name: /Tutorial 5/ }).click();
    await dialog.getByRole('button', { name: 'Assign Tutorial 5' }).click();
    await seen(page, 'Tutorial 5 assigned. Seat taken.');
    await seen(dialog, 'Tutorial 5 belongs to Lecture 2. Remove it first to change the lecture.');
    expect(await dialog.getByRole('radio', { name: /Lecture 1/ }).isDisabled(), 'lecture locked while tutorial assigned');
    await dialog.getByRole('radio', { name: /Tutorial 3/ }).click();
    await seen(dialog, "Gives back Tutorial 5's seat and takes one in Tutorial 3, in one step.");
    await dialog.getByRole('button', { name: 'Move to Tutorial 3' }).click();
    await seen(page, 'Tutorial 3 replaces Tutorial 5. Seat taken.');
    call = mock.last('PATCH', '/advisingSchedules/st1/slots');
    expect(call.body.action === 'change' && call.body.groupNumber === 3, JSON.stringify(call.body));
    await dialog.getByRole('button', { name: 'Remove tutorial…' }).click();
    await seen(dialog, 'Remove Tutorial 3 from CSEN 601? Its seat is given back.');
    await dialog.getByRole('button', { name: 'Remove tutorial', exact: true }).click();
    await seen(page, 'Tutorial 3 removed. Its seat was given back.');
    call = mock.last('PATCH', '/advisingSchedules/st1/slots');
    expect(call.body.action === 'remove' && call.body.slotId === 'T3', JSON.stringify(call.body));
  });

  await one('H4 full and clashing rows disabled', () => builder({ held: { 'c-csen601': ['L2'], 'c-huma701': ['H1'] } }), URL, async (page) => {
    const dialog = await slotsFor(page, 'CSEN 601');
    expect(await dialog.getByRole('radio', { name: /Lab 5/ }).isDisabled(), 'full lab disabled');
    await seen(dialog, 'No seats left');
    await seen(dialog, '2 of 30 left');
  });

  await one('H4 pending slot-change request locks the section', () => builder({
    held: { 'c-csen601': ['L2', 'T5'], 'c-huma701': ['H1'] },
    extra: (m) => m.on('GET', '/slotChangeRequests', ok({ requests: [{ id: 'q9', status: 'Pending', student: { id: 'st1' }, course: { id: 'c-csen601', courseCode: 'CSEN 601' }, currentSlot: { type: 'Tutorial', groupNumber: 5 }, submittedAt: '2026-11-17T10:00:00Z' }] }))
  }), URL, async (page) => {
    const dialog = await slotsFor(page, 'CSEN 601');
    await seen(dialog, 'Farah asked to change this tutorial (17 Nov).');
    await dialog.getByRole('link', { name: "Farah's request →" }).waitFor();
    expect((await dialog.getByRole('button', { name: 'Remove tutorial…' }).count()) === 0, 'no remove');
    expect(await dialog.getByRole('radio', { name: /Tutorial 3/ }).isDisabled(), 'rows disabled');
  });

  for (const [label, reply, title] of [
    ['409 full', fail(409, 'CSEN 601 Lab 3 has just been filled by someone else; reload the slots and pick another group'), 'Lab 3 filled up a moment ago'],
    ['409 changed', fail(409, 'The draft changed while the slot was being assigned; reload it and try again'), 'The draft changed meanwhile'],
    ['400', fail(400, 'groupNumber must be a positive whole number (req 76)'), 'Could not save the lab'],
    ['network', NET, 'Could not save the lab']
  ]) {
    await one(`H4 assign ${label}`, () => builder({ held: { 'c-csen601': ['L2'], 'c-huma701': ['H1'] }, extra: (m) => m.on('PATCH', '/advisingSchedules/st1/slots', reply) }), URL, async (page) => {
      const dialog = await slotsFor(page, 'CSEN 601');
      await dialog.getByRole('radio', { name: /Lab 3/ }).click();
      await dialog.getByRole('button', { name: 'Assign Lab 3' }).click();
      await seen(dialog, title);
      if (label === '400') await notSeen(dialog, '(req 76)');
      if (label === 'network') await seen(dialog, 'Pick it again to retry.');
    });
  }

  await both('H4 locked schedule: band, View slots, read-only window', () => builder({ status: 'Ready for Student Review', held: { 'c-csen601': ['L2', 'T5', 'B3'], 'c-huma701': ['H1', 'HT1'] } }), URL, async (page) => {
    await seen(page, 'With Farah for review');
    await page.locator('.ph .chip', { hasText: 'Ready for review' }).waitFor();
    await notSeen(page, 'Save draft');
    await page.getByRole('link', { name: "Farah's slot-change requests →" }).waitFor();
    const mandatory = page.getByRole('button', { name: /^Mandatory/ }).first();
    if ((await mandatory.getAttribute('aria-expanded')) === 'false') await mandatory.click();
    const dialog = await (async () => {
      await page.locator('.sbc-grid', { hasText: 'CSEN 601' }).getByRole('button', { name: 'View slots…' }).click();
      return page.getByRole('dialog');
    })();
    await seen(dialog, "so slots can't be changed here");
    expect((await dialog.getByRole('button', { name: /Remove|Assign|Move to/ }).count()) === 0, 'no action buttons');
    await dialog.locator('.bsm-sec', { hasText: 'Tutorial' }).locator('.fh').click();
    await dialog.getByRole('radio', { name: /Tutorial 3/ }).waitFor();
    expect(await dialog.getByRole('radio', { name: /Tutorial 3/ }).isDisabled(), 'rows disabled');
  });

  const ready = { status: 'Ready for Student Review', held: { 'c-csen601': ['L2', 'T5', 'B3'], 'c-huma701': ['H1', 'HT1'] } };
  for (const [label, extra, reason, link] of [
    ['slot change', (m) => m.on('GET', '/slotChangeRequests', ok({ requests: [{ id: 'q9', status: 'Pending', student: { id: 'st1' }, course: { id: 'c-csen601', courseCode: 'CSEN 601' }, currentSlot: { type: 'Tutorial', groupNumber: 5 }, submittedAt: '2026-11-17T10:00:00Z' }] })), 'answer the pending slot-change request first.', 'Answer it →'],
    ['extra hours pending', (m) => m.on('GET', '/extraHoursRequests', ok([{ _id: 'e1', student: { _id: 'st1' }, coordinatorDecision: 'Pending', createdAt: '2026-11-15T10:00:00Z', courses: [] }])), "wait for the coordinator's decision on the extra hours.", 'See the request →'],
    ['payment not chosen', (m) => m.on('GET', '/extraHoursRequests', ok([{ _id: 'e2', student: 'st1', coordinatorDecision: 'Approved', settlementStatus: null, createdAt: '2026-11-15T10:00:00Z' }])), 'wait for Farah to choose how to pay for the extra hours.', 'See the request →'],
    ['payment failed', (m) => m.on('GET', '/extraHoursRequests', ok([{ _id: 'e3', student: 'st1', coordinatorDecision: 'Approved', settlementStatus: 'Payment Failed', createdAt: '2026-11-15T10:00:00Z' }])), "wait for Farah's extra-hours payment to go through, or be deferred.", 'See the request →']
  ]) {
    await one(`H5 blocker: ${label}`, () => builder({ ...ready, extra }), URL, async (page) => {
      await seen(page, reason);
      expect(await page.getByRole('button', { name: 'Process schedule…' }).isDisabled(), 'process disabled');
      // one small note above the schedule, no Before processing box
      await page.locator('.sbx-pnote', { hasText: "Can't process yet:" }).waitFor();
      expect((await page.getByText('Before processing').count()) === 0, 'no Before processing box');
      await page.getByRole('link', { name: link }).waitFor();
    });
  }

  for (const [label, reply, title, closeOnly] of [
    ['200', ok({ processedAt: '2026-11-18T10:10:00Z' }), null, false],
    ['409 validation', fail(409, 'The schedule has blocking validation issues and cannot be processed', { validation: { isValid: false, issues: [{ message: 'CSEN 601 lab 1 and DMET 503 lab 3 now overlap on Monday', blocking: true }] } }), 'Blocking issues found', true],
    ['409 changed', fail(409, 'The schedule changed while it was being processed; reload it and try again'), 'The schedule changed meanwhile', true],
    ['409 new request', fail(409, 'A slot-change request is Pending; answer it before processing'), 'A slot-change request just arrived', true],
    ['network', NET, 'Could not process', false]
  ]) {
    await one(`H5 process ${label}`, () => builder({ ...ready, extra: (m) => m.on('POST', '/advisingSchedules/st1/process', () => { if (reply.status === 200) m.state.status = 'Processed'; return reply; }) }), URL, async (page) => {
      expect((await page.locator('.sbx-pnote').count()) === 0, 'nothing blocks: no note');
      await page.getByRole('button', { name: 'Process schedule…' }).click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, 'The schedule becomes final as version 1');
      await dialog.getByRole('button', { name: 'Process schedule' }).click();
      if (!title) {
        await seen(page, 'Processed. Farah got an alert and can download it.');
        await page.locator('.stamp2', { hasText: 'Processed' }).waitFor();
        return;
      }
      await seen(dialog, title);
      if (label === '409 validation') await seen(dialog, 'now overlap on Monday');
      if (closeOnly) await dialog.locator('.mdl-f').getByRole('button', { name: 'Close' }).waitFor();
      else await dialog.getByRole('button', { name: 'Try again' }).waitFor();
    });
  }

  const processedEntry = ok({ entries: [{ _id: 'h1', action: 'Processed', scheduleVersion: 2, performedBy: { fullName: 'Karim Fawzy', role: 'Advisor' }, date: '2026-11-18T10:10:00Z' }] });
  await both('H5 processed view with history signature (coordinator)', () => builder({ user: USERS.coordinator, status: 'Processed', held: ready.held, extra: (m) => m.on('GET', /^\/activityHistory\/st1/, processedEntry) }), '/coordinator/people/st1/schedule', async (page) => {
    await seen(page, 'Schedule processed');
    await seen(page, 'Karim Fawzy');
    await seen(page, 'What Farah sees now');
    await page.getByRole('link', { name: 'Schedule history →' }).waitFor();
    await page.getByRole('button', { name: 'Reopen schedule…' }).waitFor();
  });

  await one('H5 processed view fallback (advisor, no signature)', () => builder({ status: 'Processed', held: ready.held }), URL, async (page) => {
    await seen(page, 'Schedule processed');
    expect((await page.locator('.rcp .sig').count()) === 0, 'no signature row');
    await page.locator('.stamp2', { hasText: 'Processed' }).waitFor();
  });

  for (const [label, reply] of [
    ['200', ok({ version: 3, reopenedAt: '2026-11-19T09:00:00Z' })],
    ['409 already', fail(409, 'Only a Processed schedule can be reopened; this one is Draft')],
    ['network', NET]
  ]) {
    await one(`H5 reopen ${label}`, () => builder({ status: 'Processed', held: ready.held, extra: (m) => m.on('POST', '/advisingSchedules/st1/reopen', () => { if (reply.status) { m.state.status = 'Draft'; m.state.version = 3; } return reply; }) }), URL, async (page, mock) => {
      await page.getByRole('button', { name: 'Reopen schedule…' }).click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, 'Write the reason first');
      expect(await dialog.getByRole('button', { name: 'Reopen schedule' }).isDisabled(), 'disabled while empty');
      await dialog.getByLabel('Reason').fill('Refunded extra hours; the course must come out.');
      await dialog.getByRole('button', { name: 'Reopen schedule' }).click();
      if (label === '200') {
        await seen(page, 'Reopened as version 3. Farah was told why.');
        await seen(page, 'Reason: "Refunded extra hours; the course must come out."');
        expect(mock.last('POST', '/advisingSchedules/st1/reopen').body.reason === 'Refunded extra hours; the course must come out.', 'reason sent');
      } else if (label === '409 already') {
        await seen(page, 'It was already reopened.');
      } else {
        await seen(dialog, 'The server did not respond. It is still processed.');
        await dialog.getByRole('button', { name: 'Try again' }).waitFor();
      }
    });
  }

  await both("H5 another advisor's student", () => builder({ ...ready, student: { ...STUDENT, assignedAdvisor: { id: 'a-other', fullName: 'Karim Fawzy' } } }), URL, async (page) => {
    await page.locator("text=Only Farah's assigned advisor, Karim Fawzy, or a coordinator can process or reopen it. >> visible=true").first().waitFor();
    expect((await page.getByRole('button', { name: 'Process schedule…' }).count()) === 0, 'no process button');
  });

  await one('H5 coordinator sees the buttons', () => builder({ ...ready, user: USERS.coordinator }), '/coordinator/people/st1/schedule', async (page) => {
    await page.getByRole('button', { name: 'Process schedule…' }).waitFor();
  });

  await finish();
}

if (require.main === module) run();

module.exports = { builder };
