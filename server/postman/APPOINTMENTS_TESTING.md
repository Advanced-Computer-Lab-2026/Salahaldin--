# Advisor office-hours Postman checks

This collection exercises the backend appointment API. It does **not** create test users or connect to a database. Use a disposable MongoDB database and test accounts only; do not point it at the team's shared Atlas database.

## Import and environment

Import `USMS.appointments.postman_collection.json` into Postman. Set collection variables:

- `baseUrl`: local API base, normally `http://localhost:5000/api`.
- `hostEmail` / `hostPassword`: an active Advisor already added to the advising system, or a Coordinator.
- `studentEmail` / `studentPassword`: a Normal Student (to test Coordinator-only) or Advising Student (to test assigned Advisor and Coordinator access).
- `hostId`: the selected Coordinator ID for a Normal Student; for an Advising Student, use their assigned Advisor or a Coordinator.
- `availabilityFrom` / `availabilityTo`: dates in `YYYY-MM-DD`; choose a future range covering at least 30 days.
- `blockedDate`: a future date to block and then unblock.

Log in as the host and publish hours before running the student flow. The sample hours are Tuesday 10:00–12:00 Cairo time with 30-minute slots; change the weekday, times, location, and duration to match the test host. The availability response must contain slots at least 24 hours in the future. The student request stores its returned appointment ID in the collection variable.

Postman stores one cookie session per host. Run requests in order and re-login as the required account before each role-specific folder. The example flow withdraws the pending request before the approval flow; for approval/cancellation scenarios, create a fresh request and update `appointmentId` from its response.

## Scenarios covered

- Host login, publish/read office hours, per-host location and appointment length.
- Reject overlapping weekly windows.
- Return only eligible hosts and published, unblocked, unreserved slots.
- Create a pending booking with optional note; hold one slot and reject duplicate active requests.
- Student withdraws a pending request and releases its slot.
- Host views their appointments and approves a request.
- Host rejects malformed decision values and cancels with a message.
- Block a date and verify it is stored; unblock the date.
- Require authentication for appointment routes.

Additional manual scenarios to run with disposable records: Normal Student cannot book directly with an Advisor; Advising Student cannot book with an unassigned or different Advisor; same-day/under-24-hour request is rejected; a second student cannot reserve the same slot; host cancellation requests can be accepted or refused; pending reschedule moves the reservation; approved appointment reschedule after email agreement; host removal/reassignment cancels future Advisor bookings; host marks past booking Completed/NoShow; repeated reminder job does not duplicate reminders. In-app notifications should be checked through `/api/notifications/mine`; email delivery should only be checked when Gmail credentials are configured in the isolated test server.

The collection's embedded tests assert endpoint status and response state. To exercise a pending-withdrawal path, create a fresh pending request and call `POST /api/appointments/{{appointmentId}}/withdraw` as that student before running the host-approval scenario; the collection's primary path proceeds through approval and cancellation. To exercise host-initiated cancellation, create and approve a fresh appointment, then call `POST /api/appointments/{{appointmentId}}/cancel` as the hosting Advisor or Coordinator.

The collection is request and assertion preparation; it has not been run against a live server in this workspace. A passing imported collection is API evidence for those requests, not proof that the frontend has integrated the feature.
