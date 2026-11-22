<!--
  README.md

  The project README. Section 6.3.3 of the ACL course brief grades it out of
  10 marks, together with the Sprint 2 requirements, and says "short or
  incomplete README.MD files will get a ZERO". It must follow the README
  template linked from the brief on the CMS. Being a .md file already earns
  the 0.25 marks for "Format is NOT .txt or PDF".

  Deliverable: fill in every section below. Each section's HTML comment
  holds the brief's marks and grading note; delete the comment once the
  section is written.
-->

# USMS — University Schedule Management System

<!-- Project Title: 0.5 marks. -->

Monorepo for the CSEN 704 Advanced Computer Lab project (Winter 2026, GUC), built on the MERN stack. It holds two independent sub-projects, each with its own `package.json`, installed and run separately; they only talk to each other over HTTP:

- `server/`: the Express + MongoDB (Mongoose) REST API.
- `client/`: the React frontend. Placeholder files only until the frontend architecture is decided.

The rationale behind every backend decision is in the team's **USMS Backend Data Model** and **USMS Repository Structure** docs. API testing is done with Postman, not an automated test framework (see `server/postman/README.md`).

TODO: one-paragraph summary of what the system does for students, advisors, coordinators and administrators.

## Motivation

<!-- 0.5 marks. -->

TODO

## Build Status

<!-- 1 mark. All issues with the project must be listed here: "there is no such thing as a perfect project". -->

TODO

## Code Style

<!-- 0.5 marks. Include the naming convention used (PascalCase + suffix file names such as AuthController.js, camelCase URL keys such as /api/courseOfferings). -->

TODO

## Screenshots

<!-- 1.5 marks. Screenshots or a video of how the system looks and works. If using screenshots, include at least 5. -->

### Squad A: Foundation

**Sign in (req 1).** Every user signs in with the GUC email and password the university gave them. There is no sign-up. The form also leads to the password reset by email code (req 2).

![The CAMPUS/OS sign-in page: the LOGIN.EXE window with the GUC email and password fields, next to the boot log](docs/screenshots/squad-a-login.png)

**Academic terms (req 16, 17).** The Administrator creates each term with its six dates (term, teaching period, advising deadline and whole-schedule swap deadline) and can change them later. The list can be searched and filtered by season and status.

