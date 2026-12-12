/**
 * services/PdfService.js
 *
 * pdfkit wrapper for the two generated documents: processed schedule /
 * transcript (req 49, 56) and payment receipts / deferred-payment
 * confirmations (req 94), and the exam timetables (exam timetabling, step 7):
 * a student's own exams and the full timetable.
 *
 * Deliverable: export one builder per document for controllers to stream
 * back as a download. A deferred-payment confirmation must never be labelled
 * as a paid receipt (req 94).
 */

const PDFDocument = require("pdfkit");

const C = {
  ink: "#1B1A2E", paper: "#F4EBD3", paper2: "#E8DBB6", paper3: "#FBF6E6", amber: "#F2A93B",
  tomato: "#C2391A", green: "#1F7A46", muted: "#4A4A5E", lec: "#D3E1FF", tut: "#FFE3A6", lab: "#CBEFD7",
  red: "#FFD3C7", hatch: "#E3D6AE", white: "#FFFFFF",
};

const FALLBACK = { px: "Helvetica-Bold", tx: "Helvetica" };
const fontFile = (id) => {
  try {
    return require.resolve(id);
  } catch {
    return null;
  }
};
const FONT_FILES = {
  px: fontFile("@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff"),
  tx: fontFile("@fontsource/vt323/files/vt323-latin-400-normal.woff"),
};
const HAS_FONT = { px: Boolean(FONT_FILES.px), tx: Boolean(FONT_FILES.tx) };

const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const PERIODS = [
  { label: "1st", startTime: "08:15", endTime: "09:45" },
  { label: "2nd", startTime: "10:00", endTime: "11:30" },
  { label: "3rd", startTime: "11:45", endTime: "13:15" },
  { label: "4th", startTime: "13:45", endTime: "15:15" },
  { label: "5th", startTime: "15:45", endTime: "17:15" },
];
const SLOT_STYLE = { Lecture: { fill: C.lec, tag: "LEC" }, Tutorial: { fill: C.tut, tag: "TUT" }, Lab: { fill: C.lab, tag: "LAB" } };
const SEASONS = ["Winter", "Spring", "Summer", "First Makeup", "Second Makeup"];
const RESULT_STYLE = {
  passed: { text: "Passed", fill: C.lab, mark: C.green, shape: "square" },
  failed: { text: "Failed", fill: C.red, mark: C.tomato, shape: "diamond" },
  unattended: { text: "Unattended", fill: C.tut, mark: C.ink, shape: "triangle" },
};

const show = (value) => (value === null || value === undefined || value === "" ? "—" : String(value));
const cairoNow = () => new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
}).format(new Date()).replace(",", "");
const yearLabel = (year) => (Number.isInteger(year) ? `${year}/${String((year + 1) % 100).padStart(2, "0")}` : show(year));

function useFont(doc, key, size) {
  return doc.font(HAS_FONT[key] ? key : FALLBACK[key]).fontSize(HAS_FONT[key] || key !== "px" ? size : size * 1.1);
}

function hardBox(doc, x, y, w, h, fill, { shadow = 0, border = 1.5 } = {}) {
  if (shadow) doc.rect(x + shadow, y + shadow, w, h).fill(C.ink);
  doc.rect(x, y, w, h).fill(fill);
  doc.lineWidth(border).rect(x, y, w, h).stroke(C.ink);
}

function chip(doc, x, y, text, fill, { mark = C.ink, shape = "square", size = 6 } = {}) {
  useFont(doc, "px", size);
  const label = text.toUpperCase();
  const w = doc.widthOfString(label) + (shape ? 18 : 10);
  const h = size + 9;
  doc.rect(x, y, w, h).fill(fill);
  doc.lineWidth(1).rect(x, y, w, h).stroke(C.ink);
  const mx = x + 5;
  const my = y + h / 2;
  if (shape === "square") doc.rect(mx, my - 2.5, 5, 5).fill(mark);
  if (shape === "diamond") doc.polygon([mx + 2.5, my - 3.5], [mx + 6, my], [mx + 2.5, my + 3.5], [mx - 1, my]).fill(mark);
  if (shape === "triangle") doc.polygon([mx + 2.5, my - 3], [mx + 5.5, my + 3], [mx - 0.5, my + 3]).fill(mark);
  doc.fillColor(fill === C.ink ? C.paper : C.ink).text(label, x + (shape ? 13 : 5), y + 5, { lineBreak: false });
  return w;
}

function stripes(doc, x, y, w, h) {
  doc.save().rect(x, y, w, h).clip();
  doc.rect(x, y, w, h).fill(C.paper);
  for (let line = y + 1; line < y + h; line += 4) doc.rect(x, line, w, 1.5).fill(C.ink);
  doc.restore();
}

