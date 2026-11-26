const { ok, fail, NET, USERS, Mock, both, one, expect, seen, notSeen, finish } = require('./harness.cjs');
const { TERM, slot } = require('./fixtures.cjs');

const DEADLINE = '2026-12-05';
const weekly = () => ({
  Saturday: [{ ...slot('a1', 'Lecture', 3, 'Saturday', '08:15', '09:45', 'H14'), courseCode: 'CSEN 401', courseName: 'Computer Programming' }],
  Sunday: [],
  Monday: [{ ...slot('a2', 'Tutorial', 3, 'Monday', '10:00', '11:30', 'C7.201'), courseCode: 'CSEN 401', courseName: 'Computer Programming' }],
  Tuesday: [],
  Wednesday: [],
  Thursday: []
});
const courses = () => [{ course: { courseCode: 'CSEN 401', courseName: 'Computer Programming' } }, { course: { courseCode: 'MATH 401', courseName: 'Probability' } }];

function form(over = {}) {
  return {
    canSubmit: true,
    reason: null,
    activeRequest: null,
    eligibleGroups: [5, 2, 7],
    academicTerm: { id: TERM._id, label: 'Winter 2026' },
    currentGroup: 3,
    deadline: { date: DEADLINE },
    currentSchedule: { weekly: weekly(), courses: courses() },
    ...over
  };
}

const group = (n, day) => ({
  _id: `g${n}`,
  groupNumber: n,
  totalCreditHours: 8,
  courses: [{ course: { courseCode: 'CSEN 401', courseName: 'Computer Programming' }, slots: [slot(`l${n}`, 'Lecture', n, day, '08:15', '09:45', 'H1')] }]
});

const swapGroups = (groups = [group(2, 'Sunday'), group(5, 'Monday'), group(7, 'Tuesday')]) => ({
  academicTerm: { year: 2026, season: 'Winter' },
  currentGroup: { groupNumber: 3, courseCodes: ['CSEN 401', 'MATH 401'] },
  groups
});

const mine = (status, extra = {}) => ({
  id: `m-${status}`,
  role: 'requester',
  status,
  academicTerm: { label: 'Winter 2026' },
  courseCodeSet: ['CSEN 401', 'MATH 401'],
  desiredGroupNumbers: [2, 5],
  groupNumberAtSubmission: 3,
  completedGroupNumber: status === 'Completed' ? 5 : null,
  submittedAt: '2026-11-20T10:00:00Z',
  updatedAt: '2026-11-21T10:00:00Z',
  ...extra
});

const openReq = () => ({
  id: 'o1',
  requesterGroup: 6,
  desiredGroupNumbers: [3],
  submittedAt: '2026-11-19T09:00:00Z',
  schedule: { totalCreditHours: 8, courses: [{ course: { courseCode: 'CSEN 401', courseName: 'Computer Programming' }, slots: [slot('x1', 'Lecture', 6, 'Sunday', '10:00', '11:30', 'H3')] }] }
});

function base({ f = () => ok(form()), groups = () => ok(swapGroups()), list = () => ok({ requests: [] }), open = () => ok({ myGroup: 3, requests: [] }) } = {}) {
  return new Mock(USERS.normal)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/swapRequests/form', f)
    .on('GET', '/normalSchedules/u-normal/swap-eligible-groups', groups)
    .on('GET', '/swapRequests/mine', list)
    .on('GET', '/swapRequests/open', open);
}

async function toNewPage(page) {
  await page.getByRole('link', { name: 'New swap request →' }).click();
  await page.getByRole('group', { name: 'Groups you want' }).waitFor();
}

