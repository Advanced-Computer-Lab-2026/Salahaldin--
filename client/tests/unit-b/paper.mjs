import { createServer } from 'vite';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
const load = (file) => server.ssrLoadModule(file);

const html = (el) => renderToStaticMarkup(el);

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push(true);
    console.log(`PASS  ${name}`);
  } catch (err) {
    results.push(false);
    console.log(`FAIL  ${name}\n      ${err.message}`);
  }
}
function has(out, ...parts) {
  for (const part of parts) if (!out.includes(part)) throw new Error(`missing ${JSON.stringify(part)} in ${out.slice(0, 400)}`);
}
function lacks(out, ...parts) {
  for (const part of parts) if (out.includes(part)) throw new Error(`should not contain ${JSON.stringify(part)}`);
}

const { default: Stamp, STAMP_TONES } = await load('/src/components/paper/Stamp.jsx');
const { TillReceipt } = await load('/src/components/paper/Receipt.jsx');
const { default: Rolodex } = await load('/src/components/paper/Rolodex.jsx');
const { default: IndexCard } = await load('/src/components/paper/IndexCard.jsx');
const { default: RequestForm } = await load('/src/components/paper/RequestForm.jsx');
const { default: Timeline } = await load('/src/components/paper/Timeline.jsx');
const { default: GpaPlate, SemesterStrip } = await load('/src/components/paper/GpaPlate.jsx');
const { default: WeekPlanner, ChoicesSummary } = await load('/src/components/paper/WeekPlanner.jsx');
const { default: FolderTree } = await load('/src/components/paper/FolderTree.jsx');
const { default: WeeklyCalendar } = await load('/src/components/ui/WeeklyCalendar.jsx');

test('S12 Stamp: every listed status has a tone', () => {
  for (const status of ['Paid', 'Refunded', 'Approved', 'Deferred', 'Cancelled', 'Processing', 'Declined', 'Accepted', 'Returned']) {
    if (!STAMP_TONES[status]) throw new Error(`no tone for ${status}`);
    has(html(h(Stamp, { status })), status);
  }
  has(html(h(Stamp, { status: 'Paid' })), 'stmp');
  has(html(h(Stamp, { status: 'Paid', drop: true })), 'stamp2');
});

test('S12 Receipt: till rows, total and signature row with a stamp', () => {
  const out = html(
    h(TillReceipt, {
      label: 'Extra hours',
      columns: [
        { key: 'c', header: 'Course' },
        { key: 'h', header: 'Hours', align: 'right' }
      ],
      rows: [{ key: 1, c: 'CSEN 601', h: '4 h' }],
      total: { c: 'Total', h: '4 h' },
      sign: { left: { label: 'Approved by', name: 'Salma Nabil' }, right: { label: 'Date', name: '25 Nov 2026' }, stamp: 'Paid' }
    })
  );
  has(out, 'receipt', 'CSEN 601', 'Total', 'rc-sign', 'Approved by', 'Salma Nabil', 'Paid');
});

test('S12 Rolodex: first card, counter and Newer/Older controls', () => {
  const out = html(
    h(Rolodex, {
      label: 'Advisors',
      cards: [
        { tab: 'Now', title: 'Mona Saleh', lines: ['mona@guc.edu.eg'], when: 'Since 1 Oct' },
        { tab: 'Before', title: 'Hany Fawzy', lines: [], when: 'Until 30 Sep' }
      ]
    })
  );
  has(out, 'Mona Saleh', 'Card 1 of 2', 'Newer', 'Older');
  lacks(out, 'Hany Fawzy');
});

test('S12 IndexCard, RequestForm and Timeline', () => {
  has(html(h(IndexCard, { title: 'Advising this term', rows: [['Reason', 'Failed courses']] })), 'icard', 'Failed courses');
  const form = html(
    h(RequestForm, {
      title: 'Removal request',
      rows: [
        ['Course', 'CSEN 601'],
        ['Note', '']
      ],
      sign: { by: 'Mona Saleh', date: '25 Nov' }
    })
  );
  has(form, 'cform', 'CSEN 601', 'Not given', 'Mona Saleh', 'Stamp goes here');
  const tl = html(
    h(Timeline, {
      label: 'Workflow',
      events: [
        { title: 'Draft', when: 'Mon' },
        { title: 'Review', when: 'Now', now: true }
      ]
    })
  );
  has(tl, 'role="list"', 'aria-current="step"', 'Review');
});

test('S12 GpaPlate and semester strip', () => {
  const out = html(
    h(GpaPlate, {
      gpa: 1.7,
      standing: 'Good',
      summary: '7 of 10',
      semesters: [
        { number: 1, state: 'done', hours: 30 },
        { number: 2, state: 'now' },
        { number: 3, state: 'next' }
      ]
    })
  );
  has(out, '1.70', 'Good', 'Semesters 1 to 1 done, 2 now, the rest ahead');
  has(html(h(SemesterStrip, { semesters: [] })), 'pg-sem');
});