function windowTitle(doc, x, y, w, title) {
  const h = 22;
  stripes(doc, x, y, w, h);
  useFont(doc, "px", 7);
  const label = title.toUpperCase();
  const lw = doc.widthOfString(label) + 14;
  doc.rect(x + 8, y + 4, lw, h - 8).fill(C.paper);
  doc.fillColor(C.ink).text(label, x + 15, y + 8, { lineBreak: false });
  doc.rect(x + w - 34, y + 4, 26, h - 8).fill(C.paper);
  doc.lineWidth(1).rect(x + w - 30, y + 7, 8, 8).fillAndStroke(C.paper3, C.ink);
  doc.rect(x + w - 19, y + 7, 8, 8).fillAndStroke(C.paper3, C.ink);
  doc.lineWidth(1.5).moveTo(x, y + h).lineTo(x + w, y + h).stroke(C.ink);
  return h;
}

function hatch(doc, x, y, w, h) {
  doc.save().rect(x, y, w, h).clip();
  doc.rect(x, y, w, h).fill(C.paper3);
  doc.lineWidth(1).strokeColor(C.hatch);
  for (let k = -h; k < w; k += 8) doc.moveTo(x + k, y + h).lineTo(x + k + h, y).stroke();
  doc.restore();
}

function header(doc, term) {
  const { width } = doc.page;
  const m = doc.page.margins.left;
  doc.rect(m, 20, width - 2 * m, 30).fill(C.paper);
  doc.lineWidth(1.5).rect(m, 20, width - 2 * m, 30).stroke(C.ink);
  doc.rect(m + 12 + 2, 26 + 2, 16, 16).fill(C.ink);
  doc.rect(m + 12, 26, 16, 16).fill(C.amber);
  doc.lineWidth(1.5).rect(m + 12, 26, 16, 16).stroke(C.ink);
  useFont(doc, "px", 10).fillColor(C.ink).text("CAMPUS/OS", m + 38, 30, { lineBreak: false });
  if (term) {
    useFont(doc, "tx", 16);
    const label = term.toUpperCase();
    doc.fillColor(C.ink).text(label, width - m - 12 - doc.widthOfString(label), 28, { lineBreak: false });
  }
}

function pageHead(doc, y, title, subtitle) {
  const { width } = doc.page;
  const m = doc.page.margins.left;
  useFont(doc, "tx", 15);
  const textWidth = width - 2 * m - 24;
  const sub = doc.heightOfString(subtitle, { width: textWidth });
  const h = 34 + sub;
  hardBox(doc, m, y, width - 2 * m, h, C.paper, { shadow: 3 });
  useFont(doc, "px", 13).fillColor(C.ink).text(title.toUpperCase(), m + 12, y + 10, { lineBreak: false });
  useFont(doc, "tx", 15).fillColor(C.muted).text(subtitle, m + 12, y + 28, { width: textWidth });
  return y + h + 14;
}

function keybar(doc, keys) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const { width, height } = doc.page;
    const m = doc.page.margins.left;
    const y = height - 34;
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.rect(m, y, width - 2 * m, 20).fill(C.ink);
    let x = m + 10;
    for (const [key, value] of [...keys, ["PAGE", `${i + 1} of ${range.count}`]]) {
      useFont(doc, "px", 6);
      const kw = doc.widthOfString(key) + 8;
      doc.rect(x, y + 5, kw, 11).fill(C.amber);
      doc.fillColor(C.ink).text(key, x + 4, y + 8, { lineBreak: false });
      useFont(doc, "tx", 13).fillColor(C.paper).text(value, x + kw + 5, y + 4, { lineBreak: false });
      x += kw + 5 + doc.widthOfString(value) + 16;
    }
    doc.page.margins.bottom = bottom;
  }
}

function renderDocument(title, { layout = "portrait", term, keys = [] }, writeContent) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout, margins: { top: 64, bottom: 48, left: 28, right: 28 }, bufferPages: true, info: { Title: title, Author: "CAMPUS/OS" } });
    for (const [key, file] of Object.entries(FONT_FILES)) if (file) doc.registerFont(key, file);
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("pageAdded", () => header(doc, term));
    header(doc, term);
    writeContent(doc);
    keybar(doc, [...keys, ["PRINTED", cairoNow()]]);
    doc.end();
  });
}

