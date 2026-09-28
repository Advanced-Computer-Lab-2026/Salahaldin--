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
 */

// TODO: implement the functions this service needs to export.
module.exports = {};