![The Administrator's Academic terms page: search and filters above a table of terms with their teaching period, deadlines and status](docs/screenshots/squad-a-academic-terms.png)

<!-- Other squads: add your screenshots below, each under its own "### Squad …" heading. -->

## Tech/Framework used

<!-- 0.5 marks. Explain the technologies used: the MERN stack and anything else. -->

TODO

## Features

<!-- 1 mark. List all the features of the system. The Sprint 3 extra features are not needed here. -->

TODO

## Code Examples

<!-- 1 mark. At least 5 snippets of functions. -->

### Squad A: Foundation

**Signing in with a session (server, `server/controllers/AuthController.js`, req 1).** The password is checked against the user, inactive accounts and advisors outside the advising system are refused, and the session is regenerated before the user id is stored in it, so an old session id can never be reused after sign-in. Errors are thrown with a status code and turned into the `{ success, data, error }` envelope by `ErrorHandlerMiddleware.js`.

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

**Protecting pages by role (client, `client/src/components/RequireRole.jsx`).** Every page in `App.jsx` is wrapped in `RequireRole`. It waits for the session check, sends signed-out users to the sign-in page (remembering where they were going), and sends a user with the wrong role to their own home page instead of showing a page they may not use. The server checks the role again on every request.

```jsx
export default function RequireRole({ roles, children }) {
  const { user, status, refresh } = useAuth();
  const location = useLocation();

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
    return <Navigate to={getHomePath(roleKey)} replace />;
  }

  return children;
}
```

Used in `App.jsx` like this:

```jsx
<Route
  path="/admin/terms"
  element={
    <RequireRole roles={['administrator']}>
      <AcademicTermsPage />
    </RequireRole>
  }
/>
```

<!-- Other squads: add your snippets below, each under its own "### Squad …" heading. -->

## Installation

<!-- 0.5 marks. What needs to be installed to run the project. -->

TODO. The two sub-projects are installed and run independently:

```bash
cd server && npm install && npm run dev
cd client && npm install && npm run dev   # once the client is filled in
```

## API References

<!-- 1 mark. At least 5 routes. Routes live in server/routes/ and are mounted under /api by server/index.js. -->

Every response uses the same envelope: `{ "success": true, "data": …, "error": null }` on success and `{ "success": false, "data": null, "error": "message" }` on failure. The API uses cookie sessions: sign in first, then send the session cookie with every request (Postman keeps it automatically).

### Squad A: Foundation

#### `POST /api/auth/login` (req 1)

Signs a user in and starts a session. Open to everyone (no session needed).

| | |
|---|---|
| Body | `{ "email": "admin.test@guc.edu.eg", "password": "…" }` |
| `200` | `{ "success": true, "data": { "userId": "…" }, "error": null }`, plus the `Set-Cookie` session cookie (`connect.sid`, HTTP-only, 1 day) |
| `400` | Email or password missing |
| `401` | Wrong email or password |
| `403` | The account is inactive, or the advisor is not in the advising system |

#### `POST /api/academicTerms` (req 16)

Creates an academic term. **Administrator only.**

| | |
|---|---|
| Body | `year` (whole number), `season` (`Winter`, `Spring` or `Summer`) and six ISO 8601 dates: `termStart`, `termEnd`, `teachingStart`, `teachingEnd`, `advisingDeadline`, `normalSwapDeadline` |
| `201` | The created term |
| `400` | A field is missing or invalid, or the dates are out of order: the term must end after it starts, the teaching period must sit inside the term, and both deadlines must fall within the term |
| `401` | Not signed in |
| `403` | Signed in, but not an Administrator |
| `409` | A term for that year and season already exists |

Example body:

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

<!-- Other squads: add your routes below, each under its own "### Squad …" heading. -->

## Tests

<!-- 1 mark. Screenshots of at least 5 passing Postman tests (Postman is the project's only test tool; see server/postman/README.md). -->

The tests are in `server/postman/USMS.postman_collection.json`. To run them: start the server on a freshly seeded database (`cd server && npm run seed && npm run dev`), import the collection into Postman, fill in the login variables (`adminEmail`, `adminPassword`, and the other roles' `…Email` / `…Password`) with seeded accounts, then run a folder with the Collection Runner. The same folders also run from the command line with [Newman](https://github.com/postmanlabs/newman), Postman's collection runner, passing the login variables with `--env-var`:

```bash
npx newman run server/postman/USMS.postman_collection.json --folder "Create term (req 16)" \
  --env-var adminEmail=… --env-var adminPassword=…   # and the other roles' …Email / …Password
```

### Squad A: Foundation

The screenshots below are Newman runs of the two folders against a freshly seeded database.

**Create term (req 16): `academicTerms / Create term (req 16)`, 16 requests.** Creates a term with all six dates and checks every date is stored as sent, then checks each rule is refused: a missing date, an invalid date and dates out of order (`400`), a duplicate term (`409`), every non-Administrator role (`403`) and no session (`401`).

![Newman run of the Create term (req 16) folder: 16 requests and 49 assertions, 0 failed](docs/postman/squad-a-create-term.png)

**Update term (req 17): `academicTerms / Update term (req 17)`, 19 requests.** Changes only the two deadlines and checks nothing else moved, then checks the refusals: a malformed id (`400`), an unknown id (`404`), no field to update, clearing a date, an invalid date or a teaching end after the term end (`400`), renaming onto an existing term (`409`), every non-Administrator role (`403`) and no session (`401`).

![Newman run of the Update term (req 17) folder: 19 requests and 59 assertions, 0 failed](docs/postman/squad-a-update-term.png)

<!-- Other squads: add your test screenshots below, each under its own "### Squad …" heading. -->

## Contribute

<!-- 0.25 marks. How others can contribute. Writing that the project is perfect is not acceptable. -->

TODO

## Credits

<!-- 0.25 marks. Every online source used for help, INCLUDING YouTube videos. -->

TODO

## License

<!-- 0.25 marks. Include the licenses of third-party services used (the brief's example: if Stripe is used, the Apache 2.0 license must be included). -->

TODO