function table(doc, y, columns, rows, { title, rowHeightMin = 22 } = {}) {
  const m = doc.page.margins.left;
  const w = doc.page.width - 2 * m;
  const limit = () => doc.page.height - doc.page.margins.bottom - 10;
  const widths = columns.map((col) => col.width || 0);
  const flex = w - 20 - widths.reduce((a, b) => a + b, 0);
  const flexCount = columns.filter((col) => !col.width).length || 1;
  const colW = columns.map((col) => col.width || flex / flexCount);

  let innerTop = 0;
  const startWindow = (top, continued) => {
    let at = top;
    if (title) {
      doc.rect(m, at, w, 22).fill(C.paper);
      at += windowTitle(doc, m, at, w, continued ? `${title} (continued)` : title);
    }
    doc.rect(m, at, w, 8).fill(C.paper);
    doc.rect(m + 10, at + 8, w - 20, 20).fill(C.ink);
    doc.rect(m, at + 8, 10, 20).fill(C.paper);
    doc.rect(m + w - 10, at + 8, 10, 20).fill(C.paper);
    let x = m + 10;
    useFont(doc, "px", 6).fillColor(C.paper);
    columns.forEach((col, i) => {
      doc.text(col.header.toUpperCase(), x + 6, at + 15, { width: colW[i] - 12, lineBreak: false, align: col.align || "left" });
      x += colW[i];
    });
    innerTop = at + 8;
    return at + 28;
  };

  const frame = (top, bottom) => {
    doc.lineWidth(1.5).rect(m, top, w, bottom - top).stroke(C.ink);
    doc.rect(m + w, top + 4, 4, bottom - top).fill(C.ink);
    doc.rect(m + 4, bottom, w, 4).fill(C.ink);
  };

  let top = y;
  if (top + 80 > limit()) { doc.addPage(); top = doc.page.margins.top; }
  let at = startWindow(top, false);
  for (const row of rows) {
    useFont(doc, "tx", 14);
    const cellText = (col) => (row[col.key] === "" ? "" : show(row[col.key]));
    const heights = columns.map((col, i) => (col.chip ? 15 : doc.heightOfString(cellText(col) || " ", { width: colW[i] - 12 })));
    const h = Math.max(rowHeightMin, Math.max(...heights) + 8);
    if (at + h > limit()) {
      doc.lineWidth(1.5).rect(m + 10, innerTop, w - 20, at - innerTop).stroke(C.ink);
      doc.rect(m, at, w, 8).fill(C.paper);
      frame(top, at + 8);
      doc.addPage();
      top = doc.page.margins.top;
      at = startWindow(top, true);
    }
    doc.rect(m, at, 10, h).fill(C.paper);
    doc.rect(m + w - 10, at, 10, h).fill(C.paper);
    doc.rect(m + 10, at, w - 20, h).fill(row.highlight ? C.paper2 : C.paper3);
    if (at > innerTop + 20) doc.save().lineWidth(0.75).dash(2, { space: 2 }).moveTo(m + 10, at).lineTo(m + w - 10, at).stroke(C.muted).restore();
    let x = m + 10;
    columns.forEach((col, i) => {
      if (col.chip) {
        const style = row[col.key];
        chip(doc, x + 6, at + (h - 15) / 2, style.text, style.fill, { mark: style.mark, shape: style.shape });
      } else {
        useFont(doc, col.pixel ? "px" : "tx", col.pixel ? 7 : 14).fillColor(col.muted ? C.muted : C.ink)
          .text(cellText(col), x + 6, at + (col.pixel ? 9 : 4), { width: colW[i] - 12, align: col.align || "left" });
      }
      x += colW[i];
    });
    at += h;
  }
  if (!rows.length) {
    doc.rect(m + 10, at, w - 20, 30).fill(C.paper3);
    useFont(doc, "tx", 14).fillColor(C.muted).text("Nothing recorded.", m + 16, at + 8);
    at += 30;
  }
  doc.rect(m, at, w, 10).fill(C.paper);
  doc.lineWidth(1.5).rect(m + 10, innerTop, w - 20, at - innerTop).stroke(C.ink);
  frame(top, at + 10);
  return at + 24;
}

function legend(doc, x, y) {
  let at = x;
  at += chip(doc, at, y, "Lecture", C.lec) + 6;
  at += chip(doc, at, y, "Tutorial", C.tut) + 6;
  chip(doc, at, y, "Lab", C.lab);
}

