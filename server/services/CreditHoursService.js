/**
 * services/CreditHoursService.js
 *
 * The 34/30/28/24-hour standard-allowance table, the 25%-less-for-probation
 * rule, and the extra-hours eligibility checks (req 59, 83).
 *
 * From the Requirements sheet: the standard allowance is 34 h for semesters
 * 3-4, 30 h for 5-6, 28 h for 7 and 24 h from 8 onward (the sheet gives no
 * figure for semesters 1-2). Probation (GPA 3.70 or above on the GUC scale)
 * means 25% fewer hours, decimals rounded up, and no extra hours. Otherwise
 * the total may not exceed 34 h. A student not graduating within one year
 * may add at most 3 h above the standard allowance; one graduating within a
 * year may go up to 34 h. For reference, req 83 prices extra hours at EGP
 * 1,000 per repeated-course hour and EGP 800 per new-course hour.
 *
 * Deliverable: export the allowance lookup and the eligibility check so the
 * advising-schedule and extra-hours flows enforce the same numbers.
 *
 * req 59 (done here): standardAllowance(semester) and allowanceFor(student).
 * Team decision taken for the gap in the sheet: semesters 1-2 get 34 h, the
 * same as semesters 3-4 (the first-year curriculum is 32-34 h per semester).
 * TODO req 83: add the extra-hours eligibility check next to these.
 */

const MAX_TOTAL_HOURS = 34;
const PROBATION_GPA = 3.7; // GUC scale: 0.70 is the best grade, so a HIGHER GPA is worse
const PROBATION_CUT = 0.25;

// [first semester, last semester, hours], checked in order.
const STANDARD_ALLOWANCES = [
  [1, 4, 34],
  [5, 6, 30],
  [7, 7, 28],
  [8, Infinity, 24],
];

// Standard credit-hour allowance for a semester number, or null when the semester is unknown.
function standardAllowance(semester) {
  if (!Number.isInteger(semester) || semester < 1) return null;
  const row = STANDARD_ALLOWANCES.find(([from, to]) => semester >= from && semester <= to);
  return row ? row[2] : null;
}

// Probation is decided by the GPA (3.70 or above); the stored standing is the fallback when no GPA is recorded.
function isOnProbation(student) {
  if (Number.isFinite(student?.gpa)) return student.gpa >= PROBATION_GPA;
  return student?.academicStanding === "Probation";
}

/**
 * The system-calculated allowance for one student (req 59). Never stored; always computed on read.
 * Returns { semester, standardHours, onProbation, reductionHours, allowedHours, canIncrease, maxWithExtraHours, rule }.
 * standardHours and allowedHours are null when the student's semester is not recorded.
 */
function allowanceFor(student) {
  const semester = Number.isInteger(student?.currentSemester) ? student.currentSemester : null;
  const standardHours = standardAllowance(semester);
  const onProbation = isOnProbation(student);
  if (standardHours === null) {
    return {
      semester,
      standardHours: null,
      onProbation,
      reductionHours: 0,
      allowedHours: null,
      canIncrease: !onProbation,
      maxWithExtraHours: null,
      rule: "The student's semester is not recorded, so no allowance can be calculated.",
    };
  }
  // 25% less, any decimal rounded UP in the student's favour: 34 -> 25.5 -> 26 hours.
  const allowedHours = onProbation ? Math.ceil(standardHours * (1 - PROBATION_CUT)) : standardHours;
  return {
    semester,
    standardHours,
    onProbation,
    reductionHours: standardHours - allowedHours,
    allowedHours,
    canIncrease: !onProbation,
    maxWithExtraHours: onProbation ? allowedHours : MAX_TOTAL_HOURS,
    rule: onProbation
      ? `Probation (GPA ${PROBATION_GPA.toFixed(2)} or above): 25% less than the standard ${standardHours} hours, rounded up, and no increase.`
      : `Standard allowance for semester ${semester}.`,
  };
}

module.exports = {
  MAX_TOTAL_HOURS,
  PROBATION_GPA,
  STANDARD_ALLOWANCES,
  standardAllowance,
  isOnProbation,
  allowanceFor,
};
