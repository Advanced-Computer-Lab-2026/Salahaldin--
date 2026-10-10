// Course CSV import (req 128). The same parsing and checks as importCoursesCsv in
// server/controllers/CoursesController.js, so the Administrator sees every problem, row by row, before importing.
// The server checks everything again and imports nothing if any row is wrong.
import {
  COURSE_TYPES,
  MAJORS,
  MAX_CREDIT_HOURS,
  MAX_NAME_LENGTH,
  MIN_CREDIT_HOURS,
  SEASONS,
  SEMESTERS,
  cleanName,
  normalizeCode
} from './courses.js';

export const CSV_COLUMNS = [
  'courseCode',
  'courseName',
  'creditHours',
  'courseType',
  'facultyMajor',
  'recommendedSemester',
  'offeringSeason',
  'prerequisites'
];

// What each column holds, for the help table on the page.
export const COLUMN_HELP = {
  courseCode: 'Like CSEN 102: 2–8 letters, then a 3–4 digit number.',
  courseName: `Required, at most ${MAX_NAME_LENGTH} characters. A name with a comma goes in quotes, as Excel saves it.`,
  creditHours: `A whole number from ${MIN_CREDIT_HOURS} to ${MAX_CREDIT_HOURS}.`,
  courseType: `One of ${COURSE_TYPES.join(', ')}.`,
  facultyMajor: `${MAJORS.join(' and/or ')}, separated by ; (for example CS;DMET).`,
  recommendedSemester: `A whole number from ${SEMESTERS[0]} to ${SEMESTERS[SEMESTERS.length - 1]}.`,
  offeringSeason: `${SEASONS.join(', ')}, separated by ; (for example Winter;Spring).`,
  prerequisites: 'Course codes separated by ; or empty. Each must be in the catalogue or in this file.'
};

export const SAMPLE_CSV = [
  CSV_COLUMNS.join(','),
  'CSEN 102,Introduction to Computer Science,4,Core,CS;DMET,1,Winter,',
  'CSEN 202,Introduction to Computer Programming,4,Core,CS;DMET,2,Spring,CSEN 102'
].join('\n');

// The server accepts JSON bodies up to 2 MB; keep the file well under that.
export const MAX_FILE_BYTES = 1024 * 1024;

function splitCsvRecords(text) {
     const records = [];
     let record = [];
     let field = '';
     let quoted = false;
     let wasQuoted = false;
     const endField = () => {
       record.push(wasQuoted ? field : field.trim());
       field = '';
       wasQuoted = false;
     };
     const endRecord = () => {
       endField();
       if (!(record.length === 1 && record[0] === '')) records.push(record);
       record = [];
     };
     for (let i = 0; i < text.length; i += 1) {
       const ch = text[i];
       if (quoted) {
         if (ch !== '"') field += ch;
         else if (text[i + 1] === '"') {
           field += '"';
           i += 1;
         } else quoted = false;
         continue;
       }
       if (ch === '"' && !wasQuoted && field.trim() === '') {
         quoted = true;
         wasQuoted = true;
         field = '';
       } else if (ch === ',') endField();
       else if (ch === '\n') endRecord();
       else if (!(wasQuoted && /\s/.test(ch))) field += ch;
     }
     if (quoted) return { records, unclosed: true };
     endRecord();
     return { records, unclosed: false };
   }
const splitList = (value) =>
  value === ''
    ? []
    : value
        .split(';')
        .map((v) => v.trim())
        .filter(Boolean);
const toWholeNumber = (value) => (/^\s*\d+\s*$/.test(value) ? Number(value) : NaN);

// One allowed value per item, matched ignoring case; null when any item is unknown.
function pickAllowed(items, allowed) {
  const picked = [];
  for (const item of items) {
    const match = allowed.find((a) => a.toLowerCase() === item.toLowerCase());
    if (!match) return null;
    if (!picked.includes(match)) picked.push(match);
  }
  return picked;
}

// Raw CSV text -> { fileProblems, rows }. Each row: { rowNum, raw: { column: text } } or, when its column count is
// wrong, { rowNum, problems }. Row numbers count course rows only (1 = the first row after the header), like the server.
   export function parseCsv(text) {
     const { records, unclosed } = splitCsvRecords(text.replace(/\r/g, '').replace(/^\uFEFF/, ''));
     if (unclosed) return { fileProblems: ['A quoted value is never closed: check the file for a missing ".'], rows: [] };
     if (records.length === 0) return { fileProblems: ['The file is empty.'], rows: [] };

     const [header, ...dataLines] = records;
     const missing = CSV_COLUMNS.filter((name) => !header.includes(name));
     if (missing.length > 0) {
       return { fileProblems: [`The first row is missing these column names: ${missing.join(', ')}.`], rows: [] };
     }
     if (dataLines.length === 0) return { fileProblems: ['The file has the column names but no course rows.'], rows: [] };

     const rows = dataLines.map((fields, index) => {
       const rowNum = index + 1;
       if (fields.length !== header.length) {
         return {
           rowNum,
           raw: { courseCode: fields[header.indexOf('courseCode')] || '' },
           problems: [`Expected ${header.length} columns, found ${fields.length}. A comma inside a value must be in quotes, for example "Signals, Systems and Control".`]
         };
       }
       return { rowNum, raw: Object.fromEntries(header.map((name, i) => [name, fields[i] ?? ''])), problems: [] };
     });
     return { fileProblems: [], rows };
   }