function calendar(doc, y, sessions) {
  const m = doc.page.margins.left;
  const w = doc.page.width - 2 * m;
  const timeW = 62;
  const dayW = (w - timeW) / DAYS.length;
  const headH = 30;
  const rowH = 58;
  const periodOf = (s) => PERIODS.findIndex((p) => p.startTime === s.startTime);
  const isOff = (day) => !sessions.some((s) => s.day === day);

  doc.rect(m + 4, y + 4, w, headH + rowH * PERIODS.length).fill(C.ink);
  doc.rect(m, y, w, headH + rowH * PERIODS.length).fill(C.ink);

  const cell = (cx, cy, cw, ch, fill) => doc.rect(cx + 0.75, cy + 0.75, cw - 1.5, ch - 1.5).fill(fill);
  cell(m, y, timeW, headH, C.paper2);
  useFont(doc, "px", 6).fillColor(C.ink).text("TIME", m, y + 12, { width: timeW, align: "center", lineBreak: false });
  DAYS.forEach((day, d) => {
    const x = m + timeW + d * dayW;
    cell(x, y, dayW, headH, C.paper2);
    useFont(doc, "px", 6).fillColor(C.ink).text(day.toUpperCase(), x, y + (isOff(day) ? 5 : 12), { width: dayW, align: "center", lineBreak: false });
    if (isOff(day)) {
      useFont(doc, "px", 5);
      const cw = doc.widthOfString("DAY OFF") + 10;
      chip(doc, x + (dayW - cw) / 2, y + 14, "Day off", C.tut, { shape: null, size: 5 });
    }
  });

  PERIODS.forEach((period, p) => {
    const ry = y + headH + p * rowH;
    cell(m, ry, timeW, rowH, C.paper2);
    useFont(doc, "px", 7).fillColor(C.ink).text(period.label.toUpperCase(), m, ry + 16, { width: timeW, align: "center", lineBreak: false });
    useFont(doc, "tx", 13).text(`${period.startTime}–${period.endTime}`, m, ry + 28, { width: timeW, align: "center", lineBreak: false });
    DAYS.forEach((day, d) => {
      const x = m + timeW + d * dayW;
      if (isOff(day)) {
        doc.save().rect(x + 0.75, ry + 0.75, dayW - 1.5, rowH - 1.5).clip();
        hatch(doc, x, ry, dayW, rowH);
        doc.restore();
      } else {
        cell(x, ry, dayW, rowH, C.paper3);
      }
      const all = sessions.filter((s) => s.day === day && periodOf(s) === p);
      const here = all.length > 2 ? [{ type: "Clash", code: `${all.length} sessions`, many: true }] : all;
      const bh = (rowH - 10 - (here.length - 1) * 4) / Math.max(here.length, 1);
      here.forEach((s, i) => {
        const style = SLOT_STYLE[s.type] || { fill: C.paper3, tag: show(s.type).slice(0, 3).toUpperCase() };
        const bx = x + 4;
        const by = ry + 4 + i * (bh + 4);
        const bw = dayW - 11;
        const clash = here.length > 1 || s.many;
        hardBox(doc, bx, by, bw, bh, clash ? C.red : style.fill, { shadow: 2, border: 1.5 });
        if (clash) doc.lineWidth(1.5).rect(bx, by, bw, bh).stroke(C.tomato);
        useFont(doc, "px", 5);
        const tag = s.many ? "CLASH" : clash ? `${style.tag} · CLASH` : style.tag;
        const tw = doc.widthOfString(tag) + 6;
        doc.rect(bx + 4, by + 4, tw, 9).fill(C.ink);
        doc.fillColor(C.paper).text(tag, bx + 7, by + 6.5, { lineBreak: false });
        if (bh < 30) {
          useFont(doc, "px", 6).fillColor(C.ink);
          doc.text(show(s.code), bx + tw + 8, by + 6, { width: bw - tw - 12, height: doc.currentLineHeight(), ellipsis: true });
          return;
        }
        useFont(doc, "px", 7).fillColor(C.ink);
        doc.text(show(s.code), bx + 4, by + 17, { width: bw - 8, height: doc.currentLineHeight(), ellipsis: true });
        if (s.many) return;
        const where = `${s.type === "Lecture" ? `Group ${show(s.groupNumber)}` : `${s.type} ${show(s.groupNumber)}`}${s.room ? ` · ${s.room}` : ""}`;
        useFont(doc, "tx", 13);
        doc.text(where, bx + 4, by + 27, { width: bw - 8, height: doc.currentLineHeight(), ellipsis: true });
      });
    });
  });

  let bottom = y + headH + rowH * PERIODS.length + 4;
  const outside = sessions.filter((s) => !DAYS.includes(s.day) || periodOf(s) === -1);
  if (outside.length) {
    const text = `Outside the usual periods: ${outside.map((s) => `${show(s.code)} ${show(s.type).toLowerCase()} ${show(s.groupNumber)} (${show(s.day)} ${show(s.startTime)}–${show(s.endTime)})`).join(", ")}`;
    const room = doc.page.height - doc.page.margins.bottom - bottom - 14;
    useFont(doc, "tx", 14).fillColor(C.muted).text(text, m, bottom + 10, { width: w, height: room, ellipsis: true });
    bottom = Math.min(doc.y, doc.page.height - doc.page.margins.bottom);
  }
  return bottom + 18;
}

function factsLine(parts) {
  return parts.filter(Boolean).join("  ·  ");
}

function buildTranscriptPdf(data) {
  const student = data.student || {};
  const label = yearLabel(data.academicYear);
  const rows = (data.results || []).map((entry) => {
    const course = entry.course || {};
    const result = entry.passed === true ? "passed" : entry.grade === "FA" ? "unattended" : "failed";
    return {
      season: entry.season || "Other", code: course.courseCode, name: course.courseName,
      hours: Number.isFinite(course.creditHours) ? course.creditHours : null, grade: entry.grade, result,
    };
  });
  const passed = rows.filter((row) => row.result === "passed");
  const failed = rows.filter((row) => row.result === "failed").length;
  const unattended = rows.filter((row) => row.result === "unattended").length;
  const seasons = [...SEASONS, ...new Set(rows.map((row) => row.season).filter((season) => !SEASONS.includes(season)))];

  return renderDocument("Academic transcript", {
    term: `Transcript ${label}`,
    keys: [["STUDENT", show(student.studentId)], ["YEAR", label]],
  }, (doc) => {
    const m = doc.page.margins.left;
    const w = doc.page.width - 2 * m;
    let y = pageHead(doc, doc.page.margins.top, "Academic transcript",
      factsLine([show(student.fullName), `Student ID ${show(student.studentId)}`, student.major && `Major ${student.major}`,
        Number.isFinite(student.gpa) && `GPA ${student.gpa.toFixed(2)}`, `Academic year ${label}`]));

    const kpis = [
      ["Academic year", label, seasons.filter((s) => rows.some((row) => row.season === s)).join(" · ")],
      ["Results", rows.length, "Courses and makeups this year"],
      ["Credit hours passed", passed.reduce((sum, row) => sum + (row.hours || 0), 0), `${passed.length} of ${rows.length} results passed`],
      ["Not passed", failed + unattended, `${failed} failed · ${unattended} unattended`],
    ];
    const kw = (w - 3 * 10) / 4;
    kpis.forEach(([title, value, note], i) => {
      const x = m + i * (kw + 10);
      hardBox(doc, x, y, kw, 74, C.paper3, { shadow: 3 });
      useFont(doc, "px", 5).fillColor(C.ink);
      doc.text(title.toUpperCase(), x + 8, y + 9, { width: kw - 16, height: doc.currentLineHeight(), ellipsis: true });
      useFont(doc, "px", 15).text(show(value), x + 8, y + 22, { width: kw - 16, lineBreak: false });
      useFont(doc, "tx", 12).fillColor(C.muted).text(note, x + 8, y + 44, { width: kw - 16, height: 24, ellipsis: true });
    });
    y += 74 + 20;

    for (const season of seasons) {
      const sectionRows = rows.filter((row) => row.season === season);
      if (!sectionRows.length) continue;
      y = table(doc, y, [
        { key: "code", header: "Code", width: 76, pixel: true },
        { key: "name", header: "Course" },
        { key: "hours", header: "Hours", width: 56, align: "center" },
        { key: "grade", header: "Grade", width: 60, align: "center", pixel: true },
        { key: "style", header: "Result", width: 112, chip: true },
      ], sectionRows.map((row) => ({ ...row, style: RESULT_STYLE[row.result] })), { title: `${season} ${label}` });
    }
    if (!rows.length) table(doc, y, [{ key: "name", header: "Course" }], [], { title: `Results ${label}` });
  });
}

