const { ok, fail, USERS, Mock, both, one, expect, seen, notSeen, finish } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString();
const term = (over = {}) => ({ ...TERM, advisingDeadline: inDays(3), normalSwapDeadline: inDays(6), teachingStart: inDays(-20), ...over });

const student = (id, name, blockingStep = 'Student must review the schedule') => ({
  id,
  _id: id,
  fullName: name,
  studentId: `5${id.slice(-1)}-1000${id.slice(-1)}`,
  role: 'AdvisingStudent',
  workflowStatus: 'Draft',
  blockingStep,
  assignedAdvisor: { id: 'u-mona', fullName: 'Mona Saleh' }
});

const ROSTER = [
  student('s1', 'Farah Hesham', 'Advisor must finish the draft'),
  student('s2', 'Nada Khaled', 'Advisor must finish the draft'),
  student('s3', 'Tamer Hossam'),
  student('s4', 'Hassan Wael'),
  student('s5', 'Omar Adel')
];

function advisor(extra = (m) => m) {
  const m = new Mock(USERS.advisor)
    .on('GET', '/academicTerms', ok([term()]))
    .on('GET', '/notifications/mine/unread-count', ok({ unreadCount: 0 }))
    .on('GET', '/users/advisors/students', ok({ students: ROSTER, total: ROSTER.length }))
    .on(
      'GET',
      '/slotChangeRequests',
      ok({
        requests: [
          { id: 'r1', status: 'Pending' },
          { id: 'r2', status: 'Approved' }
        ]
      })
    )
    .on('GET', '/graduationPlans', ok({ plans: [] }))
    .on('GET', '/extraHoursRequests', ok({ requests: [] }))
    .on('GET', /^\/users\/s\d$/, ({ path }) => {
      const s = ROSTER.find((r) => `/users/${r.id}` === path);
      return s ? ok(s) : fail(404, 'Student not found');
    })
    .on('GET', /^\/transcripts\/.*\/mandatory-candidates$/, ok({ candidates: [], pending: {} }))
    .on('GET', /^\/users\/s\d\/advising-summary$/, fail(404, 'No summary'));
  return extra(m);
}

const nav = (page) => page.getByRole('navigation', { name: 'Main menu' });
const crumb = (page) => page.getByRole('navigation', { name: 'You are here' });

