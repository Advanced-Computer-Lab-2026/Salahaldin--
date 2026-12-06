# Sprint 2 evaluation guide: accounts and prepared cases

Everything below comes from `server/seed/seed.js`. Load it with:

```
cd server
npm run seed
```

> ⚠️ `npm run seed` **wipes the database `server/.env` points at** before inserting. On the shared Atlas database, agree on a time with the team first.
> Re-seed shortly before the evaluation. Each demo uses up its case: an approved request stays approved, and a completed swap stays completed. To run a demo again, re-seed.

**Password for every account:** `usms1234`

**Email pattern:**
- staff: `first.last.test@guc.edu.eg`;
- students: `first.last.test@student.guc.edu.eg`.

The `.test` tag keeps OTPs and emails away from real people. The two exceptions are real team inboxes, used to show emails really arriving:
- `hadwa.hassan@guc.edu.eg`;
- `ahmed.roushdy@student.guc.edu.eg`.

**Dates:** the current term is **Winter 2026**. Its advising and swap deadlines are both **20 Dec 2026**, so deadline-gated actions still work during the evaluation.

---

## 1. Accounts

### Staff

| Role | Name | Email | Notes |
|---|---|---|---|
| Administrator | Omar Sherif | `admin.test@guc.edu.eg` | |
| Coordinator | Laila Mansour | `coordinator.test@guc.edu.eg` | Decides every request |
| Advisor | Nour Hassan | `nour.hassan.test@guc.edu.eg` | In the advising system |
| Advisor | Karim Fawzy | `karim.fawzy.test@guc.edu.eg` | Tamer Hossam (exit exam), Ahmed Samir, Nada Khaled |
| Advisor | Mona Saleh | `mona.saleh.test@guc.edu.eg` | Omar Tamer, Farah Hesham |
| Advisor | Tarek Adel | `tarek.adel.test@guc.edu.eg` | Hassan Wael, Salma Yasser, Malek Hosny, Rania Sobhy, Mostafa Ragab |
| Advisor | Salma Ibrahim | `salma.ibrahim.test@guc.edu.eg` | Karim Nabil, Layla Mahmoud, Ola Fahmy, Sherif Nagy, Hazem Lotfy, Mai Ezzat |
| Advisor | **Dina Samir** | `dina.samir.test@guc.edu.eg` | **The Sprint 2 demo students** (sections 5–9) |
| Advisor | Hany Mostafa | `hany.mostafa.test@guc.edu.eg` | Not in the advising system: use for **add an advisor** (req 11) |
| Advisor | Hadwa Hassan | `hadwa.hassan@guc.edu.eg` | Real inbox, not in the system: add or remove her to show the **emails** (req 13) |
| Advisor | Rania Gaber | `rania.gaber.test@guc.edu.eg` | Removed advisor; her past actions remain in the history (req 12) |

### Advising students
26 accounts, listed in the following sections.
- **Deactivated** (req 10): Mariam Adel (`mariam.adel.test@student.guc.edu.eg`).
- **Probation:** Youssef Ali, Nada Khaled, Mai Ezzat.

### Normal students

| Name | Semester / group | Use for |
|---|---|---|
| Malak Tarek | CS 3 / 1 | Has an **Open** swap request (groups 2 or 3) |
| Ziad Khaled | CS 3 / 1 | **Submit** a swap request (req 35) |
| Adam Fady, Jana Walid | CS 3 / 2 | Can **complete** Malak's request |
| Yara Nabil, Hamza Samy | DMET 3 / 3 | Can complete it too (same courses in semesters 1–4); Yara has an **Expired** request |
| Lina Sherif | CS 3 / 1 | **Completed** a swap with Jana Walid |
| Rana Amr | CS 5 / 1 | **Withdrawn** request; **non-matching** (semester 5 courses) |
| Mohamed Saad, Farida Nasser | CS 1 / 1 | **Open** requests: complete one, withdraw the other |
| Seif Ahmed | CS 1 / 2 | Can **complete** Mohamed's or Farida's request |
| Omar Hatem | CS 1 | **No schedule** yet |
| Salma Fathy | CS 3 | **Deactivated** |
| Ahmed Waleed | CS 5 / 2 | Real inbox `ahmed.roushdy@student.guc.edu.eg` (OTP, req 2) |

---

## 2. Course offerings

- **Terms:**
  - previous: **Spring 2026** (45 offerings);
  - current: **Winter 2026** (49 offerings);
  - future: Spring, Summer and Winter 2027, with no offerings. Use them for **duplicate offerings** into Spring 2027 (req 24).