function buildSchedulePdf(data) {
  const student = data.student || {};
  const term = `${show(data.term?.season)} ${show(data.term?.year)}`;
  const courses = data.courses || [];
  const sessions = courses.flatMap((entry) => entry.slots.map((slot) => ({ ...slot, code: entry.course?.courseCode })));
  const totalHours = courses.reduce((sum, entry) => sum + (Number.isFinite(entry.course?.creditHours) ? entry.course.creditHours : 0), 0);
  const status = show(data.status);

  return renderDocument("Weekly schedule", {
    layout: "landscape",
    term,
    keys: [["STATUS", status], ["TERM", term], ["HOURS", `${totalHours} credit hours`]],
  }, (doc) => {
    const m = doc.page.margins.left;
    let y = pageHead(doc, doc.page.margins.top, "My schedule",
      factsLine([show(student.fullName), `Student ID ${show(student.studentId)}`, term, data.groupNumber === null || data.groupNumber === undefined ? null : `Group ${data.groupNumber}`, `${courses.length} courses · ${totalHours} credit hours`]));
    legend(doc, m, y);
    y = calendar(doc, y + 24, sessions);

    doc.addPage();
    const rows = courses.map((entry) => ({
      code: entry.course?.courseCode,
      name: entry.course?.courseName,
      sessions: entry.slots.map((slot) => `${(SLOT_STYLE[slot.type]?.tag) || show(slot.type)} ${show(slot.groupNumber)}: ${show(slot.day)} ${show(slot.startTime)}–${show(slot.endTime)}${slot.room ? `, ${slot.room}` : ""}`).join("\n"),
      hours: entry.course?.creditHours,
    }));
    rows.push({ code: "", name: "Total registered credit hours", sessions: "", hours: totalHours, highlight: true });
    table(doc, doc.page.margins.top, [
      { key: "code", header: "Code", width: 90, pixel: true },
      { key: "name", header: "Course", width: 230 },
      { key: "sessions", header: "Lecture, tutorial and lab", muted: false },
      { key: "hours", header: "Credit hours", width: 100, align: "center" },
    ], rows, { title: "Registered courses" });
  });
}

// --- Helpers shared by the history (req 126) and financial-records (req 127) exports ---

// The pixel and the terminal font (and the Helvetica fallback) only draw Latin text, so anything else would silently
// disappear from the PDF. Show a "?" instead, so a missing character is visible, and fold line breaks into spaces so a
// free-text value cannot stretch a table row. Quotes, dashes and the ellipsis are in the Latin set of both fonts.
const DRAWABLE = /[^ -~ -ÿ–—‘’“”…]/g;
const printable = (text) => String(text ?? "").replace(/\s+/g, " ").trim().replace(DRAWABLE, "?");

// "2026-09-27 13:00:00" in Cairo time, the same zone the Cairo-day filters use.
function cairoStamp(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(date));
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
}

// --- Schedule activity history (req 126) ---

const ACTION_STYLE = {
  Processed: { text: "Processed", fill: C.lab, mark: C.green, shape: "square" },
  Reopened: { text: "Reopened", fill: C.lec, mark: C.ink, shape: "diamond" },
};
const MAX_REASON_CHARS = 300;

/**
 * The schedule activity history as a PDF (req 126), landscape, in the same style as the other documents.
 * data: {
 *   student: { studentId, fullName } | null     the one student the export is for (their column is left out), or null for all
 *   filters: { action, from, to, search }       what was applied, as text (each may be undefined); written under the title
 *   entries: [{ student: { studentId, fullName } | null, action, scheduleVersion,
 *               performedBy: { fullName, gucEmail, role } | null, reopeningReason, date }]   in the order to print
 * }
 */
