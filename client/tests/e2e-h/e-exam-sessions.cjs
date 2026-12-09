const { ok, USERS, Mock, one, expect, seen, notSeen, finish } = require('./harness.cjs');

const TERM = { _id: 't-w26', id: 't-w26', year: 2026, season: 'Winter', termStart: '2026-09-20', termEnd: '2027-01-31', isCurrent: true, status: 'Active' };
const SESSIONS = [
  { label: 'Midterm Exam', kind: 'Exam', startTime: '08:30', endTime: '10:30' },
  { label: 'Midterm Exam', kind: 'Exam', startTime: '11:00', endTime: '13:00' },
  { label: 'Midterm Exam', kind: 'Exam', startTime: '13:30', endTime: '15:30' }
];
const PERIOD = {
  _id: 'p1',
  academicTerm: { _id: 't-w26', label: 'Winter 2026', season: 'Winter' },
  kind: 'Midterm',
  status: 'Draft',
  startDate: '2026-11-01',
  endDate: '2026-11-12',
  excludedDates: [],
  maxExamsPerDay: 2,
  sessions: SESSIONS,
  examCounts: { total: 0, placed: 0, unplaced: 0 }
};

const mock = () =>
  new Mock(USERS.coordinator)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/examPeriods', ok([PERIOD]))
    .on('GET', '/examPeriods/p1', ok(PERIOD))
    .on('GET', '/examPeriods/defaults', ({ search }) =>
      ok(/kind=/.test(search) ? { sessions: [...SESSIONS, { label: 'Second chance MT', kind: 'SecondChance', startTime: '16:00', endTime: '18:00' }] } : { allowedKinds: ['Midterm', 'Final'], existingKinds: ['Midterm'] })
    )
    .on('PATCH', '/examPeriods/p1', ({ body }) => ok({ ...PERIOD, ...body }))
    .on('POST', '/examPeriods', ({ body }) => ok({ ...PERIOD, ...body, _id: 'p2', kind: 'Final', examCounts: { total: 3 } }));

async function run() {
  await one('Exam period edit: one page, sessions as timetable columns, a break between them, save once', mock, '/coordinator/exams/p1/edit', async (page, m) => {
    await page.locator('#pf-ses-0-block').waitFor();
    await page.locator('#pf-start').waitFor();
    expect((await page.getByRole('button', { name: /^Next/ }).count()) === 0, 'no steps when editing');
    expect((await page.locator('.xw-h[id$=-block]').count()) === 3, 'three session columns');
    expect((await page.locator('.xw-d').count()) === 5, 'only days in the period');
    await page.locator('#pf-ses-0-block').click();
    await page.getByRole('group', { name: 'Session 1' }).waitFor();
    await page.locator('#pf-ses-0-end').fill('10:45');
    await page.getByRole('button', { name: 'Save period' }).click();
    await seen(page, 'Leave at least 30 minutes');
    await page.locator('#pf-ses-0-end').fill('10:30');
    await page.locator('#pf-ses-add').click();
    expect((await page.locator('.xw-h[id$=-block]').count()) === 4, 'a fourth session added');
    expect((await page.locator('#pf-ses-3-start').inputValue()) === '16:00', 'starts after a break');
    await page.locator('.pf-changes summary').click();
    await seen(page, '4:00–6:00 PM');
    await page.getByRole('button', { name: 'Save period' }).click();
    await page.waitForURL(/\/coordinator\/exams$/);
    const sent = m.calls.find((c) => c.method === 'PATCH')?.body?.sessions || [];
    expect(sent.length === 4 && sent[3].startTime === '16:00' && sent[3].endTime === '18:00', 'the new session is saved');
  });

  await one('Exam period edit: sessions stay within the day and 4 hours long', mock, '/coordinator/exams/p1/edit', async (page) => {
    await page.locator('#pf-ses-1-block').click();
    await page.locator('#pf-ses-1-end').fill('16:00');
    await seen(page, 'A session is at most 4 hours');
    await page.locator('#pf-ses-1-end').fill('13:00');
    await page.locator('#pf-ses-1-start').fill('07:00');
    await page.getByRole('button', { name: 'Save period' }).click();
    await seen(page, 'Start at 8:00 AM or later');
  });

  await one('Exam period edit: a later time moves the session into time order', mock, '/coordinator/exams/p1/edit', async (page) => {
    await page.locator('#pf-ses-0-block').click();
    await page.locator('#pf-ses-0-end').fill('17:00');
    await page.locator('#pf-ses-0-start').fill('16:00');
    await page.getByRole('group', { name: 'Session 3' }).waitFor();
    expect((await page.locator('#pf-ses-0-start').count()) === 0, 'panel follows the session');
    await page.getByRole('button', { name: 'Remove session' }).click();
    expect((await page.locator('.xw-h[id$=-block]').count()) === 2, 'session removed');
  });

  await one('Exam period edit: a click on the calendar marks a holiday that needs a name', mock, '/coordinator/exams/p1/edit', async (page, m) => {
    await page.getByRole('button', { name: '2026-11-03, exam day' }).click();
    await seen(page, 'Holidays · 1');
    await page.getByRole('button', { name: 'Save period' }).click();
    await seen(page, 'Name it, like Arafat Day.');
    await page.locator('#pf-hol-0-label').fill('Founders Day');
    await page.getByRole('button', { name: 'Save period' }).click();
    await page.waitForURL(/\/coordinator\/exams$/);
    const sent = m.calls.find((c) => c.method === 'PATCH')?.body?.excludedDates || [];
    expect(sent.length === 1 && sent[0].date === '2026-11-03' && sent[0].label === 'Founders Day', 'holiday saved');
  });

  await one('Exam period create: kind cards, dates on the calendar, sessions, a visual check', mock, '/coordinator/exams/new', async (page, m) => {
    await page.locator('#pf-term').selectOption('t-w26');
    const final = page.getByRole('radio', { name: /Final/ });
    await final.waitFor();
    await page.waitForFunction(() => !document.querySelector('#pf-kind')?.hasAttribute('disabled') || document.querySelector('#pf-kind small')?.textContent === 'Already exists');
    expect(await page.getByRole('radio', { name: /Midterm/ }).isDisabled(), 'existing kind disabled');
    await final.click();
    await page.getByRole('button', { name: /^Next/ }).click();
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Later month' }).click();
    await seen(page, 'December 2026');
    await page.getByRole('button', { name: /^2026-12-05/ }).click();
    await page.getByRole('button', { name: /^2026-12-17/ }).click();
    await seen(page, 'exam days');
    await page.getByRole('button', { name: /^Next/ }).click();
    await page.locator('#pf-ses-add').waitFor();
    await page.getByRole('button', { name: /^Next/ }).click();
    await page.locator('#pf-check').waitFor();
    expect((await page.locator('#pf-check .xw-h').count()) === 4, 'sessions drawn on the check');
    expect((await page.locator('#pf-check .pc-d.first').count()) === 1, 'first day marked on the check');
    await page.getByRole('button', { name: 'Create period' }).click();
    await page.waitForURL(/\/coordinator\/exams$/);
    const body = m.calls.find((c) => c.method === 'POST')?.body;
    expect(body && body.startDate === '2026-12-05' && body.endDate === '2026-12-17' && body.kind === 'Final', 'dates and kind sent');
  });

  finish();
}

run();
