/**
 * services/PdfService.js
 *
 * pdfkit wrapper for the two generated documents: processed schedule /
 * transcript (req 49, 56) and payment receipts / deferred-payment
 * confirmations (req 94).
 *
 * Deliverable: export one builder per document for controllers to stream
 * back as a download. A deferred-payment confirmation must never be labelled
 * as a paid receipt (req 94).
 */

const PDFDocument = require("pdfkit");

// Buffer the document before sending headers so PDF errors use the central handler.
function renderDocument(title, subtitle, writeContent) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true, info: { Title: title, Author: "USMS" } });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.font("Helvetica-Bold").fontSize(20).fillColor("#193b50").text(title);
    doc.moveDown(0.4).font("Helvetica").fontSize(10).fillColor("#444444").text(subtitle);
    doc.moveDown(1);
    writeContent(doc);
    const pages = doc.bufferedPageRange();
    for (let i = pages.start; i < pages.start + pages.count; i++) {
      doc.switchToPage(i);
      doc.font("Helvetica").fontSize(8).fillColor("#666666")
        .text(`USMS | Page ${i + 1} of ${pages.count}`, 48, doc.page.height - 32, { lineBreak: false });
    }
    doc.end();
  });
}

function writeBlock(doc, title, lines) {
  if (doc.y > doc.page.height - 140) doc.addPage();
  doc.font("Helvetica-Bold").fontSize(11).fillColor("#193b50").text(title, { width: doc.page.width - 96 });
  doc.moveDown(0.25).font("Helvetica").fontSize(10).fillColor("#222222");
  for (const line of lines) doc.text(line, { width: doc.page.width - 96 });
  doc.moveDown(0.8);
}

function buildTranscriptPdf(data) {
  return renderDocument("Academic transcript", `${data.student.fullName} | Student ID: ${data.student.studentId ?? "Not recorded"} | Academic year: ${data.academicYear}`, (doc) => {
    for (const result of data.results) {
      writeBlock(doc, `${result.course.courseCode} - ${result.course.courseName}`, [
        `Session: ${result.season ?? "Not recorded"}`,
        `Grade: ${result.grade ?? "Not recorded"} | Result: ${result.passed === true ? "Passed" : result.passed === false ? "Not passed" : "Not recorded"}`,
        `Credit hours: ${result.course.creditHours ?? "Not recorded"}`,
      ]);
    }
  });
}

function buildSchedulePdf(data) {
  return renderDocument("Processed schedule", `${data.student.fullName} | Student ID: ${data.student.studentId ?? "Not recorded"}\n${data.term.season} ${data.term.year}${data.groupNumber === null ? "" : ` | Group ${data.groupNumber}`}`, (doc) => {
    if (!data.courses.length) doc.font("Helvetica").fontSize(10).text("No courses recorded in this schedule.");
    for (const entry of data.courses) {
      writeBlock(doc, `${entry.course.courseCode} - ${entry.course.courseName}`, entry.slots.map((slot) =>
        `${slot.type} | Group ${slot.groupNumber ?? "Not recorded"} | ${slot.day ?? "Not recorded"}\n${slot.startTime ?? "Not recorded"} - ${slot.endTime ?? "Not recorded"} | Room: ${slot.room ?? "Not recorded"}`));
    }
  });
}

// TODO: awaiting task 94 — its owner implements receipt/deferred-confirmation builders.
module.exports = { buildTranscriptPdf, buildSchedulePdf };
