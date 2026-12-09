<!--
  postman/README.md

  Where the team's Postman collection lives. Postman is the ONLY API testing
  tool on this project: no Jest, no automated suite, no __tests__ folders.

  Deliverable: keep USMS.postman_collection.json in this folder current.
-->

# Postman collection

- Build one shared collection with a folder per API resource, and keep the base URL and the session cookie in Postman environment variables rather than hard-coding them in requests.
- Whenever the collection changes, export it (Postman: File → Export) as `USMS.postman_collection.json` into this folder so it is versioned with the code.
- A requirement card on the sprint board can only move to **Done** once its files are Done **and** its endpoints pass in Postman.
- The graded README (10 marks, evaluated with Sprint 2) draws on this collection: at least 5 documented routes (*API References*) and screenshots of at least 5 passing Postman tests (*Tests*).
- The API uses cookie sessions, so send `POST /api/auth/login` first. Postman keeps the session cookie for later requests to the same host.

- Exam timetabling (Sprint 3) adds its folders to the same collection, starting with `rooms`. They need the seed's exam rooms, so run `npm run seed` after pulling. The `rooms` folder adds one room named `PM <timestamp>` per run and leaves it deactivated. The `examPeriods` folder checks who may change exam periods (the Coordinator; the Administrator only views them) on the seed's Winter 2026 Final, and writes nothing.

- "Suggest a draft" (`advisingSchedules` folder, Sprint 3) uses only Hana Tarek (54-12727, seed S27), so run `npm run seed` once after pulling it. The first run fills her draft from empty; later runs find it full and change nothing, and pass too.

TODO: agree where the Postman test screenshots for the README are stored. No folder exists for them yet.