// The checks of the server's readCourseInput (req 18) for one row. Returns { input, problems }.
function readRow(raw) {
  const problems = [];
  const courseCode = normalizeCode(raw.courseCode);
  if (!courseCode) problems.push('Course code must look like CSEN 102 (2-8 letters, then a 3-4 digit number).');

  const courseName = cleanName(raw.courseName);
  if (!courseName) problems.push('Course name is required.');
  else if (courseName.length > MAX_NAME_LENGTH) problems.push(`Course name must be at most ${MAX_NAME_LENGTH} characters.`);

  const creditHours = toWholeNumber(raw.creditHours);
  if (!(creditHours >= MIN_CREDIT_HOURS && creditHours <= MAX_CREDIT_HOURS)) {
    problems.push(`Credit hours must be a whole number from ${MIN_CREDIT_HOURS} to ${MAX_CREDIT_HOURS}.`);
  }

  const [courseType] = pickAllowed(raw.courseType ? [raw.courseType] : [], COURSE_TYPES) || [];
  if (!courseType) problems.push(`Course type must be one of: ${COURSE_TYPES.join(', ')}.`);

  const facultyMajor = pickAllowed(splitList(raw.facultyMajor), MAJORS);
  if (!facultyMajor || facultyMajor.length === 0) problems.push(`Faculty/major must include at least one of: ${MAJORS.join(', ')}.`);

  const recommendedSemester = toWholeNumber(raw.recommendedSemester);
  if (!SEMESTERS.includes(recommendedSemester)) {
    problems.push(`Recommended semester must be a whole number from ${SEMESTERS[0]} to ${SEMESTERS[SEMESTERS.length - 1]}.`);
  }

  const offeringSeason = pickAllowed(splitList(raw.offeringSeason), SEASONS);
  if (!offeringSeason || offeringSeason.length === 0) problems.push(`Offering season must include at least one of: ${SEASONS.join(', ')}.`);

  const prerequisiteCodes = [];
  for (const item of splitList(raw.prerequisites)) {
    const code = normalizeCode(item);
    if (!code) problems.push(`Prerequisite "${item}" is not a valid course code.`);
    else if (courseCode && code === courseCode) problems.push('A course cannot be its own prerequisite.');
    else if (!prerequisiteCodes.includes(code)) prerequisiteCodes.push(code);
  }

  return {
    input: { courseCode, courseName, creditHours, courseType, facultyMajor, recommendedSemester, offeringSeason, prerequisiteCodes },
    problems
  };
}

// Any prerequisite cycle in the catalogue once the file is imported (a row replaces that course's prerequisites).
// Returns the cycle as course codes, e.g. ["CSEN 301", "CSEN 401", "CSEN 301"], or null. Same check as the server.
function findCycle(graph) {
  const state = new Map();
  const path = [];
  const visit = (code) => {
    if (state.get(code) === 2) return null;
    if (state.get(code) === 1) return [...path.slice(path.indexOf(code)), code];
    state.set(code, 1);
    path.push(code);
    for (const next of graph.get(code) || []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    path.pop();
    state.set(code, 2);
    return null;
  };
  for (const code of graph.keys()) {
    const cycle = visit(code);
    if (cycle) return cycle;
  }
  return null;
}

// Checks every row against the catalogue. Returns { rows: [{ rowNum, raw, input, problems, action }], fileProblems }
// where action is 'New' or 'Update' (the course code is already in the catalogue).
export function checkRows(parsed, catalogue = []) {
  const byCode = new Map(catalogue.map((c) => [String(c.courseCode).toUpperCase(), c]));
  const firstRowOf = new Map();
  const rows = parsed.rows.map((row) => {
    if (row.problems.length > 0) return { ...row, input: null, action: null };
    const { input, problems } = readRow(row.raw);
    if (input.courseCode) {
      if (firstRowOf.has(input.courseCode)) {
        problems.push(`Duplicate course code ${input.courseCode} (first used on row ${firstRowOf.get(input.courseCode)}).`);
      } else {
        firstRowOf.set(input.courseCode, row.rowNum);
      }
    }
    return { ...row, input, problems, action: input.courseCode ? (byCode.has(input.courseCode) ? 'Update' : 'New') : null };
  });

  // Prerequisites must exist in the catalogue or in this file.
  for (const row of rows) {
    for (const code of row.input?.prerequisiteCodes || []) {
      if (!byCode.has(code) && !firstRowOf.has(code))
        row.problems.push(`Prerequisite "${code}" is not in the course catalogue and not in this file.`);
    }
  }

  const fileProblems = [...parsed.fileProblems];
  if (rows.length > 0 && rows.every((row) => row.problems.length === 0)) {
    const graph = new Map();
    for (const c of catalogue)
      graph.set(
        String(c.courseCode).toUpperCase(),
        (c.prerequisites || []).map((p) => String(p.courseCode).toUpperCase())
      );
    for (const row of rows) graph.set(row.input.courseCode, row.input.prerequisiteCodes);
    const cycle = findCycle(graph);
    if (cycle) fileProblems.push(`This file would make the prerequisites go in a circle: ${cycle.join(' → ')}.`);
  }
  return { rows, fileProblems };
}

// The server joins every problem into one message ("Row 1: ... Row 3: ..."); split it back into one line per row.
export const splitServerErrors = (message) =>
  String(message || '')
    .split(/\s(?=Row \d+:)/)
    .map((part) => part.trim())
    .filter(Boolean);