function buildActivityHistoryPdf(data) {
  const one = data.student || null;
  const filters = data.filters || {};
  const entries = data.entries || [];
  const processed = entries.filter((entry) => entry.action === "Processed").length;
  const reopened = entries.filter((entry) => entry.action === "Reopened").length;

  const rows = entries.map((entry) => ({
    student: entry.student ? `${printable(entry.student.studentId)}\n${printable(entry.student.fullName)}` : "Unknown student",
    style: ACTION_STYLE[entry.action] || { text: printable(entry.action) || "Unknown", fill: C.paper2, mark: C.ink, shape: "square" },
    version: Number.isFinite(entry.scheduleVersion) ? entry.scheduleVersion : null,
    staff: entry.performedBy
      ? [printable(entry.performedBy.fullName), printable(entry.performedBy.gucEmail), printable(entry.performedBy.role)].filter(Boolean).join("\n")
      : "Unknown staff member",
    when: entry.date ? cairoStamp(entry.date) : null,
    reason: entry.action === "Reopened"
      ? (printable(entry.reopeningReason).slice(0, MAX_REASON_CHARS) + (printable(entry.reopeningReason).length > MAX_REASON_CHARS ? "…" : "")) || "No reason recorded"
      : null,
  }));

  const facts = factsLine([
    one && `${printable(one.fullName)} (${printable(one.studentId)})`,
    filters.action && `Action ${printable(filters.action)}`,
    filters.from && `From ${printable(filters.from)}`,
    filters.to && `To ${printable(filters.to)}`,
    filters.search && `Search "${printable(filters.search)}"`,
    `${entries.length} ${entries.length === 1 ? "entry" : "entries"} · ${processed} processed · ${reopened} reopened`,
    "times in Cairo",
  ]);

  return renderDocument("Schedule activity history", {
    layout: "landscape",
    term: "Schedule history",
    keys: [["ENTRIES", String(entries.length)], ["PROCESSED", String(processed)], ["REOPENED", String(reopened)]],
  }, (doc) => {
    const y = pageHead(doc, doc.page.margins.top, "Schedule activity history", facts);
    table(doc, y, [
      ...(one ? [] : [{ key: "student", header: "Student", width: 130 }]),
      { key: "style", header: "Action", width: 96, chip: true },
      { key: "version", header: "Version", width: 64, align: "center" },
      { key: "staff", header: "Done by", width: 190 },
      { key: "when", header: "Date (Cairo)", width: 130 },
      { key: "reason", header: "Reopening reason" },
    ], rows, { title: one ? "History of this student" : "Processing and reopening" });
  });
}

// --- Extra-hours financial records (req 127) ---

// "EGP 1,200" (two decimals only when the amount has them); "—" when the record has no amount.
const money = (amount) => (Number.isFinite(amount)
  ? `EGP ${new Intl.NumberFormat("en-US", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }).format(amount)}`
  : "—");

// One chip per settlement status (ExtraHoursSettlement.status).
const SETTLEMENT_STATUS_STYLE = {
  Paid: { text: "Paid", fill: C.lab, mark: C.green, shape: "square" },
  Deferred: { text: "Deferred", fill: C.tut, mark: C.ink, shape: "triangle" },
  Pending: { text: "Pending", fill: C.white, mark: C.muted, shape: "triangle" },
  Refunded: { text: "Refunded", fill: C.lec, mark: C.ink, shape: "diamond" },
  Failed: { text: "Failed", fill: C.red, mark: C.tomato, shape: "diamond" },
  Cancelled: { text: "Cancelled", fill: C.paper2, mark: C.muted, shape: "square" },
};

/**
 * The extra-hours financial records as a PDF (req 127), landscape, in the same style as the other documents.
 * data: {
 *   filters: { dateFrom, dateTo, settlementOption, status, studentId, requestId, reference }   what was applied, as text
 *            (each may be empty); written under the title, so the file says which records it holds
 *   records: [{ student: { studentId, fullName } | null, requestId, amount, settlementOption, method, status,
 *               transactionReference, deferredChargeReference, installmentLabel, createdAt, reversedAt }]   in the order to print
 *   totals:  [{ status, count, amount }]    per status, from FinancialRecordService.statusTotals (no grand total)
 * }
 */
