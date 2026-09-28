/**
 * seed/seed.js
 *
 * Populates MongoDB with the data the evaluations need (npm run seed). The
 * course brief forbids editing the database during an evaluation, and the
 * app has no sign-up or grade entry, so anything the UI can't create has to
 * come from here.
 *
 * Required by the Requirements sheet's "Evaluation DB" tab:
 *   - 10 advising students: studentId, fullName, gpa, faculty = MET,
 *     major = CS | DMET, academicStanding (Probation | Good Academic
 *     Standing), studyGroup (semester), enrollment status (active/inactive)
 *   - all CS and DMET courses ("MET and DMET Curriculum" tab)
 *   - 10 electives
 *   - 5 advisors, 1 coordinator, 1 administrator
 * Added when the skeleton was generated, because the app can't create them:
 *   - Normal Students (req 30-34, 49 need them; there is no sign-up)
 *   - TranscriptEntry rows (completed courses + grades) for the advising
 *     students (req 54-56, 61)
 *   - at least one Advisor-role user with inAdvisingSystem: false, so
 *     req 11 (add an advisor by GUC email) can be demonstrated
 *
 * Notes from the sheet: staff emails end in @guc.edu.eg and student emails
 * in @student.guc.edu.eg (req 1). Student IDs look like 64-12345 (req 50;
 * the sheet writes the pattern as "XX-XXXX" but its example has five
 * digits). The curriculum tab only lists "Elective I/II" with xxxx codes, so
 * the team has to choose the 10 electives' codes and names.
 *
 * Deliverable: an idempotent script (wipe/upsert, safe to run more than
 * once) that uses the real Mongoose models, not mongoimport, so seed data
 * always respects the schema.
 */

const { connectDB } = require("../config/db");

async function seed() {
  // TODO: implement — connect, wipe/upsert everything listed above through the models, disconnect.
}

seed();
