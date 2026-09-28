/**
 * services/ScheduleValidationService.js
 *
 * Computes AdvisingStudentSchedule validation issues ON READ (req 79) —
 * missing mandatory courses, missing slots, prerequisites, unpublished
 * offerings, timetable clashes, capacity, credit-hour limits. Never stored.
 *
 * Deliverable: export the function(s) that build this issue list for a
 * schedule. AdvisingSchedulesController uses it for GET /validation-issues
 * and as the gate for ready-for-review (req 80: no blocking issue may
 * remain) and process (req 81).
 */

// TODO: implement the functions this service needs to export.
module.exports = {};