- **Prerequisites:** 44 courses have one. For example, CSEN 503 requires CSEN 301.
- **Multiple slots:** every lecture runs in two lecture groups, and every course has several tutorial and lab groups.
- **Unpublished offering:** CSEN 915 (Winter 2026) can't be scheduled until it is published (req 27).
- **Full slot:** CSEN 301 **tutorial 3**.
- **Last seat:** CSEN 301 **tutorial 2**.
- **Conflicting slots:** for Salma Hany (section 5), MATH 501 **tutorial 1** overlaps CSEN 301 **lecture 1** (Wednesday 10:00).

## 3. Normal students and swaps (req 31–39)

| Demo | Who | What happens |
|---|---|---|
| View schedule, PDF download, calendar sync (req 31–33, 49, 116) | Any normal student, e.g. Malak Tarek | |
| Eligible groups (req 34) | Ziad Khaled | Groups 2 and 3 are listed; DMET group 3 counts because the courses are the same |
| Submit (req 35) | Ziad Khaled | Pick group 2 or 3 |
| See open requests, identity hidden (req 36) | Adam Fady (Malak's request) or Seif Ahmed (Mohamed's and Farida's) | |
| Non-matching | Rana Amr | Sees none of them |
| Complete (req 37) | Seif Ahmed completes **Mohamed Saad**'s, or Adam Fady completes **Malak Tarek**'s | Both students exchange groups and every slot |
| My requests, all four statuses (req 38) | Malak (Open), Jana and Lina (Completed), Rana Amr (Withdrawn), Yara Nabil (Expired) | |
| Withdraw (req 39) | **Farida Nasser** withdraws her Open request | |

## 4. Advising situations

| Situation | Student (advisor) | Show |
|---|---|---|
| Probation | Youssef Ali, Nada Khaled, Mai Ezzat | Lower allowance; no extra hours (Mai's request can't be approved) |
| Mandatory courses (failed or unattended) | Ahmed Samir (CSEN 503), Omar Tamer (4 failed), Salma Hany (CSEN 301) | Mandatory list and course selection (req 61–63) |
| Bachelor project | Malek Hosny (Tarek) | Semester 9: add the project in Winter (req 59–60) |
| Bachelor project refused | Rania Sobhy (Tarek) | Semester 7: refused in Winter, allowed in Spring |
| Extra-hours eligible, not graduating | Ola Fahmy (Salma Ibrahim) | 24 h draft: PHYSP 301 (+2 h) is allowed; CSEN 914 (+4 h) is refused (over +3) |
| Extra-hours eligible, graduating within a year | Sherif Nagy (Salma Ibrahim) | Accepted plan: up to 34 h |
| Exit exam eligible, no request yet | Tamer Hossam (Karim Fawzy) | One failed course left (CSEN 603): Karim requests it (req 108) |

## 5. Schedules (req 62–82)

| Status | Students |
|---|---|
| No schedule | Youssef Ali, Tamer Hossam, Omar Galal, Rana Sami |
| **Incomplete draft** | **Salma Hany** (Dina): CSEN 301 and MATH 501 have no slots. See the walkthrough below |
| Complete drafts | Malek Hosny, Rania Sobhy (Tarek); Ola Fahmy, Sherif Nagy (Salma Ibrahim) |
| Ready for Student Review | Ahmed Samir (Karim); Mostafa Ragab (Tarek). Mostafa can be **processed** (req 81) |
| Change Request Pending | Nada Khaled (Karim); Youssef Hamdy, Nourhan Adel, Hoda Mansour (Dina) |
| Pending Approval (extra hours) | Omar Tamer (Mona); Hazem Lotfy, Mai Ezzat (Salma Ibrahim) |
| Awaiting Payment Choice | Farah Hesham (Mona); Mariam Sobhi, Ahmed Fouad (Dina) |
| Deferred to Next Installment | Hassan Wael (Tarek) |
| Ready to Process | Salma Yasser (Tarek): can be **processed** |
| **Processed** | Karim Nabil (Salma Ibrahim): download, calendar sync, **reopen** (req 82) |
| Reopened | Layla Mahmoud (Salma Ibrahim): mark Ready again, then process |

**Salma Hany walkthrough** (as Dina Samir), tested end to end:
1. Assign CSEN 301 **lecture 1**.
2. Assign **tutorial 3** → refused: *full*.
3. Assign **tutorial 2** → accepted: the *last seat*.
4. Assign **lab 2**.
5. Assign MATH 501 **lecture 1**.
6. Assign **tutorial 1** → refused: *overlaps CSEN 301 lecture 1*.
7. Assign **tutorial 2** → validation now shows no issues.
8. Mark the schedule **Ready for Student Review**.

## 6. Requests: pending ones to decide live

| Type | Approve | Reject | Withdraw | Already resolved (history) |
|---|---|---|---|---|
| Slot change (req 40–48) | **Youssef Hamdy** (Dina) | **Nourhan Adel** (Dina) | **Hoda Mansour** withdraws as the student | Ahmed Samir: Approved and Rejected; Layla Mahmoud: Withdrawn; Nada Khaled: Pending (Karim) |
| Mandatory-course removal (req 64–69, Coordinator) | **Youssef Hamdy**, CSEN 503 | **Nourhan Adel**, DMET 501 | — | Farah Hesham: Approved; Omar Tamer: Rejected |
| Extra hours (req 83–96, Coordinator) | **Hazem Lotfy** | **Mai Ezzat** (approving is refused: probation) | **Omar Tamer**: Mona withdraws it | Karim Nabil: Rejected; Ahmed Samir: Withdrawn |
| Exit exam (req 108–109, Coordinator) | **Omar Galal**, CSEN 603 | **Hassan Wael**, CSEN 602 | — | Salma Yasser: Approved; Rana Sami: Rejected |
| Graduation plan (req 113, Coordinator) | **Omar Galal** | **Rana Sami** | — | See section 8 |
| Swap (req 35–39) | Complete Mohamed Saad's or Malak Tarek's | — | Farida Nasser | Completed, Withdrawn, Expired (section 3) |

New requests can be created live:
- a slot change from Ahmed Samir;
- extra hours for Ola Fahmy or Sherif Nagy;
- an exit exam for Tamer Hossam;
- a swap from Ziad Khaled.

## 7. Payments (req 90–102)

| Situation | Student | Show |
|---|---|---|
| Awaiting payment, **sufficient wallet** (EGP 6,400) | **Farah Hesham** | Choose Pay Now, pay from the wallet; the receipt PDF (req 94) |
| Awaiting payment, **insufficient wallet** (EGP 0) | **Mariam Sobhi** | Wallet pay is refused ("Insufficient wallet balance"); switch to the next installment and **defer**; the confirmation PDF and the status history (req 95) |
| **Failed card payment** | **Ahmed Fouad** | His failed attempt is listed; **retry** (req 93) |
| Paid | Salma Yasser (wallet, after a failed card attempt); Omar Galal (card, Spring 2026) | |
| Deferred charges | Hassan Wael, Malek Hosny, Mostafa Ragab (Spring 2027 installment); Rana Sami (Summer 2026) | |
| Refunded / cancelled | Farah Hesham, Salma Yasser (refunded); Karim Nabil (deferred charge cancelled) | |
| **Reverse a charge** (req 102, Coordinator) | e.g. Hassan Wael's deferred charge | The student is notified |

Financial records (req 98–101, 127): Coordinator → financial records. You can search, filter by status (Paid / Deferred / Failed / Refunded / Cancelled), method and date, open a record, and export a PDF.

## 8. Graduation plans (req 103–115)

| Status | Student (advisor) |
|---|---|
| Draft (private to its advisor) | Hassan Wael (Tarek) |
| **Submitted, valid** | **Omar Galal**, **Rana Sami** (Dina): accept one, reject the other |
| Submitted, breaks today's rules | Salma Yasser (Tarek): accepting it is refused and the problems are listed |
| Accepted | Karim Nabil (Salma Ibrahim), Sherif Nagy (Salma Ibrahim) |

After a decision, the student sees the plan (req 114). Omar Galal's and Rana Sami's plans are **built when seeding** from the server's own rules, so they stay valid whatever the catalogue holds.

## 9. History and reports

- **Schedule activity history** (req 123–126; Coordinator, or an Advisor for their own students):
  - 18 entries: Processed and Reopened;
  - from February, March, July and September 2026;
  - performed by 6 advisors and the Coordinator, for 11 students;
  - try: filter by **Reopened**, by the date range **2026-02-01 to 2026-03-31**, search **"Dina"** or a student ID; then **export**.
- **Financial records:** 11 records across all statuses and methods (section 7).
- **Alerts** (req 5, 117–121): 38 notifications across students, advisors, the Coordinator and the Administrator. The Coordinator has pending-action alerts for every request type. Every student who sat the Winter 2026 midterms also has a read "midterm exam timetable is published" alert (section 10).

## 10. Exam timetabling (Sprint 3)

The seed builds the Winter 2026 exam periods with the app's own generator, so the rooms, pins and change log are what the app would write itself.

| Period | Dates | State |
|---|---|---|
| Midterm | 7–19 Nov 2026 (over) | Generated and **Published (V1)** on 25 Oct. Students see it now |
| Final | 16–28 Jan 2027, 25 Jan a holiday | **Generated, not published.** One clash is prepared for the demo |

Exam rooms: the 28 real ones (Exam Hall 1–3, C7.01, C7.02, D1.001–D1.003, H1–H20; 3,250 seats in a session), plus **H21**, inactive.

**The prepared case: Karim Nabil** (`karim.nabil.test@student.guc.edu.eg`, DMET 9, Processed schedule).
- He is on **CSEN 913's second-chance list** ("Missed the midterm: medical excuse", added by the Coordinator).
- The Coordinator **moved DMET 902 into CSEN 913's session** ("Instructor away on the original date", confirmed). Karim is the only student who takes both, so on that day he has two finals at once and then his second-chance midterm.
- The Final's clash report therefore shows **1 clash** and **1 second-chance overload**, both his. Nothing else.

**Walkthrough** (one Administrator, one Coordinator, one student). The exam screens are not built yet, so this runs on the API (`/api/examPeriods`, `/api/examSchedules`, `/api/calendarIntegration/exams/sync`):
1. **Karim**: `GET /examSchedules/mine` gives his **Midterm** timetable (V1). The Final is not published yet, so it isn't offered.
2. **Administrator** (`admin.test@guc.edu.eg`): `GET /examPeriods` → the Final. `GET /:id/clashes` names Karim. `GET /:id/timetable/download` gives the PDF: one page per exam day, footer "Not published".
3. **Coordinator** (`coordinator.test@guc.edu.eg`): `GET /:id/exams/<CSEN 913>/options` (12 sessions fix the clash). `GET .../preview?date=&session=` for one of them: Karim's clash resolved, the second-chance midterm moving with the final. `PATCH /:id/exams/<CSEN 913>` with `{ date, session, reason }`. `GET /:id/exams/<DMET 902>/history` shows the earlier move.
4. **Administrator**: the clash report is now empty. `POST /:id/publish`: the Final becomes **V1** (each period counts its own versions), and every student with a Final exam gets an alert.
5. **Karim**: `GET /examSchedules/mine` now gives the Final, with CSEN 913 twice (final + second-chance midterm, same day). `GET /examSchedules/mine/download` gives the PDF. With Google set up (section 11), `POST /calendarIntegration/exams/sync` adds the exams to his calendar.
6. **Coordinator**: move any exam again. The Final stays published, its version goes up to V2, and only that exam's students get an alert.

To show the refusals:
- move an exam into another exam's session that shares students, without `confirm: true`: 409, with the impact in the body;
- publish the Final a second time: 409 "already published";
- `GET /examSchedules/mine?kind=Final` before step 4: 404 "Exam timetable not published yet";
- create a Midterm for a Summer term: 400; add a second-chance student in the Midterm: 400.

*Checked on a fresh seed* (6 Dec 2026), with requests that change nothing: step 1, step 2, step 3 up to the move (options, preview, history, second-chance list) and the refusals all behave as written. The move, the publish and steps 5–6 were left for the demo, since they use up the case.

## 11. Integrations: set these in `server/.env` before the evaluation

| Feature | Variables | Notes |
|---|---|---|
| Email: OTP (req 2), advisor added/removed (req 13), probation warning (req 118) | `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Use the real inboxes above to show delivery |
| Google Calendar sync (req 116) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Sync a processed schedule, e.g. Karim Nabil's, and his published exams (section 10) |
| Card payments, Stripe sandbox (req 91, 93) | `STRIPE_SECRET_KEY` (must start with `sk_test_`); `API_PUBLIC_URL` when the API isn't on `http://localhost:5000` | Without it, a card payment answers 503 and nothing is charged. Stripe test cards: `4242 4242 4242 4242` (succeeds), `4000 0000 0000 0002` (declined) |

Without these, the server starts, but only the features that don't need them work.

---

*Checked before writing this guide:*
- every action in sections 3 and 5–9 was rehearsed through the API on a fresh seed (41 checks, all passed);
- the Salma Hany walkthrough was run end to end;
- the whole Postman collection gives the same results with this seed as with the previous one.