test('S12 WeekPlanner and ChoicesSummary (also small)', () => {
  const out = html(
    h(WeekPlanner, { term: 'Winter 2026', days: { Saturday: 'Prefer', Sunday: 'Avoid' }, periods: { '1st': 'Avoid' }, dayOff: 'Thursday', small: true })
  );
  has(out, 'planner sm', 'Saturday: prefer', 'Sunday: avoid', 'Thursday: day off', '1st period: avoid');
  const sum = html(
    h(ChoicesSummary, {
      rows: [
        ['Day off', 'Thursday'],
        ['Note', '']
      ],
      small: true
    })
  );
  has(sum, 'psum sm', 'Thursday');
  lacks(sum, 'Note');
});

test('S12 FolderTree: term limits, over the limit, Not placed and exit folders', () => {
  const folders = [
    {
      key: 't1',
      name: 'Spring 2027',
      kind: 'term',
      limit: 6,
      courses: [
        { id: 'a', code: 'CSEN 601', name: 'Arch', offered: 'Spring', hours: 4 },
        { id: 'b', code: 'DMET 503', name: 'Image', offered: 'Spring', hours: 4 }
      ]
    },
    { key: 't2', name: 'Winter 2027', kind: 'term', limit: 28, courses: [] },
    { key: 'x', name: 'Not placed', kind: 'missing', courses: [{ id: 'c', code: 'HUMA 701', name: 'Research', offered: 'Winter', hours: 2 }] },
    { key: 'e', name: 'Exit exam', kind: 'exit', meta: 'Approved', courses: [{ id: 'd', code: 'MATH 401', name: 'Math', offered: 'Any', hours: 3 }] }
  ];
  const out = html(h(FolderTree, { path: 'C:\\PLANS\\FARAH', folders }));
  has(out, '8 of 6 h · 2 courses · over the limit', 'ft-f over', '2 h · place before you submit', 'ft-f bad', 'ft-f ex', 'Approved · 3 h', '11 hours planned');
  lacks(out, 'Winter 2027', 'Move to…');
  const editing = html(h(FolderTree, { path: 'C:\\PLANS', folders, editable: true }));
  has(editing, 'Winter 2027', 'Move to…', 'Move CSEN 601 to another term');
});

test('S11 WeeklyCalendar compact grid uses short day names and no course names', () => {
  const out = html(
    h(WeeklyCalendar, {
      label: 'Preview',
      compact: true,
      sessions: [
        { key: 1, code: 'CSEN 601', name: 'Computer Architecture', type: 'Lecture', day: 'Sunday', startTime: '08:15', endTime: '09:45', groupNumber: 1 }
      ]
    })
  );
  has(out, 'wk wkt', ' sm', 'Sun', 'CSEN 601', 'Day off', 'Free');
  lacks(out, 'Computer Architecture', 'Sunday<');
});

test('S11 WeeklyCalendar: five period columns, off-period session inside its period, day off spans the row', () => {
  const out = html(
    h(WeeklyCalendar, {
      label: 'Week',
      sessions: [
        { key: 'a', code: 'HUMA 701', type: 'Lab', day: 'Sunday', startTime: '09:00', endTime: '10:30', groupNumber: 2 },
        { key: 'b', code: 'CSEN 601', type: 'Lecture', day: 'Saturday', startTime: '10:00', endTime: '11:30', groupNumber: 1 },
        { key: 'c', code: 'DMET 503', type: 'Lab', day: 'Tuesday', startTime: '11:45', endTime: '15:15', groupNumber: 4 }
      ]
    })
  );
  lacks(out, 'wku-', 'wka-7', 'wkb-8');
  if ((out.match(/role="columnheader"/g) || []).length !== 6) throw new Error('expected 6 column headers');
  const cell = (code) => {
    const m = out.match(new RegExp(`<span class="([^"]*)" role="cell"><span class="wk-s"><b>${code}`));
    if (!m) throw new Error(`no cell for ${code}`);
    return m[1];
  };
  has(cell('HUMA 701'), 'wka-2 wkb-3 wkr-3');
  has(out, '09:00–10:30');
  has(cell('CSEN 601'), 'wka-3 wkb-4 wkr-2');
  has(cell('DMET 503'), 'wka-4 wkb-6 wkr-5');
  has(out, 'off wka-2 wkb-7 wkr-4');
  const sundayFree = out.match(/class="f [^"]*wkr-3"/g) || [];
  if (sundayFree.length !== 4) throw new Error(`Sunday should keep 4 free periods, got ${sundayFree.length}`);
});

await server.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
