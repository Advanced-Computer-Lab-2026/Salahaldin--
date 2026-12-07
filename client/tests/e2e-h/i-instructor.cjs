const { ok, fail, USERS, Mock, both, one, expect, seen, notSeen, finish } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');

const { INSTRUCTOR, SCHEDULE, GROUPS, GROUP_STUDENTS, LECTURE_STUDENTS, OFFICE_HOURS, APPOINTMENTS } = require('./i-instructor.data.cjs');

const missing = { status: 404, body: 'Cannot GET' };
const LECTURE_PATH = /^\/instructors\/me\/groups\/o1\/lecture\/1\/students$/;
const STUDENTS_PATH = /^\/instructors\/me\/groups\/o1\/tutorial\/4\/students$/;

function base(extra = (m) => m) {
  const m = new Mock(INSTRUCTOR)
    .on('GET', '/academicTerms', ok([TERM]))
    .on('GET', '/instructors/me/schedule', ok(SCHEDULE))
    .on('GET', '/instructors/me/groups', ok(GROUPS))
    .on('GET', STUDENTS_PATH, ok(GROUP_STUDENTS))
    .on('GET', LECTURE_PATH, ok(LECTURE_STUDENTS))
    .on('GET', '/appointments/office-hours/mine', ok(OFFICE_HOURS))
    .on('GET', '/appointments/mine', ok(APPOINTMENTS()));
  return extra(m);
}

const notThere = (m) =>
  m.on('GET', '/instructors/me/schedule', missing).on('GET', '/instructors/me/groups', fail(501, 'Not implemented')).on('GET', STUDENTS_PATH, missing);