async function run() {
  await both(
    'A1 breadcrumb: folders are links, last part is current',
    () => advisor(),
    '/advisor/plans/slot-changes',
    async (page, mock, width) => {
      const bc = crumb(page);
      await bc.locator('[aria-current="page"]', { hasText: 'SLOT CHANGES' }).waitFor();
      if (width === 1440) {
        expect((await bc.getByRole('link', { name: 'ADVISOR' }).getAttribute('href')) === '/advisor/students', 'role folder goes home');
        expect((await bc.getByRole('link', { name: 'PLANS & REQUESTS' }).getAttribute('href')) === '/advisor/plans', 'folder link');
        expect(!(await bc.getByRole('button', { name: 'Show the full path' }).isVisible()), 'no … on desktop');
      } else {
        expect(!(await bc.getByRole('link', { name: 'ADVISOR' }).isVisible()), 'folders hidden at 390');
        await bc.getByRole('button', { name: 'Show the full path' }).click();
        await bc.getByRole('link', { name: 'PLANS & REQUESTS' }).waitFor();
      }
    }
  );

  await one(
    'A2 advisor menu: groups, sub-items, active item, no Alerts',
    () => advisor(),
    '/advisor/plans/slot-changes',
    async (page) => {
      const menu = nav(page);
      for (const g of ['My work', 'Account']) await menu.locator('.grp', { hasText: g }).waitFor();
      expect((await menu.locator('.grp', { hasText: 'Recent students' }).count()) === 0, 'no recents group when empty');
      expect((await menu.getByRole('link', { name: /^Alerts/ }).count()) === 0, 'Alerts left the menu');
      await menu.locator('a.on', { hasText: 'Plans & requests' }).waitFor();
      const sub = menu.locator('a.subi[aria-current="page"]');
      expect((await sub.count()) === 1 && (await sub.textContent()).startsWith('Slot changes'), 'one current sub-item');
      for (const s of ['All students', 'My students', 'Your turn', 'All my students', 'Extra hours', 'Graduation plans'])
        await menu.locator('a.subi', { hasText: s }).first().waitFor();
      await menu.getByRole('link', { name: 'Profile' }).waitFor();
    }
  );

<<<<<<< HEAD
  await one(
    'A3 advisor counts: outlined, only above 0',
    () => advisor(),
    '/advisor/students',
    async (page) => {
      const menu = nav(page);
      const item = menu.locator('a', { hasText: 'Advising students' }).first();
      await item.locator('.n.am', { hasText: '2' }).waitFor();
      await menu.locator('a.subi', { hasText: 'My students' }).locator('.n.am', { hasText: '5' }).waitFor();
      await menu.locator('a.subi', { hasText: 'Slot changes' }).locator('.n.am', { hasText: '1' }).waitFor();
      await menu.locator('a', { hasText: 'Plans & requests' }).first().locator('.n.am', { hasText: '1' }).waitFor();
      expect((await menu.locator('a.subi', { hasText: 'Graduation plans' }).locator('.n').count()) === 0, 'no 0 count');
      expect((await menu.locator('.n.am', { hasText: /^0$/ }).count()) === 0, 'no zero anywhere');
    }
  );

  await one(
    'A3 a failing count call shows no count',
    () => advisor((m) => m.on('GET', '/users/advisors/students', fail(500, 'Down'))),
    '/advisor/plans',
    async (page) => {
      const menu = nav(page);
      await menu.locator('a.subi', { hasText: 'Slot changes' }).locator('.n.am').waitFor();
      expect((await menu.locator('a', { hasText: 'Advising students' }).first().locator('.n').count()) === 0, 'no guessed count');
    }
  );

  await one(
    'A3 coordinator counts from pending work',
    () =>
      new Mock(USERS.coordinator)
        .on('GET', '/academicTerms', ok([term()]))
        .on(
          'GET',
          '/pendingWork',
          ok({
            groups: {
              byRequestType: [
                { type: 'Mandatory Course Removal', waitingOn: 'Coordinator', studentType: 'Advising', count: 2 },
                { type: 'Extra Hours', waitingOn: 'Coordinator', studentType: 'Advising', count: 1 },
                { type: 'Slot Change', waitingOn: 'Advisor', studentType: 'Advising', count: 4 },
                { type: 'Exit Exam', waitingOn: 'Coordinator', studentType: 'Advising', count: 0 }
              ]
            }
          })
        )
        .on('GET', '/pendingWork/students', ok({ students: [] })),
    '/coordinator/people',
    async (page) => {
      const menu = nav(page);
      await menu.locator('a', { hasText: 'Pending work' }).locator('.n.am', { hasText: '7' }).waitFor();
      await menu.locator('a', { hasText: 'Requests inbox' }).locator('.n.am', { hasText: '7' }).waitFor();
      await menu.locator('a.subi', { hasText: 'Course removals' }).locator('.n.am', { hasText: '2' }).waitFor();
      await menu.locator('a.subi', { hasText: 'Slot changes' }).locator('.n.am', { hasText: '4' }).waitFor();
      expect((await menu.locator('a.subi', { hasText: 'Exit exams' }).locator('.n').count()) === 0, 'no 0');
      for (const s of ['Students', 'Advisors', 'All templates', 'Schedule history', 'Financial records', 'Graduation plans'])
        await menu.locator('a.subi', { hasText: s }).first().waitFor();
      expect((await menu.locator('a.subi', { hasText: 'Assign students' }).count()) === 0, 'Assign students shows only while assigning');
    }
  );

  await one(
    'A4 recent students: newest first, 3 kept, reopen moves up, 404 removes',
    () => advisor(),
    '/advisor/students',
    async (page) => {
      const menu = nav(page);
      for (const id of ['s1', 's2', 's3', 's4']) {
        await page.goto(`${BASE}/advisor/students/${id}`);
        await page.locator('.ph h1', { hasText: ROSTER.find((s) => s.id === id).fullName }).waitFor();
      }
      const names = async () => (await menu.locator('a.rec').allTextContents()).map((t) => t.trim());
      expect((await names()).join() === 'Hassan Wael,Tamer Hossam,Nada Khaled', `oldest dropped: ${await names()}`);
      const current = menu.locator('a.rec.on[aria-current="page"]');
      expect((await current.count()) === 1, 'current marked');
      const name = current.locator('.nm');
      await name.waitFor({ state: 'visible' });
      expect((await name.textContent()).trim() === 'Hassan Wael', `current name kept as typed: ${await name.textContent()}`);
      const look = await current.evaluate((a) => {
        const st = getComputedStyle(a);
        return { width: a.getBoundingClientRect().width, color: st.color, bg: st.backgroundColor, anim: st.animationName };
      });
      expect(look.width > 60, `current name has room: ${look.width}px`);
      expect(look.color !== look.bg, 'current name contrasts with its background');
      expect(look.anim === 'none', 'current entry does not blink');
      expect((await menu.locator('a.rec').nth(1).locator('.nm').textContent()).trim() === 'Tamer Hossam', 'other names kept as typed underneath the capitals');
      expect((await menu.locator('a.rec').first().getAttribute('aria-label')) === 'Hassan Wael · 54-10004', 'name · ID');
      await page.goto(`${BASE}/advisor/students/s2`);
      await page.locator('.ph h1', { hasText: 'Nada Khaled' }).waitFor();
      expect((await names()).join() === 'Nada Khaled,Hassan Wael,Tamer Hossam', 'reopened moves to top');
      ROSTER.splice(2, 1);
      await page.goto(`${BASE}/advisor/students/s3`);
      await page.waitForFunction(() => document.querySelectorAll('nav[aria-label="Main menu"] a.rec').length === 2);
      ROSTER.splice(2, 0, student('s3', 'Tamer Hossam'));
      expect((await names()).join() === 'Nada Khaled,Hassan Wael', 'deleted student removed');
    }
  );

  await one(
    'A4 recents are per user, follow other tabs, hide in the rail',
    () => advisor(),
    '/advisor/students',
    async (page, mock) => {
      await page.goto(`${BASE}/advisor/students/s1`);
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      const second = await page.context().newPage();
      await second.route('**/api/**', (route) => mock.handle(route));
      await second.goto(`${BASE}/advisor/students/s2`);
      await second.locator('.ph h1', { hasText: 'Nada Khaled' }).waitFor();
      await page.waitForFunction(
        () => [...document.querySelectorAll('nav[aria-label="Main menu"] a.rec')].map((a) => a.textContent.trim()).join() === 'Nada Khaled,Farah Hesham'
      );
      await second.close();
      await page.getByRole('button', { name: 'Hide the menu labels' }).click();
      await page.locator('.app.rail').waitFor();
      expect((await nav(page).locator('a.rec').count()) === 0, 'no recents in the rail');
      mock.user = { ...USERS.coordinator, _id: 'u-other', id: 'u-other' };
      mock.on('GET', '/pendingWork', ok({ groups: { byRequestType: [] } }));
      await page.goto(`${BASE}/coordinator/people`);
      await page.getByRole('button', { name: 'Show the full menu' }).click();
      await nav(page).locator('.grp', { hasText: 'Manage' }).waitFor();
      expect((await nav(page).locator('.grp', { hasText: 'Recent students' }).count()) === 0, 'other user sees none');
    }
  );

  await one(
    'A5 rail is remembered and shows tooltips',
    () => advisor(),
    '/advisor/students',
    async (page) => {
      await page.getByRole('button', { name: 'Hide the menu labels' }).click();
      await page.reload();
      await page.locator('.app.rail').waitFor();
      const link = nav(page).locator('a[title="Advising students"]');
      expect(!(await nav(page).locator('a.subi').first().isVisible()), 'sub-items hidden');
      expect(!(await page.locator('.termc').isVisible()), 'deadline card hidden');
      const flop = page.getByRole('button', { name: 'Ask Floppy about this page' });
      expect(await flop.isVisible(), 'Floppy stays as an icon under the rail');
      expect((await flop.boundingBox()).width <= 60, 'Floppy is rail-wide');
      await link.locator('.n.am').waitFor();
      await page.getByRole('button', { name: 'Show the full menu' }).click();
      await nav(page).locator('a.subi').first().waitFor();
    }
  );
=======
  await one('A4 recents are per user, follow other tabs, hide in the rail', () => advisor(), '/advisor/students', async (page, mock) => {
    await page.goto(`${BASE}/advisor/students/s1`);
    await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
    const second = await page.context().newPage();
    await second.route('**/api/**', (route) => mock.handle(route));
    await second.goto(`${BASE}/advisor/students/s2`);
    await second.locator('.ph h1', { hasText: 'Nada Khaled' }).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('nav[aria-label="Main menu"] a.rec')].map((a) => a.textContent.trim()).join() === 'Nada Khaled,Farah Hesham');
    await second.close();
    await page.getByRole('button', { name: 'Close the menu' }).click();
    await page.locator('.app.rail').waitFor();
    expect((await nav(page).locator('a.rec').count()) === 0, 'no recents in the rail');
    mock.user = { ...USERS.coordinator, _id: 'u-other', id: 'u-other' };
    mock.on('GET', '/pendingWork', ok({ groups: { byRequestType: [] } }));
    await page.goto(`${BASE}/coordinator/people`);
    await page.getByRole('button', { name: 'Open the menu' }).click();
    await nav(page).locator('.grp', { hasText: 'Manage' }).waitFor();
    expect((await nav(page).locator('.grp', { hasText: 'Recent students' }).count()) === 0, 'other user sees none');
  });

  await one('A5 menu starts collapsed, the top-left button opens it, the choice is remembered', () => advisor(), '/advisor/students', async (page) => {
    // the harness opens the menu for the other tests; with nothing saved the app starts collapsed
    await page.evaluate(() => localStorage.removeItem('campusos-menu-open'));
    await page.reload();
    await page.locator('.app.rail').waitFor();
    const burger = page.locator('.menubar .mnu');
    expect((await burger.boundingBox()).x < 40, 'menu button at the top left');
    await page.getByRole('button', { name: 'Open the menu' }).click();
    await page.reload();
    await nav(page).locator('a.subi').first().waitFor();
    expect((await page.locator('.app.rail').count()) === 0, 'stays open after a reload');
    await page.getByRole('button', { name: 'Close the menu' }).click();
    await page.reload();
    await page.locator('.app.rail').waitFor();
    const link = nav(page).locator('a[title="Advising students"]');
    expect(!(await nav(page).locator('a.subi').first().isVisible()), 'sub-items hidden');
    expect(!(await page.locator('.termc').isVisible()), 'deadline card hidden');
    const flop = page.getByRole('button', { name: 'Ask Floppy about this page' });
    expect(await flop.isVisible(), 'Floppy stays as an icon under the rail');
    expect((await flop.boundingBox()).width <= 60, 'Floppy is rail-wide');
    await link.locator('.n.am').waitFor();
    await page.getByRole('button', { name: 'Open the menu' }).click();
    await nav(page).locator('a.subi').first().waitFor();
  });
