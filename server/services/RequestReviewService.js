/**
 * services/RequestReviewService.js
 *
 * Shared rules for the Coordinator's review lists of advising requests,
 * starting with mandatory-course removal requests (req 65).
 *
 * - person / courseSummary: the fields every review list shows for a
 *   student, an advisor and a course.
 */

// The person fields every review list shows.
const PERSON_FIELDS = "fullName gucEmail studentId role major currentSemester";

function person(user) {
  if (!user || !user._id) return null;
  return {
    id: user._id,
    fullName: user.fullName,
    gucEmail: user.gucEmail,
    ...(user.studentId !== undefined ? { studentId: user.studentId || null } : {}),
    ...(user.major !== undefined ? { major: user.major || null } : {}),
    ...(user.currentSemester !== undefined ? { currentSemester: user.currentSemester ?? null } : {}),
  };
}

function courseSummary(course) {
  if (!course || !course._id) return null;
  return {
    id: course._id,
    courseCode: course.courseCode,
    courseName: course.courseName,
    creditHours: course.creditHours ?? null,
    offeringSeason: course.offeringSeason || [],
  };
}

module.exports = {
  PERSON_FIELDS,
  person,
  courseSummary,
};