async function run() {
  await one(
    'Instructor: / opens My schedule and the menu has its items',
    () => base(),
    '/',
    async (page) => {
      await page.waitForURL(/\/instructor\/schedule$/);
      const menu = page.locator('.nav');
      for (const item of ['My schedule', 'My classes', 'Appointments', 'Profile']) await menu.getByRole('link', { name: item }).first().waitFor();
      expect((await menu.getByRole('link', { name: 'Friends' }).count()) === 0, 'no student menu items');
    }
  );

  await one(
    'Instructor: a student page says it belongs to another role',
    () => base(),
    '/advisor/schedule-builder',
    async (page) => {
      await seen(page, 'This page isn’t for your role');
    }
  );

  await both(
    'Instructor: My schedule shows teaching and office hours',
    () => base(),
    '/instructor/schedule',
    async (page) => {
      await seen(page, 'Weekly schedule · Winter 2026');
      await seen(page, 'CSEN 703');
      await page.locator('.tw .tw-oh').first().waitFor();
      await seen(page, 'Tutorial 4 · C6.206');
    }
  );

  await one(
    'Instructor: clicking a tutorial on the grid opens its students',
    () => base(),
    '/instructor/schedule',
    async (page) => {
      await page.getByRole('link', { name: 'Open the students of CSEN 701 tutorial 4' }).click();
      await page.waitForURL(/\/instructor\/classes\/o1\/tutorial\/4$/);
      await seen(page, 'Hoda Mansour');
    }
  );

  await one(
    'Instructor: a tutorial on the grid opens with the keyboard',
    () => base(),
    '/instructor/schedule',
    async (page) => {
      const cell = page.getByRole('link', { name: 'Open the students of CSEN 701 tutorial 4' });
      await cell.focus();
      await page.keyboard.press('Enter');
      await page.waitForURL(/\/instructor\/classes\/o1\/tutorial\/4$/);
    }
  );

  await both(
    'Instructor: My classes lists lectures, tutorials and labs',
    () => base(),
    '/instructor/classes',
    async (page) => {
      await seen(page, '1 lecture group · 2 tutorials · 1 lab · Winter 2026');
      await seen(page, 'Lecture group 1');
      await seen(page, 'Lab 2');
      await seen(page, '120 / 150');
      await seen(page, 'Analysis and Design of Algorithms');
      await seen(page, '2 / 25');
    }
  );

  await one(
    'Instructor: My classes search is open and filters by day',
    () => base(),
    '/instructor/classes',
    async (page) => {
      await page.getByPlaceholder('Course code or name, e.g. CSEN 701').fill('algorithms');
      await seen(page, '2 of 4');
      await notSeen(page, 'Embedded Systems');
      await page.getByPlaceholder('Course code or name, e.g. CSEN 701').fill('');
      await page.getByRole('button', { name: /^Filter/ }).click();
      await page.locator('#dtb-day').selectOption('Monday');
      await seen(page, 'Embedded Systems');
      await notSeen(page, 'Analysis and Design of Algorithms');
    }
  );

  await one(
    'Instructor: a tutorial row opens its students',
    () => base(),
    '/instructor/classes',
    async (page) => {
      await page.getByRole('link', { name: 'Open the students of CSEN 701 tutorial 4' }).click();
      await page.waitForURL(/\/instructor\/classes\/o1\/tutorial\/4$/);
    }
  );

  await both(
    'Instructor: tutorial students head and table',
    () => base(),
    '/instructor/classes/o1/tutorial/4',
    async (page) => {
      await seen(page, 'CSEN 701 · Tutorial 4');
      await seen(page, 'C6.206');
      await seen(page, '25 seats');
      await seen(page, '52-12121');
      await seen(page, 'hoda.mansour@student.guc.edu.eg');
    }
  );

  await one(
    'Instructor: class students search and back to My classes',
    () => base(),
    '/instructor/classes/o1/tutorial/4',
    async (page) => {
      await page.getByPlaceholder('Name, GUC ID or email').fill('hoda');
      await seen(page, '1 of 2');
      await notSeen(page, 'Ahmed Samir');
      await page.getByRole('button', { name: 'Back' }).click();
      await page.waitForURL(/\/instructor\/classes$/);
    }
  );

  await one(
    'Instructor: a lab on the grid opens its students',
    () => base(),
    '/instructor/schedule',
    async (page) => {
      await page.getByRole('link', { name: 'Open the students of CSEN 703 lab 2' }).click();
      await page.waitForURL(/\/instructor\/classes\/o2\/lab\/2$/);
    }
  );

  await one(
    'Instructor: the schedule and groups ask for the current term',
    () => base(),
    '/instructor/classes',
    async (page, mock) => {
      await seen(page, '4 classes');
      const sent = mock.last('GET', '/instructors/me/groups');
      expect(new URLSearchParams(sent.search).get('academicTermId') === TERM._id, `wrong query ${sent.search}`);
    }
  );

  await one(
    'Instructor: group students show the student type',
    () => base(),
    '/instructor/classes/o1/tutorial/4',
    async (page) => {
      await seen(page, 'Advising');
      await seen(page, 'Normal');
    }
  );

  await one(
    "Instructor: a group you don't teach says not found",
    () => base((m) => m.on('GET', STUDENTS_PATH, fail(404, "You don't teach this course offering"))),
    '/instructor/classes/o1/tutorial/4',
    async (page) => {
      await seen(page, 'Group not found');
      await page.getByRole('link', { name: 'My classes' }).last().waitFor();
    }
  );

  await one(
    'Instructor: a real 404 from the schedule is an error, not "not available"',
    () => base((m) => m.on('GET', '/instructors/me/schedule', fail(404, 'No academic term exists yet'))),
    '/instructor/schedule',
    async (page) => {
      await seen(page, 'No academic term exists yet');
      await notSeen(page, 'Not available yet');
    }
  );

  await one(
    'Instructor: a lecture on the grid opens its students and every class says so',
    () => base(),
    '/instructor/schedule',
    async (page) => {
      await seen(page, 'Click a class to see its students, or office hours to edit them.');
      expect((await page.locator('.tw .tw-go:not([aria-label="Edit these office hours"])').count()) === 4, 'lecture, two tutorials and the lab are clickable');
      await page.getByRole('link', { name: 'Open the students of CSEN 701 lecture group 1' }).click();
      await page.waitForURL(/\/instructor\/classes\/o1\/lecture\/1$/);
    }
  );

  await one(
    'Instructor: group students filter by student type',
    () => base(),
    '/instructor/classes/o1/tutorial/4',
    async (page) => {
      await page.getByRole('button', { name: /^Filter/ }).click();
      await page.locator('#dtb-studentType').selectOption('Advising');
      await seen(page, 'Hoda Mansour');
      await notSeen(page, 'Ahmed Samir');
    }
  );

  await one(
    'Instructor: My classes tabs show one type at a time',
    () => base(),
    '/instructor/classes',
    async (page) => {
      await page.getByRole('button', { name: /^Lectures/ }).click();
      await seen(page, 'Lecture group 1');
      await notSeen(page, 'Lab 2');
      await page.getByRole('button', { name: /^Labs/ }).click();
      await seen(page, 'Lab 2');
      await notSeen(page, 'Lecture group 1');
    }
  );

  await one(
    'Instructor: Back from a class opened on the schedule returns to the schedule',
    () => base(),
    '/instructor/schedule',
    async (page) => {
      await page.getByRole('link', { name: 'Open the students of CSEN 701 lecture group 1' }).click();
      await page.waitForURL(/\/instructor\/classes\/o1\/lecture\/1$/);
      await seen(page, 'Lecture group 1');
      await page.getByRole('button', { name: 'Back' }).click();
      await page.waitForURL(/\/instructor\/schedule$/);
    }
  );

  await one(
    'Instructor: Appointments shows tabs and opens on the request waiting for the instructor',
    () => base(),
    '/instructor/appointments',
    async (page) => {
      const waiting = page.getByRole('tab', { name: /Waiting for you/ });
      await waiting.waitFor();
      expect((await waiting.getAttribute('aria-selected')) === 'true', 'waiting tab selected first');
      await seen(page, 'Hoda Mansour');
      await page.getByRole('tab', { name: /Past/ }).click();
      await seen(page, 'Nothing here yet');
      await notSeen(page, 'Hoda Mansour');
      await page.locator('.bc').getByText('INSTRUCTOR').first().waitFor();
      await page
        .getByRole('link', { name: /office hours/i })
        .first()
        .click();
      await page.waitForURL(/\/instructor\/office-hours$/);
    }
  );

  await one(
    'Instructor: My office hours shows the week with classes and goes back to Appointments',
    () => base(),
    '/instructor/office-hours',
    async (page) => {
      await seen(page, 'Your office hours');
      expect((await page.getByLabel('Room').inputValue()) === 'C3.201', 'room loaded');
      await page.locator('.iwk-c', { hasText: 'CSEN 701' }).first().waitFor();
      expect((await page.locator('.iwk-ohb').count()) === 2, 'two office-hour blocks drawn');
      await page.getByRole('button', { name: 'Back' }).click();
      await page.waitForURL(/\/instructor\/appointments$/);
    }
  );

  await one(
    'Instructor: dragging across free periods adds weekly office hours that save',
    () =>
      base((m) =>
        m.on('PUT', '/appointments/office-hours/mine', ({ body }) =>
          ok({ ...OFFICE_HOURS, ...body, weeklyWindows: body.weeklyWindows.map((w, i) => ({ id: `n${i}`, ...w })) })
        )
      ),
    '/instructor/office-hours',
    async (page, mock) => {
      const first = page.getByRole('button', { name: 'Add office hours Saturday 8:15 AM to 9:45 AM' });
      const third = page.getByRole('button', { name: 'Add office hours Saturday 11:45 AM to 1:15 PM' });
      await first.waitFor();
      const a = await first.boundingBox();
      const b = await third.boundingBox();
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
      await page.mouse.up();
      await page.getByRole('group', { name: 'Selected office hours' }).waitFor();
      expect((await page.locator('#iow-startTime').inputValue()) === '08:15', 'starts at the 1st period');
      expect((await page.locator('#iow-endTime').inputValue()) === '13:15', 'ends at the 3rd period');
      await seen(page, 'Office hours changed');
      await page.getByRole('button', { name: 'Save changes' }).click();
      await seen(page, 'Office hours saved');
      const put = mock.calls.find((c) => c.method === 'PUT');
      expect(put && put.body.weeklyWindows.some((w) => w.dayOfWeek === 6 && w.startTime === '08:15' && w.endTime === '13:15'), 'saturday window sent');
      expect(put.body.weeklyWindows.length === 3, 'old windows kept');
    }
  );

  await one(
    'Instructor: a blocked day waits for Save, then asks before cancelling bookings',
    () => base((m) => m.on('POST', '/appointments/office-hours/mine/blocked-dates', ok({ cancelledAppointments: [{ id: 'a1' }] }))),
    '/instructor/office-hours',
    async (page, mock) => {
      const day = page.locator('.iwk-d:not([disabled])').last();
      await day.waitFor();
      await day.click();
      await seen(page, 'Away · not saved');
      await seen(page, 'removes 2 open times');
      expect((await page.getByRole('button', { name: /^Add office hours Thursday/ }).count()) === 0, 'no adding hours on a blocked day');
      expect(!mock.calls.some((c) => c.method === 'POST'), 'nothing sent before Save');
      await page.getByRole('list', { name: 'Days away' }).waitFor();
      await page.getByRole('button', { name: 'Save changes' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByText('What happens').waitFor();
      await dialog.getByText('Hoda Mansour').waitFor();
      await dialog.getByRole('button', { name: 'Save and cancel 1' }).click();
      await seen(page, '1 day blocked');
      const post = mock.calls.find((c) => c.method === 'POST' && /blocked-dates/.test(c.path));
      expect(post && /^\d{4}-\d{2}-\d{2}$/.test(post.body.date), 'date sent');
      expect(!mock.calls.some((c) => c.method === 'PUT'), 'weekly hours not re-sent');
    }
  );

  await one(
    'Instructor: an office-hours block shows a booked count and the side panel lists the students',
    () => {
      const at = new Date();
      at.setUTCDate(at.getUTCDate() + (new Date(Date.now() + 864e5).getUTCDay() === 5 ? 2 : 1));
      at.setUTCHours(8, 0, 0, 0);
      const end = new Date(at.getTime() + 15 * 60000);
      const dow = at.getUTCDay();
      const booked = (id, name, status, offset) => ({
        ...APPOINTMENTS()[0],
        id,
        status,
        student: { id: `s-${id}`, fullName: name, role: 'AdvisingStudent' },
        startAt: new Date(at.getTime() + offset * 60000).toISOString(),
        endAt: new Date(end.getTime() + offset * 60000).toISOString()
      });
      return base((m) =>
        m
          .on('GET', '/appointments/office-hours/mine', ok({ ...OFFICE_HOURS, weeklyWindows: [{ id: 'w9', dayOfWeek: dow, startTime: '10:00', endTime: '11:30', appointmentDurationMinutes: 15 }] }))
          .on('GET', '/appointments/mine', ok([booked('b1', 'Hoda Mansour', 'Approved', 0), booked('b2', 'Ali Gamal', 'Approved', 15), booked('b3', 'Nour Adel', 'Pending', 30)]))
      );
    },
    '/instructor/office-hours',
    async (page) => {
      await seen(page, 'Your office hours');
      if (new Date(Date.now() + 864e5).getUTCDay() === 5) await page.getByRole('button', { name: 'Later week' }).click();
      const block = page.locator('.iwk-ohb').first();
      await block.waitFor();
      await page.locator('.iwk-bk', { hasText: '2 booked' }).waitFor();
      await page.locator('.iwk-bk', { hasText: '1 asking' }).waitFor();
      expect((await block.innerText()).indexOf('Hoda') === -1, 'no names inside the block');
      expect((await block.innerText()).indexOf('C3.201') === -1, 'room not repeated in the block');
      await block.click();
      const panel = page.getByRole('group', { name: 'Selected office hours' });
      await panel.getByText('Hoda Mansour').waitFor();
      await panel.getByText('Nour Adel').waitFor();
      await panel.getByText('asking').waitFor();
    }
  );

  await one(
    'Advisor: Appointments has the tabs and office hours uses the week grid without classes',
    () =>
      new Mock(USERS.advisor)
        .on('GET', '/academicTerms', ok([TERM]))
        .on('GET', '/appointments/office-hours/mine', ok(OFFICE_HOURS))
        .on('GET', '/appointments/mine', ok(APPOINTMENTS())),
    '/advisor/appointments',
    async (page, mock) => {
      const waiting = page.getByRole('tab', { name: /Waiting for you/ });
      await waiting.waitFor();
      expect((await waiting.getAttribute('aria-selected')) === 'true', 'waiting tab selected first');
      await page.locator('.bc').getByText('ADVISOR').first().waitFor();
      await page.getByRole('link', { name: /office hours/i }).first().click();
      await page.waitForURL(/\/advisor\/office-hours$/);
      await page.locator('.iwk-ohb').first().waitFor();
      expect((await page.locator('.iwk-ohb').count()) === 2, 'two office-hour blocks drawn');
      await notSeen(page, 'Lecture');
      expect(!mock.calls.some((c) => /instructors/.test(c.path)), 'no class schedule asked for');
      await page.getByRole('button', { name: 'Back' }).click();
      await page.waitForURL(/\/advisor\/appointments$/);
    }
  );

  await one(
    'Coordinator: Appointments has the tabs and links to the week grid',
    () =>
      new Mock(USERS.coordinator)
        .on('GET', '/academicTerms', ok([TERM]))
        .on('GET', '/appointments/office-hours/mine', ok(OFFICE_HOURS))
        .on('GET', '/appointments/mine', ok(APPOINTMENTS())),
    '/coordinator/appointments',
    async (page) => {
      await page.getByRole('tab', { name: /Upcoming/ }).waitFor();
      await page.locator('.bc').getByText('COORDINATOR').first().waitFor();
      await page.getByRole('link', { name: /office hours/i }).first().click();
      await page.waitForURL(/\/coordinator\/office-hours$/);
      await page.locator('.iwk-ohb').first().waitFor();
    }
  );

  await one(
    'Instructor: clicking office hours on My schedule opens them selected in the editor',
    () => base(),
    '/instructor/schedule',
    async (page) => {
      const cell = page.getByRole('link', { name: 'Edit these office hours' }).first();
      await cell.waitFor();
      await cell.click();
      await page.waitForURL(/\/instructor\/office-hours$/);
      const panel = page.getByRole('group', { name: 'Selected office hours' });
      await panel.waitFor();
      expect((await page.locator('#iow-startTime').inputValue()) === '11:45', 'the clicked hours are selected');
      expect((await page.locator('#iow-dayOfWeek').inputValue()) === '2', 'on the right day');
      await page.getByRole('button', { name: 'Back' }).click();
      await page.waitForURL(/\/instructor\/schedule$/);
    }
  );

  await one(
    'Instructor: the menu counts requests waiting for an answer',
    () => base(),
    '/instructor/schedule',
    async (page) => {
      await page
        .locator('.nav')
        .getByRole('link', { name: /Appointments/ })
        .first()
        .waitFor();
      await page.locator('.nav').getByText('1', { exact: true }).first().waitFor();
    }
  );

  await one(
    'Instructor: the schedule says when no office hours are set',
    () => base((m) => m.on('GET', '/appointments/office-hours/mine', ok(null))),
    '/instructor/schedule',
    async (page) => {
      await seen(page, "You haven't set office hours yet");
      await page.getByRole('link', { name: 'Set your office hours' }).click();
      await page.waitForURL(/\/instructor\/office-hours$/);
    }
  );

  for (const [name, path] of [
    ['My schedule', '/instructor/schedule'],
    ['My classes', '/instructor/classes'],
    ['group students', '/instructor/classes/o1/tutorial/4']
  ]) {
    await one(
      `Instructor: ${name} says not available yet on 404/501`,
      () => base(notThere),
      path,
      async (page) => {
        await seen(page, 'Not available yet');
      }
    );
  }

  await one(
    'Instructor: a server error offers Try again',
    () => base((m) => m.on('GET', '/instructors/me/groups', fail(500, 'Boom'))),
    '/instructor/classes',
    async (page) => {
      await seen(page, 'Could not load your classes');
      await page.getByRole('button', { name: 'Try again' }).waitFor();
    }
  );

  await one(
    'Instructor: profile shows name, email and role',
    () => base(),
    '/profile',
    async (page) => {
      await seen(page, 'Rami Fouad');
      await seen(page, 'rami.fouad@guc.edu.eg');
      await seen(page, 'Instructor');
    }
  );

  await finish();
}

run();