>>>>>>> origin/main

  for (const [label, user, mockTerm, text] of [
    ['advisor', USERS.advisor, term(), /Winter 2026 · Advising deadline/],
    ['advising student', USERS.advising, term(), /Winter 2026 · Preferences close/],
    ['normal student', USERS.normal, term(), /Winter 2026 · Swap deadline/],
    [
      'administrator',
      USERS.coordinator && { _id: 'u-admin', id: 'u-admin', role: 'Administrator', fullName: 'Ola Sami' },
      term({ teachingStart: inDays(0) }),
      /Teaching starts/
    ]
  ]) {
    await one(
      `A6 deadline card: ${label}`,
      () => new Mock(user).on('GET', '/academicTerms', ok([mockTerm])),
      '/profile',
      async (page) => {
        const card = page.locator('.termc');
        await card.waitFor();
        expect(text.test(await card.textContent()), `card text: ${await card.textContent()}`);
        const left = (await card.locator('.left').textContent()).trim();
        expect(label === 'administrator' ? left === 'Today' : /^\d+ days? left$/.test(left), `days left: ${left}`);
      }
    );
  }

  await one(
    'A6 no deadline card without an upcoming date',
    () => new Mock(USERS.advisor).on('GET', '/academicTerms', ok([term({ advisingDeadline: inDays(-2) })])),
    '/profile',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Profile' }).waitFor();
      await page.waitForTimeout(400);
      expect((await page.locator('.termc').count()) === 0, 'no card');
    }
  );

  await one(
    'A7 bell count only above 0, Back only with history',
    () => advisor((m) => m.on('GET', '/notifications/mine/unread-count', ok({ unreadCount: 3 }))),
    '/advisor/plans',
    async (page) => {
      await page.getByRole('link', { name: 'Notifications, 3 unread' }).locator('.bd', { hasText: '3' }).waitFor();
      expect((await page.locator('.ph .r1').getByRole('button', { name: 'Back' }).count()) === 0, 'opened directly: no Back');
      await nav(page).locator('a.subi', { hasText: 'Slot changes' }).click();
      await page.locator('.ph .r1').getByRole('button', { name: 'Back' }).click();
      await page.waitForURL(/\/advisor\/plans$/);
      await nav(page).locator('a', { hasText: 'Advising students' }).first().click();
      await page.locator('.ph h1', { hasText: 'Advising students' }).waitFor();
      expect((await page.locator('.ph .r1').getByRole('button', { name: 'Back' }).count()) === 0, 'home has no Back');
    }
  );

  await one(
    'A7 bell without unread has no count',
    () => advisor(),
    '/advisor/plans',
    async (page) => {
      await page.getByRole('link', { name: 'Notifications' }).waitFor();
      expect((await page.locator('.icon-btn .bd').count()) === 0, 'no badge at 0');
    }
  );

  await one(
    'A8 Floppy explains the page',
    () => advisor(),
    '/advisor/schedule-builder',
    async (page) => {
      const flop = page.getByRole('button', { name: 'Ask Floppy about this page' });
      await flop.click();
      const tip = page.getByRole('note').filter({ hasText: "Floppy's tip" });
      await tip.waitFor();
      await tip.getByRole('button', { name: 'Got it' }).click();
      await tip.waitFor({ state: 'detached' });
      expect((await page.locator('.keybar, .ticker, .bubble').count()) === 0, 'no key bar, ticker or bubble');
    }
  );

  await one(
    'A9 schedule builder: Your turn shows only students waiting on the advisor',
    () => advisor(),
    '/advisor/schedule-builder?view=turn',
    async (page) => {
      await seen(page, 'Farah Hesham');
      await seen(page, 'Nada Khaled');
      await notSeen(page, 'Tamer Hossam');
      expect((await nav(page).locator('a.subi[aria-current="page"]').textContent()).startsWith('Your turn'), 'Your turn is current');
    }
  );

  await one(
    'A10 page head shrinks after scrolling',
    () => advisor(),
    '/advisor/students/s1',
    async (page) => {
      await page.locator('.ph h1', { hasText: 'Farah Hesham' }).waitFor();
      await page.evaluate(() => {
        document.body.style.minHeight = '3000px';
        window.scrollTo(0, 400);
      });
      await page.locator('.ph.compact').waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('.ph:not(.compact)').waitFor();
    }
  );

  await one(
    'A11 phone: the menu is a drawer',
    () => advisor(),
    '/advisor/students',
    async (page) => {
      const open = page.getByRole('button', { name: 'Open the menu' });
      expect(!(await nav(page).isVisible()), 'menu closed');
      await open.click();
      await nav(page).waitFor();
      await nav(page)
        .locator('a.subi', { hasText: /^My students/ })
        .waitFor();
      await page.keyboard.press('Escape');
      await nav(page).waitFor({ state: 'hidden' });
      await open.click();
      await nav(page).locator('a', { hasText: 'Schedule builder' }).first().click();
      await page.waitForURL(/schedule-builder/);
      await nav(page).waitFor({ state: 'hidden' });
    },
    390
  );

  await finish();
}

if (require.main === module) run();

module.exports = { advisor, term, student };