function buildFinancialRecordsPdf(data) {
  const filters = data.filters || {};
  const records = data.records || [];
  const totals = data.totals || [];

  const rows = records.map((record) => ({
    when: record.createdAt
      ? [cairoStamp(record.createdAt), record.reversedAt ? `Reversed\n${cairoStamp(record.reversedAt)}` : null].filter(Boolean).join("\n")
      : null,
    student: record.student ? `${printable(record.student.studentId)}\n${printable(record.student.fullName)}` : "Unknown student",
    request: record.requestId ? String(record.requestId) : null,
    amount: money(record.amount),
    option: record.settlementOption ? [printable(record.settlementOption), printable(record.method)].filter(Boolean).join("\n") : null,
    reference: [printable(record.transactionReference || record.deferredChargeReference), printable(record.installmentLabel)].filter(Boolean).join("\n") || null,
    style: SETTLEMENT_STATUS_STYLE[record.status] || { text: printable(record.status) || "Unknown", fill: C.paper2, mark: C.ink, shape: "square" },
  }));

  const applied = [
    filters.dateFrom && `From ${printable(filters.dateFrom)}`,
    filters.dateTo && `To ${printable(filters.dateTo)}`,
    filters.settlementOption && `Option ${printable(filters.settlementOption)}`,
    filters.status && `Status ${printable(filters.status)}`,
    filters.studentId && `Student ${printable(filters.studentId)}`,
    filters.requestId && `Request ${printable(filters.requestId)}`,
    filters.reference && `Reference ${printable(filters.reference)}`,
  ];
  const subtitle = [
    factsLine([...applied, `${records.length} ${records.length === 1 ? "record" : "records"}`, "times in Cairo"]),
    totals.length ? totals.map((entry) => `${entry.status} ${money(entry.amount)} (${entry.count})`).join("  ·  ") : null,
  ].filter(Boolean).join("\n");

  return renderDocument("Extra-hours financial records", {
    layout: "landscape",
    term: "Financial records",
    keys: [["RECORDS", String(records.length)]],
  }, (doc) => {
    const y = pageHead(doc, doc.page.margins.top, "Extra-hours financial records", subtitle);
    table(doc, y, [
      { key: "when", header: "Date (Cairo)", width: 130 },
      { key: "student", header: "Student" },
      { key: "request", header: "Request", width: 150 },
      { key: "amount", header: "Amount", width: 88, align: "right" },
      { key: "option", header: "Settlement", width: 112 },
      { key: "reference", header: "Reference", width: 104 },
      { key: "style", header: "Status", width: 84, chip: true },
    ], rows, { title: "Payment attempts and deferred charges" });
  });
}

// Req 94: these headings are deliberately distinct; deferral never claims payment occurred.
function buildExtraHoursReceiptPdf({ kind, requestId, student, settlement }) {
  const deferred = settlement.method === "Deferred";
  return renderDocument(kind, { term: "Extra hours", keys: [["STATUS", deferred ? "DEFERRED" : "PAID"]] }, doc => {
    const subtitle = [student.fullName, student.studentId, "Request " + requestId].filter(Boolean).join(" / ");
    const y = pageHead(doc, doc.page.margins.top, kind, subtitle);
    const rows = [
      { label: deferred ? "Amount due (EGP)" : "Amount paid (EGP)", value: String(settlement.amount) },
      { label: deferred ? "Installment" : "Payment method", value: deferred ? settlement.installmentLabel : settlement.method },
      { label: deferred ? "Deferred charge reference" : "Transaction reference", value: deferred ? settlement.deferredChargeReference : settlement.transactionReference },
      { label: deferred ? "Confirmation date" : "Payment date", value: cairoStamp(settlement.createdAt) },
    ];
    table(doc, y, [{ key: "label", header: "Detail", width: 175 }, { key: "value", header: "Recorded value" }], rows, { title: deferred ? "Outstanding charge - no payment received" : "Successful payment" });
  });
}
// --- Exam timetabling (Sprint 3, req TBD (exams), step 7) ---

// "Sunday 17 Jan 2027" for a "2027-01-17" day key.
const examDayText = (key) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "short", year: "numeric" })
  .format(new Date(`${key}T00:00:00.000Z`)).replace(",", "");
const timeRange = (start, end) => (start && end ? `${start}–${end}` : show(start));
const roomCodes = (rooms) => (rooms || []).map((r) => (typeof r === "string" ? r : r.room?.code)).filter(Boolean).join(", ");
const courseText = (course) => printable(`${show(course?.courseCode)} ${course?.courseName || ""}`);

// A student's exams of a published timetable (ExamScheduleService.forStudent's result): one row per exam, by date
// then time, flagged rows shaded. A final with a second-chance midterm says when it is, under its label.
function buildExamSchedulePdf(data) {
  const student = data.student || {};
  const period = data.period || {};
  const term = data.academicTerm?.label || "";
  const exams = data.exams || [];
  const finals = exams.length;
  return renderDocument("Exam schedule", {
    layout: "landscape",
    term: `${term} ${show(period.kind)}`,
    keys: [["STUDENT", show(student.studentId)], ["PERIOD", `${term} ${show(period.kind)}`], ["VERSION", `V${period.revision ?? 0}`]],
  }, (doc) => {
    const counts = exams.length
      ? `${finals} ${finals === 1 ? "exam" : "exams"}`
      : "No exams in this timetable";
    const y = pageHead(doc, doc.page.margins.top, `My ${String(period.kind || "").toLowerCase()} exams`,
      factsLine([printable(student.fullName), `Student ID ${show(student.studentId)}`, `${term} ${show(period.kind)} period ${show(period.startDate)} to ${show(period.endDate)}`, counts]));
    const rows = exams.map((r) => {
      const notes = [r.flags?.clash && "Clash: another sitting at this time", r.flags?.overloadDay && "More exams this day than allowed"].filter(Boolean);
      const secondChance = r.secondChance ? `Missed the midterm? Second chance ${timeRange(r.secondChance.startTime, r.secondChance.endTime)}` : null;
      return {
        date: examDayText(r.date),
        time: timeRange(r.startTime, r.endTime),
        course: courseText(r.course),
        type: [r.label, secondChance, ...notes].filter(Boolean).join("\n"),
        rooms: roomCodes(r.rooms) || "To be announced",
        highlight: notes.length > 0,
      };
    });
    table(doc, y, [
      { key: "date", header: "Date", width: 150 },
      { key: "time", header: "Time", width: 100 },
      { key: "course", header: "Course" },
      { key: "type", header: "Exam", width: 170 },
      { key: "rooms", header: "Rooms", width: 110 },
    ], rows, { title: `${term} ${show(period.kind)} exams` });
  });
}

