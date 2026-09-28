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

TODO

## Tech/Framework used

<!-- 0.5 marks. Explain the technologies used: the MERN stack and anything else. -->

TODO

## Features

<!-- 1 mark. List all the features of the system. The Sprint 3 extra features are not needed here. -->

TODO

## Code Examples

<!-- 1 mark. At least 5 snippets of functions. -->

TODO

## Installation

<!-- 0.5 marks. What needs to be installed to run the project. -->

TODO. The two sub-projects are installed and run independently:

```bash
cd server && npm install && npm run dev
cd client && npm install && npm run dev   # once the client is filled in
```

## API References

<!-- 1 mark. At least 5 routes. Routes live in server/routes/ and are mounted under /api by server/index.js. -->

TODO

## Tests

<!-- 1 mark. Screenshots of at least 5 passing Postman tests (Postman is the project's only test tool; see server/postman/README.md). -->

TODO

## Contribute

<!-- 0.25 marks. How others can contribute. Writing that the project is perfect is not acceptable. -->

TODO

## Credits

<!-- 0.25 marks. Every online source used for help, INCLUDING YouTube videos. -->

TODO

## License

<!-- 0.25 marks. Include the licenses of third-party services used (the brief's example: if Stripe is used, the Apache 2.0 license must be included). -->

TODO
