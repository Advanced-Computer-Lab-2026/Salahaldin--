# BE5 Backend — Sprint 1 Users and Advisor Workflows

This document explains BE5's backend work for requirements 11, 12, 14, 15, 50, 51, 52, and 53.

## Scope and safety

The implementation is backend-only. It changes the users resource, its advisor-directory helper service, the shared Postman collection, and this README. It does not change `client/`, the local `.env`, or the database seed data.

The API uses session authentication and role authorization. Successful responses use:

```json
{
  "success": true,
  "data": {},
  "error": null
}
```

Errors are thrown by controllers and converted by the shared error middleware. Passwords and OTP fields are never selected for directory/profile responses.

## Endpoint map

| Requirement | Method | Endpoint | Required role |
|---:|---|---|---|
| 11 | `GET` | `/api/users/advisors/lookup?email=...` | Coordinator |
| 11 | `POST` | `/api/users/advisors` | Coordinator |
| 12 | `DELETE` | `/api/users/advisors/:id` | Coordinator |
| 14 | `PATCH` | `/api/users/:studentId/advisor` | Coordinator |
| 15 | `GET` | `/api/users/me` | Advising Student session |
| 50–52 | `GET` | `/api/users/advisors/students` | Advisor |
| 53 | `GET` | `/api/users/:id` | Advisor, Coordinator, or Administrator; an Advisor may open Advising Students only |

Literal paths such as `/advisors/students` are declared before `/:id` so Express does not interpret them as IDs.

## Requirement 11 — Add an Advisor

`findAdvisorByEmail` is the shared validator for lookup and add. It trims and lowercases the value, requires a `@guc.edu.eg` address, confirms the account exists, and confirms the role is exactly `Advisor`.

`lookupAdvisor` returns the advisor's ID, full name, email, `inAdvisingSystem`, and `isActive` without changing the database. It supports the UI step that displays the full name before confirmation.

`addAdvisor` repeats validation on the mutation request, rejects deactivated accounts and duplicate membership, sets `inAdvisingSystem` to `true`, saves the User, and calls `EmailService.sendAdvisorAddedEmail`. The email service is non-blocking: a missing SMTP configuration or send failure does not undo the database state change.

## Requirement 12 — Remove an Advisor

`removeAdvisor` validates the MongoDB ID and finds an `Advisor`. It rejects an unknown advisor and an advisor who is already outside the advising system.

Removal sets only:

```js
advisor.inAdvisingSystem = false;
```

It does not delete the User, current academic data, schedule data, request data, or history. The existing `sendAdvisorRemovedEmail` service is called after the save. The response returns the safe advisor identity and the new membership state.

This implementation intentionally does not automatically reassign students. Assignment and reassignment are handled explicitly by requirement 14 so historical relationships are not silently destroyed.

## Requirement 14 — Assign or reassign an Advisor

`assignAdvisor` accepts:

```json
{
  "advisorId": "<Advisor MongoDB id>"
}
```

It validates the student and advisor IDs, confirms the student has role `AdvisingStudent`, and confirms the selected Advisor is active and currently in the advising system.

If the selected Advisor is already assigned, the request returns a conflict. For a new assignment or reassignment, the method:

1. closes the currently open history entry by setting `unassignedAt`;
2. appends a new `{ advisor, assignedAt }` history entry;
3. updates `assignedAdvisor`;
4. saves the student document;
5. returns the current assignment and the preserved history.

The method does not modify schedules, requests, graduation plans, or other academic records.

## Requirement 15 — Advising Student views assigned Advisor

The existing `/api/users/me` profile method populates `assignedAdvisor` for a logged-in student and uses the safe projection:

```json
{
  "assignedAdvisor": {
    "id": "...",
    "fullName": "...",
    "gucEmail": "..."
  }
}
```

For an unassigned student, the value is `null`. The response excludes passwords and reset OTPs. The request always uses the session identity, so a student cannot select another student's profile.

## Requirement 50 — List Advising Students

`listAdvisingStudentsForAdvisor` queries every User with role `AdvisingStudent`; it does not restrict the result to the logged-in Advisor's students.

Each result includes:

- full name, email, and student ID;
- major, current semester, academic standing, and advising reason;
- assigned Advisor identity;
- computed workflow status;
- computed blocking step;
- last update time;
- active state.

The method uses `WorkflowStatusService.computeForStudents`, so workflow values are computed from current schedule/request records and are not manually stored by an Advisor.

## Requirement 51 — Search

The directory accepts:

```text
/api/users/advisors/students?search=<student-id-or-name-or-email>
```

The search is case-insensitive and safely escapes regular-expression characters. It searches `studentId`, `fullName`, and `gucEmail`. An empty search keeps the normal full directory list.

## Requirement 52 — Combined filters

The directory accepts these filters:

| Query parameter | Values |
|---|---|
| `advisor` | Advisor MongoDB ID, `me`, or `unassigned` |
| `major` | `CS` or `DMET` |
| `advisingReason` | `Probation`, `More Than Two Failed Courses`, `Unattended Courses`, `Undeclared Major`, or `Transfer` |
| `scheduleStatus` | One of `WorkflowStatusService.ADVISING_STATUSES` |
| `pendingRequestType` | `Slot Change`, `Extra Hours`, `Mandatory Course Removal`, `Exit Exam`, or `Graduation Plan` |

Filters are combined with AND behavior. `advisor=me` uses the authenticated Advisor's session ID; the client cannot impersonate another Advisor by sending a user ID for that option.

`AdvisorDirectoryService` translates the selected pending-request type into a read-only query against the relevant collection. Pending means:

- Slot Change: `status: "Pending"`;
- Extra Hours: `coordinatorDecision: "Pending"`;
- Mandatory Course Removal: `status: "Pending"`;
- Exit Exam: `status: "Pending"`;
- Graduation Plan: `status: "Submitted"`, awaiting Coordinator action.

## Requirement 53 — Student detail

The existing `getStudentDetail` endpoint allows an Advisor to open any `AdvisingStudent`, including one assigned to another Advisor. It rejects Normal Students for Advisor requests, computes current workflow data, populates the assigned Advisor, and returns academic/advising fields without credentials or OTPs.

## Database and seed notes

The database was inspected read-only. No insert, update, delete, seed, or collection-drop operation was run.

The live `usms` database already contains the complete shared evaluation world, including 36 users, 76 courses, 10 electives, 5 active Advisors in the advising system, 2 active Advisors outside it, 10 Advising Students, and 9 assigned Advising Students.

The separately copied JSON review file contains 18 user documents and valid Extended JSON/ObjectId syntax. Its Advisor references are valid, but its `advisingReason` labels (`Low GPA`, `Failed course`, `Credit overload`, `Graduation plan`, and `Course withdrawal`) do not match the current User schema or the requirements' canonical values. The copy must not be imported without a team decision about those mappings.

## Postman sequence

Use the shared collection folders in this order:

1. Login as Coordinator.
2. Test add/lookup, removal, and assignment/reassignment.
3. Login as Advising Student and test `/users/me`.
4. Login as Advisor.
5. Run the full directory list.
6. Run search.
7. Run combined filters, including `advisor=me`.
8. Open a student assigned to another Advisor.
9. Repeat negative authorization, invalid-ID, duplicate, deactivated, and no-match cases.

No random records are required. Use the approved existing database and never commit the local `.env` file.