// The full timetable (ExamTimetableService.buildTimetable's result, plus the major/semester filter used): one page per
// exam day with a row per exam in each session ("MET Computer Science 7th Semester - <course name> <code>", one line per
// group), holidays as labelled pages, then the courses that are not in the timetable. The footer shows the version.
function buildExamTimetablePdf(data) {
  const period = data.period || {};
  const filter = data.filter || {};
  const term = period.academicTerm?.label || "";
  const title = `${term} ${show(period.kind)} exams`;
  const version = period.status === "Published" ? `V${period.revision ?? 0}` : "Not published";
  const filterText = filter.major || filter.semester ? `Only ${[filter.major, filter.semester && `semester ${filter.semester}`].filter(Boolean).join(", ")}` : null;
  const wanted = (g) => (!filter.major || g.major === filter.major) && (!filter.semester || g.semester === filter.semester);
  const examLines = (item) => {
    const course = printable(`${item.course?.courseName || ""} ${show(item.course?.courseCode)}`.trim());
    const groups = (item.groups || []).filter(wanted);
    return groups.length ? groups.map((g) => `${g.label} - ${course}`).join("\n") : course;
  };
  const groupText = (item) => (item.groups || []).map((g) => g.label).join("\n") || "—";

  return renderDocument(`${show(period.kind)} exam timetable`, {
    layout: "landscape",
    term: `${term} ${show(period.kind)}`,
    keys: [["VERSION", version], ["PREPARED BY", "Scheduling Department"]],
  }, (doc) => {
    const top = doc.page.margins.top;
    (data.days || []).forEach((day, i) => {
      if (i > 0) doc.addPage();
      const heading = examDayText(day.date);
      if (day.holiday) {
        pageHead(doc, top, heading, `Holiday: ${printable(day.holiday)}. No exams.`);
        return;
      }
      const count = day.sessions.reduce((n, s) => n + s.items.filter((item) => item.type === "Exam").length, 0);
      const y = pageHead(doc, top, heading, factsLine([title, count === 1 ? "1 exam" : `${count} exams`, filterText]));
      const rows = [];
      day.sessions.forEach((s, si) => {
        const def = (period.sessions || [])[s.session] || {};
        // The session's seat line sits under its time, so the course column gets the width and each group fits a line.
        const time = `${timeRange(def.startTime, def.endTime)}\n${printable(def.label)}\n${s.seatsUsed} / ${s.seatsAvailable} seats`;
        const shade = si % 2 === 1;
        if (!s.items.length) rows.push({ time, exam: "No exams", students: "", rooms: "", highlight: shade });
        s.items.forEach((item, k) => rows.push({
          time: k === 0 ? time : "",
          exam: examLines(item),
          students: item.studentCount,
          rooms: roomCodes(item.rooms) || "—",
          highlight: shade,
        }));
      });
      table(doc, y, [
        { key: "time", header: "Session", width: 130 },
        { key: "exam", header: "Group - course" },
        { key: "students", header: "Students", width: 70, align: "center" },
        { key: "rooms", header: "Rooms", width: 110 },
      ], rows, { title });
    });

    const unplaced = data.unplaced || [];
    const noExam = data.noExam || [];
    if (!unplaced.length && !noExam.length) return;
    doc.addPage();
    let y = pageHead(doc, top, "Not in the timetable", factsLine([title, `${unplaced.length} unplaced`, `${noExam.length} with no exam`, filterText]));
    if (unplaced.length) {
      y = table(doc, y, [
        { key: "course", header: "Course", width: 260 },
        { key: "groups", header: "Groups" },
        { key: "students", header: "Students", width: 76, align: "center" },
        { key: "reason", header: "Why", width: 220 },
      ], unplaced.map((item) => ({ course: courseText(item.course), groups: groupText(item), students: item.studentCount, reason: printable(item.unplacedReason) || "—" })), { title: "Unplaced" });
    }
    if (noExam.length) {
      table(doc, y, [{ key: "course", header: "Course", width: 300 }, { key: "groups", header: "Groups" }],
        noExam.map((item) => ({ course: courseText(item.course), groups: groupText(item) })), { title: "No exam" });
    }
  });
}

module.exports = { buildExtraHoursReceiptPdf, buildTranscriptPdf, buildSchedulePdf, buildActivityHistoryPdf, buildFinancialRecordsPdf, buildExamSchedulePdf, buildExamTimetablePdf };
