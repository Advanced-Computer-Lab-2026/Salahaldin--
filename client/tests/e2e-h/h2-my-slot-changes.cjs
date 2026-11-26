const { ok, fail, NET, USERS, Mock, both, one, expect, seen, notSeen, finish } = require('./harness.cjs');
const { TERM, advisingSchedule, myRequests, counts } = require('./fixtures.cjs');

function base(rows = myRequests(), extra = (m) => m) {
  const m = new Mock(USERS.advising)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/advisingSchedules/u-adv', ok(advisingSchedule()))
    .on('GET', '/slotChangeRequests/mine', () => ok({ requests: rows, counts: counts(rows) }));
  return extra(m);
}

async function run() {
  await both('H2 list of four, counts, details', () => base(), '/advising/schedule/slot-changes', async (page) => {
    await seen(page, 'My slot-change requests');
    await seen(page, '4 requests · 1 pending');
    const seg = page.getByRole('group', { name: 'Show' });
    expect((await seg.getByRole('button').count()) === 5, 'five filter buttons');
    expect((await seg.locator('.c').count()) === 5, 'counts for All + 4 statuses');
    await seen(page, 'Waiting for your advisor or the coordinator');
    await seen(page, 'Moved · by Mona Saleh');
    await seen(page, 'Not changed · by Salma Nabil');
    await seen(page, 'You withdrew it');
    await seen(page, 'You asked to move');
    await seen(page, 'Nobody has answered yet, so you can still take it back.');
    await page.locator('.msc-row', { hasText: 'MATH 501' }).click();
    await seen(page, 'Moved to');
    await seen(page, 'Reply · Approved');
    await seen(page, 'Lecture 4');
    await notSeen(page, 'Withdraw request…');
    await page.locator('.msc-row', { hasText: 'HUMA 501' }).click();
    await seen(page, 'You sent it without a note.');
    await seen(page, 'before anyone answered');
  });

  await one('H2 zero count hidden and filter', () => base(myRequests().filter((r) => r.status !== 'Rejected')), '/advising/schedule/slot-changes', async (page) => {
    await seen(page, '3 requests · 1 pending');
    const rej = page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Rejected' });
    expect((await rej.locator('.c').count()) === 0, 'no count box for 0');
    await rej.click();
    await seen(page, 'No rejected requests.');
    await page.getByRole('button', { name: 'Show all' }).click();
    await seen(page, 'MATH 501');
  });

  for (const [label, reply, title, keepRetry] of [
    ['200', () => ok({ ...myRequests()[0], status: 'Withdrawn' }), null, false],
    ['409', () => fail(409, 'Only a Pending request can be withdrawn (req 42)'), 'Already answered', false],
    ['404', () => fail(404, 'Slot-change request not found'), 'Not found', false],
    ['500', () => fail(500, 'Boom'), 'Could not withdraw', true],
    ['network', () => NET, 'Could not withdraw', true]
  ]) {
    await one(`H2 withdraw ${label}`, () => base(myRequests(), (m) => m.on('DELETE', '/slotChangeRequests/r1', reply)), '/advising/schedule/slot-changes', async (page, mock) => {
      await page.getByRole('button', { name: 'Withdraw request…' }).click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, 'What happens');
      await seen(dialog, 'You keep Tutorial 4');
      await seen(dialog, 'until 30 Nov');
      await dialog.getByRole('button', { name: 'Withdraw request' }).click();
      if (!title) {
        await seen(page, 'Request withdrawn. You keep Tutorial 4.');
        await page.locator('.toast2 .t-disk').waitFor();
        await page.getByRole('button', { name: 'Dismiss message' }).click();
        await page.locator('.toast2').waitFor({ state: 'detached' });
        expect(mock.last('DELETE', '/slotChangeRequests/r1'), 'DELETE sent');
        return;
      }
      await seen(dialog, title);
      if (label === '409') {
        await notSeen(dialog, '(req 42)');
        await seen(dialog, 'Only a Pending request can be withdrawn.');
      }
      if (label === 'network') await seen(dialog, 'The server did not respond. Your request is still pending.');
      if (keepRetry) {
        await dialog.getByRole('button', { name: 'Try again' }).waitFor();
        await dialog.getByRole('button', { name: 'Keep it' }).waitFor();
      } else {
        await dialog.locator('.mdl-f').getByRole('button', { name: 'Close' }).waitFor();
        expect((await dialog.getByRole('button', { name: /Withdraw request|Try again/ }).count()) === 0, 'no withdraw button after refusal');
      }
    });
  }

  await both('H2 empty list', () => base([]), '/advising/schedule/slot-changes', async (page) => {
    await seen(page, 'You have not asked for a slot change this term.');
    expect((await page.getByRole('group', { name: 'Show' }).count()) === 0, 'no filter row');
    await seen(page, 'None yet');
  });

  await one('H2 load error then retry', () => {
    let n = 0;
    return base([], (m) => m.on('GET', '/slotChangeRequests/mine', () => (n++ === 0 ? fail(500, 'Database down') : ok({ requests: myRequests(), counts: {} }))));
  }, '/advising/schedule/slot-changes', async (page) => {
    await seen(page, 'Could not load your requests');
    await seen(page, 'Your schedule is still correct.');
    await page.getByRole('button', { name: 'Try again' }).click();
    await seen(page, '4 requests · 1 pending');
  });

  await finish();
}

if (require.main === module) run();

module.exports = { base };
