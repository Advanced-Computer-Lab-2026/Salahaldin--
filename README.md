# USMS — University Schedule Management System

**CAMPUS/OS** is a web platform that runs advising at the German University in Cairo (GUC) from start to finish. Students, advisors, coordinators and administrators each sign in to their own workspace, and every step that used to happen on paper — building an advising student's schedule, asking for extra credit hours and paying for them, changing a lab slot, planning the remaining courses until graduation, swapping study groups — now happens in one place, with its status and history visible to everyone involved.

Built by team **Salahaldin** for the Advanced Computer Lab course (CSEN 704, Winter 2026) on the MERN stack.

## Table of Contents

- [Motivation](#motivation)
- [Build Status](#build-status)
- [Code Style](#code-style)
- [Screenshots](#screenshots)
- [Tech/Framework used](#techframework-used)
- [Features](#features)
- [Code Examples](#code-examples)
- [Installation](#installation)
- [How to Use](#how-to-use)
- [API References](#api-references)
- [Tests](#tests)
- [Contribute](#contribute)
- [Credits](#credits)
- [License](#license)

## Motivation

Advising students at the GUC cannot register like everyone else: an advisor builds their schedule course by course, and every exception needs a coordinator's decision. Today that runs on paper forms, emails and spreadsheets: requests get lost, students don't know what is blocking them, advisors re-check the same rules by hand, and nobody can see the history of a decision.

USMS puts the whole process in one system:

- **Students** see their schedule, their requests and what is waiting on them, and pay for extra hours online.
- **Advisors** build schedules with the rules checked for them (credit-hour limits, clashes, capacity, prerequisites, the bachelor project).
- **Coordinators** get one inbox for every request, with the facts they need to decide.
- **Administrators** manage terms, the course catalogue and the offerings that everything else is built on.

## Build Status

The project is feature-complete for Sprints 1 and 2 and runs end to end on the `main` branch. There is no such thing as a perfect project, so these are the known issues and limits:

- **Passwords are stored and compared in plain text** (`server/controllers/AuthController.js`). This is acceptable only because every seeded account is a test account; they must be hashed (e.g. with bcrypt) before any real use.
- **No automated backend test suite.** The API is tested with a Postman collection (1,289 requests, 2,670 assertions) that is run by hand or with Newman; there is no CI pipeline running it on every pull request.
- **The browser (end-to-end) tests are not runnable out of the box.** The scripts in `client/tests/e2e-h` need `playwright-core`, which is not in `client/package.json`, and a few of them still describe page layouts from before the Sprint 2 redesign.
- **`npm run seed` wipes the database it points at.** The team shares one MongoDB Atlas database, so re-seeding resets everyone's test data and logs everyone out.
- **Payments run on Stripe in test mode only** (no real money). Without a `STRIPE_SECRET_KEY` starting with `sk_test_`, card payments answer `503` and only wallet payments and deferrals work.
- **E-mail and Google Calendar need credentials.** Without `GMAIL_USER` / `GMAIL_APP_PASSWORD`, password-reset codes and advisor e-mails are not sent; without the Google OAuth variables, calendar sync is unavailable.
- **The client bundle is large** (about 1 MB minified): Vite warns that it is over 500 kB because no route is code-split yet.
- **All dates and times are shown in Cairo time** (`Africa/Cairo`); there is no time-zone setting.
- **Some seeded Spring offerings are open to odd semesters.** Schedule templates now only accept odd semesters in Winter and even ones in Spring, so those offerings can't be used in a Spring template.

## Code Style

There is no formatter configuration in the repository, so the team follows these conventions by hand:

- **JavaScript everywhere**, 2-space indentation, semicolons. The server uses CommonJS (`require`) and double quotes; the client uses ES modules (`import`) and single quotes.
- **File names (server):** PascalCase with a suffix that says what the file is — `AuthController.js`, `AuthRoutes.js`, `ExtraHoursDecisionService.js`, `AuthenticateMiddleware.js`. Models are singular PascalCase (`User.js`, `CourseOffering.js`).
- **File names (client):** components and pages are PascalCase `.jsx` with their own `.css` next to them (`ProfilePage.jsx` + `ProfilePage.css`); hooks start with `use` (`useCurrentTerm.js`); API clients end in `Api` (`templatesApi.js`); helpers are camelCase (`formatDate.js`).
- **Variables and functions** are camelCase; constants that never change are UPPER_SNAKE_CASE (`MAX_GROUP_NUMBER`, `SEMESTER_SEASON`).
- **REST URLs** use plural camelCase resources: `/api/courseOfferings`, `/api/extraHoursRequests/:id/decide`.
- **One response envelope** for every endpoint: `{ "success": true, "data": …, "error": null }`, or `{ "success": false, "data": null, "error": "message" }` on failure. Errors are thrown with a status code and shaped by `ErrorHandlerMiddleware.js`.
- **Requirements are traced in comments:** every route and service names the requirement it implements (`// req 87 — …`), so a requirement can be found with a text search.
- **Layers on the server:** route → controller (reads the request) → service (business rules, database transactions) → model.
- **CSS:** design tokens (colours, fonts) live in `client/src/theme.css`; page styles use short page prefixes (`tpl-`, `ehr-`, `sbx-`) so classes never clash.
- **Git:** one branch per feature (`feature/…`, `FE/…`) cut from `main`, merged back through a pull request. No force pushes.

## Screenshots

**Sign in.** Every user signs in with the GUC email and password the university gave them. There is no sign-up; the form also leads to the password reset by e-mail code.

![The CAMPUS/OS sign-in page: Floppy and "Plan your term. Swap smart. Graduate on time." with three feature cards on the left, and the Sign in form with GUC email and password on the right](docs/screenshots/login.png)

**Advising student — my schedule.** The weekly timetable (lectures, tutorials, labs), the registered courses and what the student has to do next.

![An advising student's weekly schedule with lectures, tutorials and labs, and a "Your turn" note](docs/screenshots/student-schedule.png)

**Profile.** Every user's ID card: name, GUC email and role, plus a student's ID, major, semester, type, standing, advisor and schedule status.

![The profile page: an ID card with the student's details beside their schedule status and advisor](docs/screenshots/student-profile.png)

**Normal student — group swap.** The groups the student can swap with (same courses), their days off, and their own open request.

![The group swap page: groups the student can swap with and their days off](docs/screenshots/student-swap.png)

**Advisor — advising students.** Every advising student with their major, advisor, advising reason and schedule status, with search, filters and "My students".

![The advisor's list of advising students with status chips and filters](docs/screenshots/advisor-students.png)

**Advisor — a student's schedule.** The advisor's view of one student's schedule under review, with what still blocks processing.

![An advisor viewing a student's weekly schedule with a "Can't process yet" note above it](docs/screenshots/advisor-student-schedule.png)

**Coordinator — requests inbox.** One inbox for course removals, extra hours, slot changes, exit exams and graduation plans.

![The coordinator's requests inbox showing course removal requests with their status](docs/screenshots/coordinator-inbox.png)

**Coordinator — extra-hours request.** The courses and cost, the decision, and the full status history of the request.

![An extra-hours request: courses and cost, the decision receipt and the status history timeline](docs/screenshots/coordinator-extra-hours.png)

**Coordinator — new schedule template (step 3 of 4).** Choosing the lecture group and the tutorial number fills in every course's sessions, shown on the weekly timetable.

![Step 3 of the new template wizard: lecture group and tutorial number above the resulting weekly timetable](docs/screenshots/coordinator-template-groups.png)

**Coordinator — pending work.** Every student's workflow status, blocking step and waiting requests, grouped by student type, request type or advisor.

![The pending work page grouped by student type, with a dropdown to pick the group](docs/screenshots/coordinator-pending-work.png)

**Administrator — academic terms.** Each term with its six dates (term, teaching period, advising deadline and swap deadline), searchable and filterable.

![The Administrator's Academic terms page: search and filters above a table of terms with their teaching period, deadlines and status](docs/screenshots/squad-a-academic-terms.png)

**Administrator — course offerings.** The courses taught in a term with their slots, seats left and publication status.

![The Administrator's course offerings page listing courses with slots, seats left and status](docs/screenshots/admin-offerings.png)

## Tech/Framework used

**MERN stack**

| Layer | Technology |
|---|---|
| Database | [MongoDB](https://www.mongodb.com/) on MongoDB Atlas, with [Mongoose](https://mongoosejs.com/) 9 for schemas and multi-document transactions |
| Back end | [Node.js](https://nodejs.org/) 22 and [Express](https://expressjs.com/) 5 |
| Front end | [React](https://react.dev/) 18 with [React Router](https://reactrouter.com/) 6, built with [Vite](https://vitejs.dev/) 5 |

**Also used**

| Purpose | Technology |
|---|---|
| Sign-in sessions | `express-session` with `connect-mongo` (sessions stored in MongoDB, HTTP-only cookie) |
| Payments (sandbox) | [Stripe Checkout](https://stripe.com/docs/payments/checkout) in test mode, called over HTTPS |
| E-mail | [Nodemailer](https://nodemailer.com/) through Gmail (password-reset codes, advisor notices) |
| Calendar sync | [Google Calendar API](https://developers.google.com/calendar) through `googleapis` (OAuth 2.0) |
| PDF exports | [PDFKit](https://pdfkit.org/) (schedules, transcripts, receipts, history and financial reports) |
| Fonts | Press Start 2P and VT323 (via `@fontsource`) for the retro "CAMPUS/OS" look |
| API testing | [Postman](https://www.postman.com/) and [Newman](https://github.com/postmanlabs/newman) |
| Browser testing | [Playwright](https://playwright.dev/) (`playwright-core`) |
| Development | `nodemon`, Git and GitHub |

## Features

The numbers in brackets are the requirement numbers from the course's requirements sheet.

**Everyone**
- Sign in with GUC email and password, sign out, and reset a forgotten password with a code sent by e-mail [1–3].
- A profile page with the user's own details [4] and in-app notifications with an unread badge [5].
- A role-based menu that can be collapsed, and pages each role cannot use are blocked on both client and server.

**Administrator**
- Create and update academic terms with their six dates [16, 17].
- Manage the course catalogue: create, view, update, delete (blocked while a course is in use) and import from CSV [18–21, 128].
- Manage course offerings and their lecture/tutorial/lab slots for a term: create, view, update, delete, copy from a past term, publish and unpublish [22–27].
- Find, activate and deactivate any account [10]; search and filter all students [6–9].
- View the global schedule history and the financial records, and export them as PDF [123–127].

**Coordinator**
- One **requests inbox** for course removals, extra hours, slot changes, exit exams and graduation plans, each with search and filters and an approve/reject decision with a note [64–69, 84–87, 43–48, 108–109, 110–113].
- Create and edit **standard schedule templates** for normal students in a step-by-step wizard (study group → courses → lecture group and tutorial → check and save), with clash and semester/term checks, and assign or reassign students to a group [28–30].
- Add and remove advisors from the advising system (the advisor is e-mailed) and assign or change a student's advisor [11–14].
- **Pending work:** every student's workflow status, blocking step and waiting requests, grouped by student type, request type or advisor [122].
- Process or reopen advising schedules [81, 82]; view and reverse financial records (refund to wallet or cancel a deferred charge) [98–102].

**Advisor**
- See their advising students with search and filters, open each student's overview, schedule, academic records and graduation tab [50–53].
- **Build an advising student's schedule** step by step: mandatory courses, other eligible courses, lecture/tutorial/lab slots with live seats and clash checks, then mark it ready for the student's review [54, 59–63, 70–80]; schedule the bachelor project [60].
- Request a mandatory-course removal, extra credit hours (with the eligibility rules checked), or an exit exam, and withdraw an extra-hours request before it is decided [64, 83, 96, 108].
- Answer students' slot-change requests by comparing alternatives [43–48].
- Create, edit, delete and submit a **graduation plan** that places every remaining course in a future term [103–107].
- Read the student's scheduling preferences while building the draft [58].

**Advising student**
- View the weekly schedule, registered courses and credit hours, and download it as PDF once processed [31–33, 49].
- Submit scheduling preferences for the term [57].
- Request a slot change while the schedule is under review and follow its status [40–42].
- See extra-hours requests, choose to **pay now** (wallet or card through Stripe) or **defer to the next installment**, retry a failed payment, download the receipt, and follow the full status history [88–95, 97].
- View the wallet [89], academic history and yearly transcripts (with PDF download) [54–56], and the accepted graduation plan and request statuses [114, 115].
- Sync the processed schedule to Google Calendar [116].

**Normal student**
- View the weekly schedule and registered courses and download it as PDF [31–33, 49].
- **Swap study groups:** see the groups with exactly the same courses, post a swap request, complete someone else's request (both students' groups are exchanged in one transaction), and follow or withdraw their own requests [34–39].

**Exam timetabling** (Sprint 3; server side done, screens not built yet)
- **Coordinator:** owns the exam periods. Create a term's Midterm and Final periods with holidays and daily sessions (Summer has a Final only), change them, or delete a Draft one; **generate** the timetable (no student has two exams at once or more than the daily limit, 2 by default; every session fits the seats, rooms are shared and assigned); mark a course as having no exam; a **clash report** from the live rosters; **move** an exam after seeing, for every free session, how many students it would put in a clash or over the daily limit (a move that hurts students needs a confirmation and is logged with its reason); put students who missed a midterm on a course's **second-chance list** (they sit it on the final's day, in the paired second-chance session, Winter and Spring Finals); **publish** it to students with a version number; download it as a PDF laid out like the printed sheets.
- **Administrator:** manage the exam rooms (the 28 real ones, 3,250 seats in a session). Exam periods are **view only**: the periods, the timetable and its PDF, the clash report, the exams, move options and history, and the second-chance lists, with no changes.
- **Students:** their own exams and second-chance midterms with dates, times and rooms once published, as a PDF, and in Google Calendar; alerts when the timetable is published or one of their exams moves.

## Code Examples

**1. Signing in with a session (server, `server/controllers/AuthController.js`, req 1).** The password is checked, inactive accounts and advisors outside the advising system are refused, and the session is regenerated before the user id is stored in it, so an old session id can never be reused after sign-in.

```js
async function login(req, res) {
  const gucEmail = req.body.email?.toLowerCase().trim();
  const password = req.body.password;
  if (!gucEmail || !password) {
    const err = new Error("Email and password are required");
    err.statusCode = 400;
    throw err;
  }
  const user = await User.findOne({ gucEmail });
  if (!user || user.password !== password) {
    const err = new Error("Invalid email or password");
    err.statusCode = 401;
    throw err;
  }
  if (!user.isActive) {
    const err = new Error("Account is inactive");
    err.statusCode = 403;
    throw err;
  }
  // An advisor removed from the advising system (req 12), or not added to it yet (req 11), can't sign in.
  if (isOutsideAdvisingSystem(user)) {
    const err = new Error(REMOVED_ADVISOR_MESSAGE);
    err.statusCode = 403;
    throw err;
  }
  await new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
  req.session.userId = user._id;
  return res.json({ success: true, data: { userId: user._id }, error: null });
}
```

**2. Protecting pages by role (client, `client/src/components/RequireRole.jsx`).** Every page in `App.jsx` is wrapped in `RequireRole`. It waits for the session check, sends signed-out users to the sign-in page (remembering where they were going), and tells a user with the wrong role that the page isn't for them, with a button back to their own home page. The server checks the role again on every request.

```jsx
export default function RequireRole({ roles, children }) {
  const { user, status, refresh } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (status === 'loading') {
    return <FullPageStatus loading title="Loading" message="Checking your session." />;
  }

  if (status === 'error') {
    return (
      <FullPageStatus
        title="Could not reach the server"
        message="Your data is safe. Check your connection and try again."
        action={
          <button type="button" className="btn pri" onClick={refresh}>
            <i className="ic ic-clock" aria-hidden="true" />
            Try again
          </button>
        }
      />
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const roleKey = getRoleKey(user);
  if (roles && !roles.includes(roleKey)) {
    // Say why instead of silently jumping to the home page.
    return (
      <FullPageStatus
        label="No access"
        title="This page isn’t for your role"
        message={`You are signed in as ${ROLE_LABELS[roleKey] || 'a user'}, and this page belongs to another role. Nothing was changed.`}
        action={
          <button type="button" className="btn pri" onClick={() => navigate(getHomePath(roleKey), { replace: true })}>
            <i className="ic ic-home" aria-hidden="true" />
            Go to my home page
          </button>
        }
      />
    );
  }

  return children;
}
```

**3. Deciding an extra-hours request in one transaction (server, `server/services/ExtraHoursDecisionService.js`, req 87).** Approval re-runs the eligibility rules and the itemized cost, then waits for the student to pay or defer; rejection puts the draft schedule back to its previous status. The request, the schedule and the status-history entry are saved together or not at all, and the people involved are notified afterwards.

```js
async function decide(user, id, body) {
  if (user.role !== "Coordinator") throw httpError(403, "Only Coordinators may decide requests");
  const { decision, responseNote } = readDecision(body, ["Approved", "Rejected"]);
  requireObjectId(id, "extra-hours request ID");
  const result = await transaction(async session => {
    const request = await Request.findById(id).session(session);
    if (!request) throw httpError(404, "Extra-hours request not found");
    if (request.coordinatorDecision !== "Pending" || request.settlementOption || request.settlementStatus) throw httpError(409, "Request is no longer awaiting a decision");
    const { schedule, term } = await scope(request, session);
    if (decision === "Approved") {
      const calculated = await Eligibility.evaluate({ studentId: request.student, schedule, term,
        courses: request.courses.map(c => ({ course: String(c.course), hours: c.hours })), excludingRequestId: request._id, session });
      request.courses = calculated.courses; request.itemizedCost = calculated.itemizedCost;
      request.totalCost = calculated.totalCost; request.eligibilityChecks = calculated.eligibilityChecks;
      request.settlementStatus = "Awaiting Payment Choice";
      schedule.status = "Awaiting Payment Choice";
    } else schedule.status = request.scheduleStatusBefore || (schedule.readyForReviewAt ? "Ready for Student Review" : "Draft");
    request.coordinatorDecision = decision; request.responseNote = responseNote;
    request.respondedBy = user._id; request.respondedAt = new Date();
    request.events.push(event(decision, user, request, responseNote)); // req 95: "Approved" or "Rejected", with the note
    await request.save({ session }); await schedule.save({ session });
    return request;
  });
  await Notifications.notifyExtraHoursDecision(result.student, decision === "Approved", result.totalCost);
  if (decision === "Rejected") {
    const student = await User.findById(result.student).select("fullName").lean();
    await Notifications.notifyExtraHoursRequestRejected(result.requestedBy, student?.fullName || "a student", responseNote);
  }
  return result;
}
```

**4. Finding timetable clashes (client, `client/src/utils/templates.js`, req 28).** Times are `"HH:MM"` strings, which compare correctly as text, so two sessions overlap when each starts before the other ends. The template wizard uses this to mark clashing sessions in red before anything is saved; the server runs the same check again.

```js
// "HH:MM" strings compare correctly as text: two sessions overlap when each starts before the other ends.
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// Every pair of chosen sessions that overlap. Items are { slot, code }.
export function findClashes(items) {
  const clashes = [];
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (overlaps(items[i].slot, items[j].slot)) clashes.push([items[i], items[j]]);
    }
  }
  return clashes;
}
```

**5. Telling the user what still blocks processing (client, `client/src/pages/advisor/BuilderProcess.jsx`, req 81).** A schedule cannot be processed while a slot-change request is pending or extra hours are not settled. Instead of a disabled button with no explanation, the page shows one short note above the schedule with a link to the request that settles it.

```jsx
export function blockerText(blockers, name) {
  if (blockers.pendingSlots.length) return 'answer the pending slot-change request first.';
  if (blockers.waiting.length) return "wait for the coordinator's decision on the extra hours.";
  if (blockers.unpaid.length) {
    return /fail/i.test(blockers.unpaid[0].settlementStatus || '')
      ? `wait for ${name}'s extra-hours payment to go through, or be deferred.`
      : `wait for ${name} to choose how to pay for the extra hours.`;
  }
  return '';
}

export function ProcessNote({ blockers, name, slotPath, extraPath }) {
  const reason = blockerText(blockers, name);
  if (!reason) return null;
  const slot = blockers.pendingSlots[0];
  const extra = blockers.waiting[0] || blockers.unpaid[0];
  const to = slot ? slotPath(slot.id) : extra ? extraPath(idOf(extra)) : null;
  return (
    <p className="row wrap sbx-pnote" role="status">
      <i className="ic ic-warn" aria-hidden="true" />
      <span>
        <b>Can't process yet:</b> {reason}
      </span>
      {to && <Link to={to}>{slot ? 'Answer it →' : 'See the request →'}</Link>}
    </p>
  );
}
```

**6. Matching the semester to the term (server, `server/controllers/ScheduleTemplatesController.js`, req 28–29).** Odd semesters are taught in Winter and even ones in Spring, so a template for the wrong season is refused with a reason. The same rule runs in the form, which only offers the semesters that fit the chosen term.

```js
// Odd semesters (1, 3, 5...) are taught in Winter, even ones in Spring.
const SEMESTER_SEASON = (semester) => (semester % 2 === 1 ? "Winter" : "Spring");

// inside readTemplateInput(body), once the term and semester are read:
if (!(semester >= MIN_SEMESTER && semester <= MAX_SEMESTER)) {
  problems.push(`semester must be a whole number from ${MIN_SEMESTER} to ${MAX_SEMESTER}.`);
} else if (academicTerm) {
  // Odd semesters are taught in Winter terms and even ones in Spring; Summer takes any semester.
  const wanted = SEMESTER_SEASON(semester);
  if ((academicTerm.season === "Winter" || academicTerm.season === "Spring") && academicTerm.season !== wanted) {
    problems.push(
      `semester ${semester} is ${semester % 2 ? "odd" : "even"}, so it belongs to a ${wanted} term, not ${academicTerm.season} ${academicTerm.year}.`
    );
  }
}
```

## Installation

**You need**

- [Node.js](https://nodejs.org/) 18 or newer (the team uses 22) and npm.
- A MongoDB database: a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster (recommended, since schedule changes and payments use transactions) or a local MongoDB replica set.
- [Git](https://git-scm.com/), and [Postman](https://www.postman.com/) to run the API tests.
- Optional: a Gmail account with an app password (e-mails), a Stripe account in test mode (card payments) and a Google Cloud OAuth client (calendar sync).

**1. Clone the repository**

```bash
git clone https://github.com/Advanced-Computer-Lab-2026/Salahaldin--.git
cd Salahaldin--
```

**2. Set up the server.** Create `server/.env` with these variables (only the first two are required):

| Variable | Required | What it is |
|---|---|---|
| `MONGO_URI` | yes | MongoDB connection string |
| `SESSION_SECRET` | yes | Any long random string used to sign the session cookie |
| `PORT` | no | API port (default `5000`) |
| `CLIENT_ORIGIN` | no | Where the client runs (default `http://localhost:5173`) |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | no | Sends password-reset codes and advisor e-mails |
| `STRIPE_SECRET_KEY` | no | A Stripe **test** key (`sk_test_…`) for card payments |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | no | Google Calendar sync |
| `API_PUBLIC_URL` | no | The API's public address, used for the payment return page |

Then install, load the demo data and start the API:

```bash
cd server
npm install
npm run seed     # WARNING: wipes the database in MONGO_URI first, then loads the demo accounts and data
npm run dev      # starts the API on http://localhost:5000 (auto-restarts on changes)
```

**3. Set up the client** (in a second terminal):

```bash
cd client
npm install
npm run dev      # opens on http://localhost:5173 and forwards /api to http://localhost:5000
```

To point the client at another API address, set `VITE_SERVER_URL` before `npm run dev`. `npm run build` makes a production build in `client/dist`.

## How to Use

1. Start the server and the client (see [Installation](#installation)) and open http://localhost:5173.
2. Sign in with a seeded account. **Every seeded account's password is `usms1234`.**

| Role | Email | Try this |
|---|---|---|
| Administrator | `admin.test@guc.edu.eg` | Academic terms, course catalogue, offerings |
| Coordinator | `coordinator.test@guc.edu.eg` | Requests inbox, schedule templates, pending work |
| Advisor | `karim.fawzy.test@guc.edu.eg` | My students → open Nada Khaled → Schedule |
| Advisor | `dina.samir.test@guc.edu.eg` | Students with extra-hours, payment and graduation-plan cases |
| Advising student | `nada.khaled.test@student.guc.edu.eg` | My schedule, slot-change requests, profile |
| Normal student | `malak.tarek.test@student.guc.edu.eg` | Group swap |

3. Use the ☰ button at the top left to open the full menu; each role sees only its own pages.

`docs/EVALUATION_GUIDE.md` lists every seeded account and the prepared case for each requirement (for example which student has a pending extra-hours request or a failed payment).

## API References

The API is served under `/api` (routers in `server/routes/`, mounted by `server/index.js`). It uses cookie sessions: send `POST /api/auth/login` first, then send the session cookie with every request (Postman keeps it automatically). Every response uses the envelope `{ "success": …, "data": …, "error": … }`. `401` means not signed in and `403` means the role may not do this.

### `POST /api/auth/login` (req 1)

Signs a user in and starts a session. Open to everyone.

| | |
|---|---|
| Body | `{ "email": "admin.test@guc.edu.eg", "password": "…" }` |
| `200` | `{ "success": true, "data": { "userId": "…" }, "error": null }`, plus the `Set-Cookie` session cookie (`connect.sid`, HTTP-only, 1 day) |
| `400` | Email or password missing |
| `401` | Wrong email or password |
| `403` | The account is inactive, or the advisor is not in the advising system |

### `GET /api/users/me` (req 4)

The signed-in user's own profile. Any role.

| | |
|---|---|
| `200` (staff) | `{ id, fullName, gucEmail, role }` |
| `200` (student) | `{ id, fullName, gucEmail, role, studentId, studentType, major, currentSemester, academicStanding, assignedAdvisor, workflowStatus, blockingStep, lastUpdate, academicTerm }` |
| `401` | Not signed in |

### `POST /api/academicTerms` (req 16)

Creates an academic term. **Administrator only.**

| | |
|---|---|
| Body | `year` (whole number), `season` (`Winter`, `Spring` or `Summer`) and six ISO 8601 dates: `termStart`, `termEnd`, `teachingStart`, `teachingEnd`, `advisingDeadline`, `normalSwapDeadline` |
| `201` | The created term |
| `400` | A field is missing or invalid, or the dates are out of order: the term must end after it starts, the teaching period must sit inside the term, and both deadlines must fall within the term |
| `409` | A term for that year and season already exists |

```json
{
  "year": 2027,
  "season": "Spring",
  "termStart": "2027-02-06T00:00:00.000Z",
  "termEnd": "2027-06-19T00:00:00.000Z",
  "teachingStart": "2027-02-13T00:00:00.000Z",
  "teachingEnd": "2027-05-27T00:00:00.000Z",
  "advisingDeadline": "2027-02-25T00:00:00.000Z",
  "normalSwapDeadline": "2027-03-02T00:00:00.000Z"
}
```

### `POST /api/scheduleTemplates` (req 28)

Creates a standard schedule template for one study group (major, semester and tutorial number). **Coordinator only.**

| | |
|---|---|
| Body | `{ academicTerm, major: "CS" \| "DMET", semester: 1–10, groupNumber: 1–99, courses: [{ offering, lectureGroup, tutorialGroup, labGroup }] }` (only the session types the offering has) |
| `201` | The template with every chosen session, `totalCreditHours`, the `weekly` view, and `warnings` (allowed but worth a look, e.g. a tutorial from another lecture group) |
| `400` | Every problem in one message: an unpublished offering, a course not open to that group, a timetable clash, or a semester that does not fit the term (odd semesters are Winter, even ones Spring) |
| `409` | The term already has a template for that major, semester and group |

### `POST /api/extraHoursRequests/:id/decide` (req 87)

Approves or rejects a pending extra-hours request. **Coordinator only.**

| | |
|---|---|
| Body | `{ "decision": "Approved" \| "Rejected", "responseNote": "…" }` (the note is required) |
| `200` | `{ request }` — approved: `settlementStatus: "Awaiting Payment Choice"` with the confirmed itemized cost; rejected: the draft schedule returns to its previous status |
| `400` | Malformed id, a wrong decision value, or no note |
| `404` | No such request |
| `409` | Already decided or withdrawn, or the schedule can no longer take extra hours |

### `GET /api/extraHoursRequests/:id/status` (req 95)

The full status and decision history of one extra-hours request. The advising student (own), their advisor, or a coordinator.

| | |
|---|---|
| `200` | `{ requestId, coordinatorDecision, settlementOption, settlementStatus, historyComplete, events: [{ action, actor, at, coordinatorDecision, settlementStatus, settlementOption, note }], settlements: [{ method, status, amount, transactionReference, deferredChargeReference, installmentLabel, createdAt, reversedAt }] }` |
| `403` | Not the student, their advisor or a coordinator |
| `404` | No such request |

### `POST /api/swapRequests/:id/complete` (req 37)

A normal student completes another student's open swap request: both students' groups, slots and seat counts are exchanged in one transaction. **Normal student only.**

| | |
|---|---|
| `200` | `{ request (status Completed), myGroup, ownRequestWithdrawn }` |
| `400` | Malformed id |
| `404` | No such request |
| `409` | A check failed (different courses, past the swap deadline, someone completed it first…); nothing changed |

### `PATCH /api/examPeriods/:id/exams/:examId` (exam timetabling)

Moves one exam to another day and session; its second-chance sitting follows. **Coordinator only.** `GET …/options` and `GET …/preview` show the same impact before moving.

| | |
|---|---|
| Body | `{ "date": "2027-01-18", "session": 1, "reason": "…" (required, 200 characters), "confirm": true? }` |
| `200` | `{ exam, impact: { clashes, newClashes, resolvedClashes, overloads, newOverloads, resolvedOverloads, newBackToBack, resolvedBackToBack, newSecondChanceLoad, roomFit, seatsFree, secondChanceSession } }`. The exam is pinned, both sessions get their rooms again, and the move is logged. In a published timetable the version goes up and the exam's students are told |
| `400` | Malformed ids, no reason, not an exam day (a Friday, a holiday, outside the period) or not an exam session, already there, or a course with no exam |
| `404` | No such period or exam |
| `409` | `{ success: false, data: { impact }, error }` when the move puts students in a clash or over the daily limit, or doesn't fit the seats, and `confirm` isn't `true`; or someone changed the exam since it was read |

### All routers

| Base path | What it covers |
|---|---|
| `/api/auth` | Sign in, sign out, password reset [1–3] |
| `/api/users` | Profile, students and advisors, activation, advisor assignment [4, 6–14, 50–53, 59, 89] |
| `/api/academicTerms` | Terms and their dates [16, 17] |
| `/api/courses` | Course catalogue and CSV import [18–21, 128] |
| `/api/courseOfferings` | Offerings and slots, copy, publish [22–27] |
| `/api/scheduleTemplates` | Normal-student templates and assigning students [28–30] |
| `/api/normalSchedules` | Normal students' schedules and swap groups [31–34, 49] |
| `/api/swapRequests` | Whole-schedule group swaps [35–39] |
| `/api/advisingSchedules` | Building, validating, processing and reopening advising schedules [31, 54, 60–63, 70–82, 49] |
| `/api/slotChangeRequests` | Slot-change requests and decisions [40–48] |
| `/api/mandatoryCourseRemovalRequests` | Mandatory-course removal requests [64–69] |
| `/api/extraHoursRequests` | Extra-hours requests, payment, receipts, history, financial records [83–102, 127] |
| `/api/graduationPlans` | Graduation plans [103–107, 110–114] |
| `/api/exitExamRequests` | Exit-exam requests [108, 109, 115] |
| `/api/transcripts` | Academic history and transcripts [54–56, 61] |
| `/api/preferences` | Scheduling preferences [57, 58] |
| `/api/calendarIntegration` | Google Calendar connect and sync, including published exams [116] |
| `/api/notifications` | In-app notifications [5] |
| `/api/activityHistory` | Schedule history and PDF export [123–126] |
| `/api/pendingWork` | Coordinator's pending-work dashboard [122] |
| `/api/rooms` | Exam rooms (exam timetabling) |
| `/api/examPeriods` | Exam periods, timetable generation, clash report, moves, second-chance lists, publishing, timetable PDF (exam timetabling) |
| `/api/examSchedules` | A student's own published exams and their PDF (exam timetabling) |

## Tests

The API is tested with Postman. The collection, `server/postman/USMS.postman_collection.json`, has **1,289 requests with 2,670 assertions** in one folder per resource (users, academic terms, courses, offerings, templates, schedules, swap requests, slot changes, course removals, extra hours, exit exams, graduation plans, pending work). Each folder logs in as the roles it needs, runs the successful case, then checks every refusal (wrong role, no session, invalid input, conflicts).

Exam timetabling is the exception: only its `rooms` folder is in Postman. The rest was checked with Node scripts against the real Winter 2026 rosters (the generator, the clash rules, moves, second chance, publishing and both PDFs) and against the API with requests that change nothing.

**How to run them:** load fresh demo data and start the server (`cd server && npm run seed && npm run dev`), import the collection into Postman, set the login variables (`adminEmail`, `adminPassword`, and the other roles' `…Email` / `…Password`) to seeded accounts, and run a folder with the Collection Runner. The same folders also run from the command line with [Newman](https://github.com/postmanlabs/newman):

```bash
npx newman run server/postman/USMS.postman_collection.json --folder "Create term (req 16)" \
  --env-var adminEmail=admin.test@guc.edu.eg --env-var adminPassword=usms1234
```

**Test 1 — Create term (req 16): `academicTerms / Create term (req 16)`, 16 requests, 49 assertions.** Creates a term with all six dates and checks every date is stored as sent, then checks each rule is refused: a missing date, an invalid date and dates out of order (`400`), a duplicate term (`409`), every non-Administrator role (`403`) and no session (`401`).

![Newman run of the Create term (req 16) folder: 16 requests and 49 assertions, 0 failed](docs/postman/squad-a-create-term.png)

**Test 2 — Update term (req 17): `academicTerms / Update term (req 17)`, 19 requests, 59 assertions.** Changes only the two deadlines and checks nothing else moved, then checks the refusals: a malformed id (`400`), an unknown id (`404`), no field to update, clearing a date, an invalid date or a teaching end after the term end (`400`), renaming onto an existing term (`409`), every non-Administrator role (`403`) and no session (`401`).

![Newman run of the Update term (req 17) folder: 19 requests and 59 assertions, 0 failed](docs/postman/squad-a-update-term.png)

**Test 3 — Create a template (req 28): `scheduleTemplates / Create template (req 28)`.** `POST /api/scheduleTemplates` with a whole semester's courses (lecture group 1, tutorial and lab 1).

```js
pm.test("Status is 201", () => pm.response.to.have.status(201));
const t = pm.response.json().data;
pm.collectionVariables.set('templateId', t._id);
const sent = JSON.parse(pm.collectionVariables.get('templateBody'));
pm.test('Has every course sent', () => pm.expect(t.courses.length).to.eql(sent.courses.length));
pm.test('Shows the chosen groups', () => pm.expect(t.courses[0].groups).to.include.keys('lecture', 'tutorial', 'lab'));
pm.test('Slots come with their times and rooms', () => pm.expect(t.courses[0].slots[0]).to.include.keys('day', 'startTime', 'endTime', 'room'));
pm.test('Totals the credit hours', () => pm.expect(t.totalCreditHours > 0).to.eql(true));
pm.test('No warnings', () => pm.expect(t.warnings).to.eql([]));
pm.test('Has a weekly view', () => pm.expect(Object.keys(t.weekly).length).to.eql(7));
```

**Test 4 — Approve an extra-hours request (req 87): `extraHoursRequests / Req 87 - decide an extra-hours request / Approve a request (req 87)`.** `POST /api/extraHoursRequests/:id/decide` as the coordinator.

```js
pm.test('Status is 200', () => pm.response.to.have.status(200));
const r = pm.response.json().data.request;
pm.test('Approved and waiting for the student to pay or defer', () => { pm.expect(r.coordinatorDecision).to.eql('Approved'); pm.expect(r.settlementStatus).to.eql('Awaiting Payment Choice'); pm.expect(r.settlementOption == null).to.eql(true); });
pm.test('The itemized cost is confirmed: 2 h x EGP 1,000', () => { pm.expect(r.itemizedCost.length).to.eql(1); pm.expect(r.itemizedCost[0]).to.include({ hours: 2, ratePerHour: 1000, subtotal: 2000 }); pm.expect(r.totalCost).to.eql(2000); });
pm.test('The eligibility checks are confirmed', () => pm.expect(r.eligibilityChecks.map((x) => x.rule)).to.include.members(['Not on probation', 'Maximum 34 total hours', 'Extra-hours allowance']));
pm.test('Who decided and the note', () => { pm.expect(r.respondedBy).to.be.a('string'); pm.expect(r.responseNote).to.include('Eligible'); });
```

**Test 5 — Complete a swap (req 37): `swapRequests / Complete a swap request (req 37) / Complete the swap (req 37)`.** `POST /api/swapRequests/:id/complete` as a student of another group with the same courses.

```js
pm.test('Status is 200', () => pm.response.to.have.status(200));
const d = pm.response.json().data;
pm.test('The request is Completed', () => { pm.expect(d.request.id).to.eql(pm.collectionVariables.get('sw37RequestId')); pm.expect(d.request.status).to.eql('Completed'); });
pm.test('She moved into his group, he into hers', () => { pm.expect(d.request.completedGroupNumber).to.eql(Number(pm.collectionVariables.get('sw37CompleterGroup'))); pm.expect(d.myGroup).to.eql(Number(pm.collectionVariables.get('sw37RequesterGroup'))); });
pm.test('Her identity is not sent', () => pm.expect(JSON.stringify(pm.response.json())).to.not.include(pm.collectionVariables.get('sw37RequesterId')));
```

**Test 6 — Process a schedule (req 81): `advisingSchedules / Process a schedule (req 81)`.** The student's own advisor processes a reviewed schedule; the same folder checks every case that must be refused first.

```js
// Process his schedule (req 81)
pm.test("Status is 200", () => pm.response.to.have.status(200));
const d = pm.response.json().data;
pm.test('The schedule is Processed', () => pm.expect(d.schedule.status).to.eql('Processed'));
pm.test('processedAt is set', () => { pm.expect(d.processedAt).to.be.a('string'); pm.expect(d.schedule.processedAt).to.eql(d.processedAt); });
pm.test('It passed validation', () => pm.expect(d.validation.isValid).to.eql(true));

// Pending slot-change request -> 409 (req 81)
pm.test("Status is 409", () => pm.response.to.have.status(409));
pm.test('Says why: slot-change request is still Pending', () => pm.expect(pm.response.json().error).to.include('slot-change request is still Pending'));
```

The client also has browser tests written with Playwright in `client/tests/e2e-h` (pages tested against a mocked API at phone and desktop widths) and unit tests for shared components in `client/tests/unit-b` (`node tests/unit-b/paper.mjs`).

## Contribute

Contributions are welcome — the project is far from perfect (see [Build Status](#build-status)). Good places to start: hashing passwords, running the Postman collection in CI, adding `playwright-core` and updating the browser tests, and splitting the client bundle by route.

1. Open an issue describing the bug or the idea, or pick an open one.
2. Sync `main`, then create a branch for the feature (not for a person): `git switch -c feature/short-name`.
3. Follow the [Code Style](#code-style): name the requirement in a comment, keep the response envelope, add or update the Postman requests for any API change.
4. Commit often with clear messages, push the branch and open a pull request into `main`.
5. A teammate reviews it; merge with a normal merge (no rebase, no force push), then sync `main` again.

Never commit secrets (`server/.env`) or run `npm run seed` against the shared database without telling the team.

## Credits

- [MongoDB setup tutorial (YouTube)](https://www.youtube.com/watch?v=s0anSjEeua8&list=PL4cUxeGkcC9iJ_KkrkBZWZRHVwnzLIoUE&index=4) — used to set up MongoDB for the project.
- The Advanced Computer Lab course team (GUC, Winter 2026) for the project brief, the requirements sheet and the README template.
- [How to write a good README file — Great Learning](https://www.mygreatlearning.com/blog/readme-file/) — the README structure.
- Official documentation: [React](https://react.dev/), [React Router](https://reactrouter.com/), [Vite](https://vitejs.dev/), [Node.js](https://nodejs.org/docs/), [Express](https://expressjs.com/), [MongoDB](https://www.mongodb.com/docs/) and [Mongoose](https://mongoosejs.com/docs/) (including transactions), [express-session](https://github.com/expressjs/session) and [connect-mongo](https://github.com/jdesboeufs/connect-mongo).
- [Stripe Checkout and test-mode docs](https://stripe.com/docs/testing), [Google Calendar API](https://developers.google.com/calendar/api/guides/overview), [Nodemailer](https://nodemailer.com/) and [PDFKit](https://pdfkit.org/docs/getting_started.html).
- [Postman](https://learning.postman.com/docs/) and [Newman](https://github.com/postmanlabs/newman) docs for the API tests; [Playwright](https://playwright.dev/docs/intro) for the browser tests.
- Fonts: [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) and [VT323](https://fonts.google.com/specimen/VT323) from Google Fonts.
- AI assistants (Claude) were used for help with code and documentation; the chat logs are submitted with the project as the course requires.

## License

This project is licensed under the **Apache License 2.0** — see https://www.apache.org/licenses/LICENSE-2.0.

It uses these third-party services and libraries under their own licenses:

| Used for | Service / library | License |
|---|---|---|
| Card payments (test mode) | Stripe (Stripe API and its client libraries) | Apache 2.0 |
| Calendar sync | Google APIs Node.js client (`googleapis`) | Apache 2.0 |
| Server | Express, Mongoose, express-session, connect-mongo, cors, PDFKit, nodemon | MIT |
| Server | Nodemailer | MIT-0 |
| Server | dotenv | BSD 2-Clause |
| Client | React, React DOM, React Router, Vite | MIT |
| Database | MongoDB Server | SSPL (used as a service on MongoDB Atlas) |
| Fonts | Press Start 2P, VT323 | SIL Open Font License 1.1 |
| Testing | Playwright | Apache 2.0 |
