const { ok, fail, Mock, both, one, expect, seen, notSeen, finish } = require('./harness.cjs');
const { TERM } = require('./fixtures.cjs');

const { INSTRUCTOR, SCHEDULE, GROUPS, GROUP_STUDENTS, LECTURE_STUDENTS, HOURS } = require('./i-instructor.data.cjs');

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
    .on('GET', '/officeHours/mine', ok(HOURS()));
  return extra(m);
}

const notThere = (m) =>
  m
    .on('GET', '/instructors/me/schedule', missing)
    .on('GET', '/instructors/me/groups', fail(501, 'Not implemented'))
    .on('GET', STUDENTS_PATH, missing)
    .on('GET', '/officeHours/mine', missing);

async function run() {
  await one(
    'Instructor: / opens My schedule and the menu has the four items',
    () => base(),
    '/',
    async (page) => {
      await page.waitForURL(/\/instructor\/schedule$/);
      const menu = page.locator('.nav');
      for (const item of ['My schedule', 'My classes', 'Office hours', 'Profile']) await menu.getByRole('link', { name: item }).first().waitFor();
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

  await both(
    'Instructor: office hours list and bookings',
    () => base(),
    '/instructor/office-hours',
    async (page) => {
      await seen(page, '2 blocks · 2 bookings');
      await seen(page, '2 / 6 booked');
      await page.getByRole('button', { name: /Tuesday · 11:45–13:15/ }).click();
      await seen(page, 'Bring your lab sheet.');
      await seen(page, '52-10303');
    }
  );

  await one(
    'Instructor: post office hours checks the form',
    () => base(),
    '/instructor/office-hours',
    async (page) => {
      await page.getByRole('button', { name: 'Post office hours…' }).click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, 'Students will see these hours and can book a slot.');
      await dialog.getByRole('button', { name: 'Post office hours' }).click();
      await seen(dialog, 'Pick a day.');
      await seen(dialog, 'Enter a start time.');
      await dialog.locator('#oh-day').selectOption('Monday');
      await dialog.locator('#oh-startTime').fill('14:00');
      await dialog.locator('#oh-endTime').fill('13:00');
      await dialog.locator('#oh-location').fill('C3.201');
      await dialog.getByRole('button', { name: 'Post office hours' }).click();
      await seen(dialog, 'The end must be after the start.');
      await dialog.locator('#oh-startTime').fill('10:30');
      await dialog.locator('#oh-endTime').fill('11:30');
      await dialog.getByRole('button', { name: 'Post office hours' }).click();
      await seen(dialog, 'This overlaps your CSEN 701 tutorial 4');
      await dialog.locator('#oh-day').selectOption('Thursday');
      await dialog.getByRole('button', { name: 'Post office hours' }).click();
      await seen(dialog, 'This overlaps your other office hours on Thursday');
      await dialog.locator('#oh-day').selectOption('Saturday');
      await dialog.locator('#oh-endTime').fill('11:20');
      await dialog.getByRole('button', { name: 'Post office hours' }).click();
      await seen(dialog, "15 minutes doesn't divide 50 minutes");
    }
  );

  await one(
    'Instructor: post office hours sends the form',
    () => base((m) => m.on('POST', '/officeHours', ok({ id: 'h9' }))),
    '/instructor/office-hours',
    async (page, mock) => {
      await page.getByRole('button', { name: 'Post office hours…' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('#oh-day').selectOption('Saturday');
      await dialog.locator('#oh-startTime').fill('10:00');
      await dialog.locator('#oh-endTime').fill('11:00');
      await dialog.locator('#oh-location').fill('C3.201');
      await dialog.locator('#oh-slotMinutes').selectOption('30');
      await dialog.locator('#oh-note').fill('Questions on the project');
      await seen(dialog, '2 slots of 30 minutes');
      await dialog.getByRole('button', { name: 'Post office hours' }).click();
      await seen(page, 'Office hours posted for Saturday, 10:00–11:00');
      const sent = mock.last('POST', '/officeHours').body;
      expect(
        sent.day === 'Saturday' &&
          sent.startTime === '10:00' &&
          sent.endTime === '11:00' &&
          sent.location === 'C3.201' &&
          sent.slotMinutes === 30 &&
          sent.note === 'Questions on the project',
        `wrong body ${JSON.stringify(sent)}`
      );
    }
  );

  await one(
    'Instructor: editing booked hours only changes the location and note',
    () => base((m) => m.on('PATCH', '/officeHours/h1', ok({ id: 'h1' }))),
    '/instructor/office-hours',
    async (page, mock) => {
      await page.getByRole('button', { name: 'Edit…' }).first().click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, '2 students have booked');
      expect(await dialog.locator('#oh-day').isDisabled(), 'day locked when booked');
      await dialog.locator('#oh-location').fill('C3.202');
      await dialog.getByRole('button', { name: 'Save changes' }).click();
      await seen(page, 'Office hours on Tuesday saved.');
      const sent = mock.last('PATCH', '/officeHours/h1').body;
      expect(sent.location === 'C3.202' && sent.day === undefined, `wrong body ${JSON.stringify(sent)}`);
    }
  );

  await one(
    'Instructor: editing unbooked hours sends every field',
    () => base((m) => m.on('PATCH', '/officeHours/h2', ok({ id: 'h2' }))),
    '/instructor/office-hours',
    async (page, mock) => {
      await page.getByRole('button', { name: 'Edit…' }).nth(1).click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('#oh-endTime').fill('12:00');
      await dialog.getByRole('button', { name: 'Save changes' }).click();
      await seen(page, 'Office hours on Thursday saved.');
      const sent = mock.last('PATCH', '/officeHours/h2').body;
      expect(sent.endTime === '12:00' && sent.day === 'Thursday', `wrong body ${JSON.stringify(sent)}`);
    }
  );

  await one(
    'Instructor: removing booked hours says how many bookings are cancelled',
    () => base((m) => m.on('DELETE', '/officeHours/h1', ok({ cancelledBookings: 2 }))),
    '/instructor/office-hours',
    async (page, mock) => {
      await page.getByRole('button', { name: 'Remove…' }).first().click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, '2 bookings will be cancelled');
      await seen(dialog, 'Those 2 students are notified');
      await dialog.getByRole('button', { name: 'Remove office hours' }).click();
      await seen(page, '2 bookings were cancelled and the students notified');
      expect(Boolean(mock.last('DELETE', '/officeHours/h1')), 'DELETE sent');
    }
  );

  await one(
    'Instructor: a failed remove keeps the window open',
    () => base((m) => m.on('DELETE', '/officeHours/h2', fail(500, 'Boom'))),
    '/instructor/office-hours',
    async (page) => {
      await page.getByRole('button', { name: 'Remove…' }).nth(1).click();
      const dialog = page.getByRole('dialog');
      await seen(dialog, 'Nobody has booked yet');
      await dialog.getByRole('button', { name: 'Remove office hours' }).click();
      await seen(dialog, 'Could not remove them');
      await dialog.getByRole('button', { name: 'Try again' }).waitFor();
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
      await seen(page, 'Click a class to see its students.');
      expect((await page.locator('.tw .tw-go').count()) === 4, 'lecture, two tutorials and the lab are clickable');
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

  for (const [name, path] of [
    ['My schedule', '/instructor/schedule'],
    ['My classes', '/instructor/classes'],
    ['group students', '/instructor/classes/o1/tutorial/4'],
    ['office hours', '/instructor/office-hours']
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
    'Instructor: Post office hours is disabled and says why when not available',
    () => base(notThere),
    '/instructor/office-hours',
    async (page) => {
      expect(await page.getByRole('button', { name: 'Post office hours…' }).isDisabled(), 'post disabled');
      await seen(page, "Posting isn't available yet");
    }
  );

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