async function run() {
  await both('H1 new request: pick 0, 1, 3 groups', () => base(), '/student/swap', async (page) => {
    await toNewPage(page);
    await seen(page, 'Winter 2026 · deadline');
    await seen(page, 'one open request at a time');
    const send = page.getByRole('button', { name: /^Send request/ });
    expect(await send.isDisabled(), 'send disabled with no pick');
    await seen(page, 'Pick at least one group');
    const opts = page.getByRole('group', { name: 'Groups you want' }).getByRole('button');
    expect((await opts.locator('b').allTextContents()).join() === 'Group 2,Group 5,Group 7', 'groups sorted');
    await opts.filter({ hasText: 'Group 5' }).click();
    expect((await send.textContent()) === 'Send request', 'one group label');
    expect(!(await send.isDisabled()), 'send enabled');
    await notSeen(page, 'Pick at least one group');
    await opts.filter({ hasText: 'Group 2' }).click();
    await opts.filter({ hasText: 'Group 7' }).click();
    expect((await send.textContent()) === 'Send request for 3 groups', 'three groups label');
    await seen(page, 'Groups 2, 5, 7');
    await seen(page, 'Sun · Sat, Mon, Tue, Wed, Thu off');
  });

  await one('H1 send 201 goes to My swap requests with a toast', () =>
    base({ list: () => ok({ requests: [mine('Open', { id: 'new1', desiredGroupNumbers: [2, 5] })] }) }).on('POST', '/swapRequests', () => ok({ id: 'new1' })),
  '/student/swap', async (page, mock) => {
    await toNewPage(page);
    const opts = page.getByRole('group', { name: 'Groups you want' }).getByRole('button');
    await opts.filter({ hasText: 'Group 5' }).click();
    await opts.filter({ hasText: 'Group 2' }).click();
    await page.getByRole('button', { name: 'Send request for 2 groups' }).click();
    await page.waitForURL(/\/student\/swap\/requests\?request=new1/);
    await seen(page, 'Swap request sent. Students in groups 2, 5 can accept it until 5 Dec.');
    await page.locator('.toast2 .t-disk').waitFor();
    await page.getByRole('button', { name: 'Dismiss message' }).click();
    await page.locator('.toast2').waitFor({ state: 'detached' });
    const body = mock.last('POST', '/swapRequests').body;
    expect(JSON.stringify(body.desiredGroupNumbers) === '[2,5]', 'groups sent sorted');
  });

  await one('H1 send 409 active request', () => base().on('POST', '/swapRequests', () => fail(409, 'You already have an active swap request (req 35)')), '/student/swap', async (page) => {
    await toNewPage(page);
    await page.getByRole('group', { name: 'Groups you want' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Send request' }).click();
    const alert = page.getByRole('alert');
    await seen(alert, 'Could not send the request');
    await seen(alert, 'You already have an active swap request.');
    await notSeen(alert, '(req 35)');
    await alert.getByRole('link', { name: 'My swap requests →' }).waitFor();
  });

  await one('H1 send 400 reloads the form and drops the gone group', () => {
    let sent = false;
    return base({ f: () => ok(sent ? form({ eligibleGroups: [2, 7] }) : form()) }).on('POST', '/swapRequests', () => {
      sent = true;
      return fail(400, 'Group 5 is not eligible');
    });
  }, '/student/swap', async (page) => {
    await toNewPage(page);
    const opts = page.getByRole('group', { name: 'Groups you want' }).getByRole('button');
    await opts.filter({ hasText: 'Group 5' }).click();
    await opts.filter({ hasText: 'Group 2' }).click();
    await page.getByRole('button', { name: 'Send request for 2 groups' }).click();
    await seen(page, 'Group 5 is not eligible. The groups below are up to date.');
    await page.waitForFunction(() => !document.body.innerText.includes('Group 5\n'));
    expect((await opts.count()) === 2, 'only two groups left');
    expect((await page.getByRole('button', { name: /^Send request/ }).textContent()) === 'Send request', 'one pick kept');
  });

  await one('H1 send 409 deadline passed', () => base().on('POST', '/swapRequests', () => fail(409, 'The swap deadline 2026-12-05 has passed')), '/student/swap', async (page) => {
    await toNewPage(page);
    await page.getByRole('group', { name: 'Groups you want' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Send request' }).click();
    await seen(page, 'The swap deadline 5 Dec 2026 has passed');
    expect((await page.getByRole('alert').getByRole('link').count()) === 0, 'no My swap requests link');
    expect((await page.getByRole('alert').getByRole('button', { name: 'Try again' }).count()) === 0, 'no retry');
  });

  await one('H1 send network failure then retry', () => {
    let n = 0;
    return base().on('POST', '/swapRequests', () => (n++ === 0 ? NET : ok({ id: 'n2' })));
  }, '/student/swap', async (page) => {
    await toNewPage(page);
    await page.getByRole('group', { name: 'Groups you want' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Send request' }).click();
    await seen(page, 'The server did not respond. Check your connection and try again. Nothing was sent.');
    await page.getByRole('alert').getByRole('button', { name: 'Try again' }).click();
    await page.waitForURL(/\/student\/swap\/requests/);
  });

  for (const [label, over, text, link] of [
    ['active request', { canSubmit: false, activeRequest: { id: 'm-Open' } }, 'You already have an open swap request', true],
    ['deadline passed', { canSubmit: false, reason: 'The swap deadline 2026-11-20 has passed (req 35)' }, 'The swap deadline 20 Nov 2026 has passed', false],
    ['not open yet', { canSubmit: false, reason: 'Swap requests open after advising ends.' }, 'Swap requests open after advising ends.', false]
  ]) {
    await both(`H1 cannot submit: ${label}`, () => base({ f: () => ok(form(over)) }), '/student/swap', async (page) => {
      await seen(page, '3 groups you can swap with');
      await seen(page, text);
      await notSeen(page, '(req 35)');
      expect((await page.getByRole('link', { name: 'New swap request →' }).count()) === 0, 'no new request button');
      expect((await page.locator('.why', { hasText: text }).count()) === 1, 'reason shown once');
      expect((await page.getByRole('link', { name: 'My swap requests →' }).count()) === (link ? 1 : 0), 'link only for active');
    });
  }

  await one('H1 no eligible group: empty only', () => base({ f: () => ok(form({ canSubmit: false, eligibleGroups: [], reason: 'No group has your courses' })), groups: () => ok(swapGroups([])) }), '/student/swap', async (page) => {
    await seen(page, 'No groups to swap with');
    await notSeen(page, 'No group has your courses');
    expect((await page.locator('.why').count()) === 0, 'no strip');
    expect((await page.getByRole('link', { name: 'New swap request →' }).count()) === 0, 'no button');
  });

  await one('H1 no schedule (404): empty only', () => base({ f: () => fail(404, 'No schedule this term'), groups: () => fail(404, 'No schedule this term') }), '/student/swap', async (page) => {
    await seen(page, 'You have no schedule in Winter 2026 yet');
    await seen(page, 'Winter 2026 · no schedule yet');
    expect((await page.locator('.why').count()) === 0, 'no strip');
  });

  await both('H1 new request opened directly when it cannot submit', () => base({ f: () => ok(form({ canSubmit: false, reason: 'Swap requests open after advising ends.' })) }), '/student/swap/new', async (page) => {
    await seen(page, 'Swap requests open after advising ends.');
    await page.locator('.nsr-cant').getByRole('link', { name: 'Swap groups →' }).waitFor();
    expect((await page.getByRole('group', { name: 'Groups you want' }).count()) === 0, 'no picker');
    expect((await page.getByRole('button', { name: /^Send request/ }).count()) === 0, 'no send button');
  });

  for (const [label, open, text] of [
    ['closed reason', () => ok({ reason: 'The swap deadline 2026-11-20 has passed' }), 'The swap deadline 20 Nov 2026 has passed, so no swap can be completed.'],
    ['404', () => fail(404, 'No schedule (req 36)'), 'No schedule.'],
    ['empty', () => ok({ myGroup: 3, requests: [] }), 'No other student has an open request to move into Group 3 right now.']
  ]) {
    await one(`H1 requests to accept: ${label}`, () => base({ open }), '/student/swap/accept', async (page) => {
      await seen(page, text);
      await notSeen(page, '(req 36)');
      expect((await page.locator('.empty, .emp3').count()) >= 1, 'empty box');
      expect((await page.locator('.n[aria-label$=" to accept"]').count()) === 0, 'no count on the tab');
      expect((await page.getByRole('table').count()) === 0, 'no table');
    });
  }

  await both('H1 requests to accept: complete window', () => base({ open: () => ok({ myGroup: 3, requests: [openReq()] }) }), '/student/swap/accept', async (page) => {
    await seen(page, '1 request you can complete');
    expect((await page.locator('[aria-label="1 to accept"]').count()) === 1, 'tab count shown');
    await page.getByRole('button', { name: /Swap details: move into Group 6/ }).first().click();
    await page.getByRole('button', { name: 'Complete swap …' }).click();
    const dialog = page.getByRole('dialog');
    await seen(dialog, 'Complete this swap?');
    await seen(dialog, 'What happens');
  });

  await both('H1 my swap requests: withdraw window on Open', () => base({ list: () => ok({ requests: [mine('Open')] }) }), '/student/swap/requests?request=m-Open', async (page) => {
    await page.getByRole('button', { name: 'Withdraw request…' }).click();
    const dialog = page.getByRole('dialog');
    await seen(dialog, 'Withdraw your swap request?');
    await seen(dialog, 'What happens');
    await seen(dialog, "Students in Groups 2 and 5 can't accept it any more");
    await seen(dialog, 'You keep Group 3 and your whole week');
  });

  for (const status of ['Expired', 'Withdrawn', 'Completed']) {
    await one(`H1 my swap requests: no withdraw on ${status}`, () => base({ list: () => ok({ requests: [mine(status)] }) }), `/student/swap/requests?request=m-${status}`, async (page) => {
      await seen(page, 'Your swap request');
      expect((await page.getByRole('button', { name: 'Withdraw request…' }).count()) === 0, 'no withdraw');
    });
  }

  await finish();
}

if (require.main === module) run();

module.exports = { base, form, swapGroups, group, mine, openReq, weekly };
