# Board audit: maps, fixes and remaining differences

Rule 0a: the board is the spec. Each page was shot beside its board at 1440 and 390 with real fonts (`<id>-1440.png`, `<id>-390.png` in this folder; board on the left, page on the right).

Legend: **same** = matches the board · **fixed** = was different, now matches · **kept** = still different, reason given.

## 1. Phase A shell (Rules, Phone, and the shell on every board)

| Board section | Page section | Result | Reason |
|---|---|---|---|
| Top bar (logo, term, path, bell, user, Log out) | `Shell` top bar | same | |
| Menu and rail, sub-items, counts | `Shell` rail, `config/navigation.js` | fixed | Recent students in capitals as on every board (the old shell test expected them as typed); Swap sub-item renamed "My swap requests"; New swap request now lights "Swap groups"; advising "Slot changes" opens its own page |
| Page head (title, chip, subtitle, next box, actions) | `PageHead` | fixed | On phones the title row wraps instead of squeezing the title into a vertical strip; next box sits right |
| Page head with folder tabs (Plans, Inbox, Group swap) | `PageHead tabs=` | fixed | Tabs now sit inside the head and join the window below; subtitle beside the title when there is no action; neutral tab counts; the active tab scrolls into view on phones |
| Deadline card | `Shell` deadline card | same | |
| Floppy | `Shell` Floppy | same | |
| Toast | `Toast` | same | |

## 2. Phase B shared parts

| Board section | Page section | Result | Reason |
|---|---|---|---|
| FilterBar (search, inline filters, More filters, chips, Clear all) | `FilterBar` | fixed | "Hide filters" shows only with two or more filters (a search plus one filter has no toggle on the boards) |
| Folds and Collapse all | `Fold`, `CollapseAll` | same | Collapse all only with 3 or more folds |
| WeeklyCalendar and `.wk` | `WeeklyCalendar` | same | |
| Board sections (`.sect`) | theme `.win>.sect` | fixed | The board's section padding and divider were missing, so fold heads sat on the window edge |
| Record tabs | `RecordTabs` | same | Phone shows the Section select, as on the Phone board |
| Index card, GPA plate, folder tree, timeline, slip, ID card | `components/paper/*` | fixed | Index card trailing blank row only when asked; GPA plate info pair; folder tree lists only non-empty folders, shows hours to place, phone hours on one line |
| Status history (board 11 timeline) | `ExtraHoursStatusHistory compact` | fixed | The advisor's details page shows a vertical timeline (newest first, current state on top) instead of two wide tables |
| Data table row link | `DataTable` | fixed | `pickOpens` adds the › box to pick rows |

## 3. H1–H5

| Board | Board section | Page section | Result | Reason |
|---|---|---|---|---|
| H1 Swap groups | Groups table: Group, Days with classes, Sessions, Days off, + Show week | `SwapGroupsPage` | fixed | Columns rebuilt from the slots; Show week / Hide week toggle; "Lectures with" and credit hours moved into the week window so nothing is lost |
| H1 New swap request | Your week, groups you want, Send | `NewSwapRequestPage` | same | |
| H1 My swap requests | Count caption, Newest first, table | `MySwapRequestsPage` | fixed | No window title bar; filters only from 6 requests; no "(0)" counts; header "Groups you asked for". Kept: "Moved into" column (requirement) |
| H1 Requests to accept | Count caption, table | `RequestsToAcceptPage` | fixed | No window title bar; no ▴ in the header. Kept: Courses column |
| H2 My slot changes | Own page under My schedule | `MySlotChangesPage` (new, `/advising/schedule/slot-changes`) | fixed | Was a section at the bottom of My schedule; now its own page with the schedule chip and "waiting for a reply" box |
| H2 My slot changes (phone) | All / Pending / Approved / Rejected / Withdrawn | `MySlotChangeRequests` | fixed | A theme phone rule hid every quick-view row, so the filter vanished on phones; it now scrolls |
| H3 List | Tabs, filters, table | `SlotChangeInboxPage` | fixed | Tabs in the head. Kept: Student's note column (asked for in review) |
| H3 Pending request | What they asked, New group, Student | `SlotChangeRequestPage` | fixed | The current-slot row used class `cur` (the blinking cursor) and blew up to a huge blank block; renamed. Section padding added. "Your turn:" laid out inline |
| H4 Slots | Slots window | `ScheduleBuilderPage` slots window | same | |
| H5 Process | Before processing check list | `BuilderProcess` | fixed | Each check is a light, a label and a description on its own line (earlier class clash with `.chk`) |

## 4. Advisor pages

| Board | Board section | Page section | Result | Reason |
|---|---|---|---|---|
| 1 Advising students | List, quick views | `AdvisingStudentsPage` | same | |
| 2 Status | Status column, next step | `StatusCell` | same | |
| 3 Record · Overview | Facts row, summary, mandatory candidates | `AdvisingDetailsPage` | fixed | Facts row (ID, major · semester, advisor, reason) in the head; schedule chip; no repeated details |
| 3 Record · Schedule | Mandatory and Other courses tables, windows, Bachelor project fold, Save draft, preferences and lights on the right | `ScheduleBuilderPage` | fixed | Rebuilt; check lights fit their boxes |
| 3 Record · Schedule (phone) | Head actions | `ScheduleBuilderPage` pinned bar | fixed | Phones hid the head actions and facts row, but the pinned bar carried only the main action: Schedule history, Reopen and the slot-change link were lost. The bar now carries them all; the facts row stays |
| 3 Record · Records | Folds per group, 2 rows then more | `RecordsFolds` | fixed | |
| 3 Record · Graduation (also N1) | Folder tree, checks before you submit, footer, Your turn box, exit exam | `GraduationPlanPage` | fixed | "Saved" said once; missing folder shows hours to place; select errors tied to the field; the four checks sit between the plan and the buttons, which now sit inside the plan fold; the head shows the next step as "Your turn" |
| 9 Schedule builder list | Hours bar, problems, last update | `ScheduleBuilderListPage` | fixed | Hours as a bar; Not Started allowance from the advising summary |
| 10 Plans & requests | Tabs in head, table, Withdraw… | `PlansRequestsPage` | fixed | Tabs in the head; Withdraw… in its own column |
| 11 New extra-hours request | Courses, bar, Before you send | `ExtraHoursRequestFormPage` | fixed | Bar drawn with cells, no inline styles; next box in the head |
| 11 Request details | Slip, then one split window: Courses and cost with Eligibility under it, Status history on the right | `ExtraHoursRequestPage` (advisor) | fixed | Full-width slip; one split window with plain section headings instead of three striped windows; cost columns Course / Hours / Cost type / Per hour / Subtotal; eligibility as a check list |
| N1 Graduation | see Record · Graduation | | same | Checks before you submit and the Your turn box come from this board |
| N2 Advisor plans | Tabs in head, filters, table | `AdvisorPlansPage` | fixed | Tabs in the head; no Hide filters toggle |

## Remaining differences and their server reason

| Where | Board shows | Page shows | Server reason |
|---|---|---|---|
| Schedule tab | Discard draft | no Discard | No endpoint deletes a draft schedule |
| Preferences | The named day off | A count of days off | Preferences store only the number of days off |
| GPA plate | "Good standing" | "GUC scale, lower is better" | No academic-standing field |
| Graduation tree | A folder for the current term | Upcoming terms only | Graduation terms come only from upcoming terms |
| Schedule builder list | Credit-hours allowance from the draft | Allowance from the advising summary for Not Started | `GET /advisingSchedules/:id/credit-hours` needs a draft |
| Lists and slips | "2 min ago" | Absolute dates | Timestamps only; kept absolute so they stay true without a live clock |

## Kept because a requirement or rule needs it

- Phone board 3 drops Choose mandatory courses, Request a removal and the course list / timetable toggle. They stay: requirements ask for them.
- Extra-hours form keeps its What happens list (there is no confirm window to hold it).
- Graduation tree keeps "offered in" and the Move to… selects (season rule; keyboard moves).
- My swap requests keeps "Moved into"; Requests to accept keeps "Courses"; slot-change list keeps "Student's note".
- Record · Graduation: the board shows Collapse all, but the tab has only two folds (plan and exit exam), and the rule allows Collapse all only from three.
- Schedule tab on phones keeps the main action in a pinned bar under the page, so it stays reachable while scrolling a long draft.
- Slot-change request head shows the disabled Approve reason as a ReasonBox (rule: a disabled button shows `.why`), where the board shows a plain next box.

## 5. Coordinator pages

### N7 Pending work (`PendingWorkPage`, `/coordinator/pending`) — built

Shot: `N7-pending-1440.png` (board left, page right).

| Board section | Page section | Result | Reason |
|---|---|---|---|
| Head: title, Refresh, subtitle "term · every student, worked out from what was done · updated time" | PageHead | fixed | Board subtitle; the update time moved into it |
| "Your turn: N requests wait for a coordinator." | PageHead box | fixed | Added; "nothing waits for a coordinator." when there is none |
| No KPI row | — | fixed | The facts row was removed |
| Waiting on you strip, zero cards hidden, "No request waits for a coordinator right now." | First section of the window | fixed | Added; each card opens its inbox tab |
| Filters: search, Workflow status, Advisor; More: Blocking step, Student type, dates | FilterBar | fixed | Blocking step and the date range added; Request awaiting action and Something waiting dropped (Group by request type and "Nothing blocks it" cover them). The date fields are labelled "Last update from / to" because they filter on the last update, not on a submission |
| Group by row with "shown of total" | Caption row | fixed | |
| Groups as folds in one window, Advising first, "N your turn" / "N waiting on you" chip | `Fold` per group | fixed | Status-count chips removed; no Collapse all (at most 2 folds by student type; the board shows none by request or advisor either) |
| By advisor: each advisor, No advisor, Normal students (no advisor) | | fixed | Normal group added |
| By request type: board groups and No request waiting | | fixed | Extra hours payment stays as its own group (server type) |
| 5 rows, then Show all N | | fixed | |
| Columns: Student, Advisor (No advisor in red), Workflow status, Blocking step with "Your turn:", Waiting, Last update, › | `DataTable` | fixed | Workflow status is wide enough for "Deferred to next installment" |
| Status chip colours: Schedule Assigned plain, Schedule Not Assigned red | `statusChips.js` | fixed | Only normal students have these. Not Started stays blue as on board 1 |
| Empty: "No student matches." + Clear all | | fixed | |
| Normal group summary | | kept | "group swaps this term: N open, N completed" stays (requirement asks for open and completed swaps) |
| Rail: Pending work 10, Requests inbox 10, Slot changes 3 | Same counts | fixed | Slot changes count as coordinator work everywhere (strip, Your turn, menu, inbox): a coordinator can decide them (`POST /slotChangeRequests/:id/decide`) |
| Deactivated students | Red Deactivated chip | kept | Server field `isActive` |

### Requests inbox (boards 12, N3, N4) — map for approval

Shots of the pages before the change (board left, page right): `12-inbox-removals`, `12-removal`, `12-inbox-extra`, `12-extra`, `N4-exit-list`, `N4-exit-pending`, `N4-exit-done`, `N3-plans-list`, `N3-plan`, `N3-plan-done` (all `-1440.png`). Slot changes were done under H3.

#### Shared head and tabs (all five lists)

| Board section | Page now | Result | Change / reason |
|---|---|---|---|
| Subtitle "Requests from advisors and students that need you" | "…that need a coordinator's decision." | different | Use the board's words |
| Tab "Course removals" | "Removals" | different | Board label |
| Caption "N of M requests" + sort note ("Pending first, then newest") | "N requests" + "Newest first" | different | Board caption; pending (Submitted for plans) first, then newest |
| No footer | Footer "Updated 09:07 · Refresh" | different | Remove it: the board has none, and the list reloads when you come back to it |
| "Status · next step" column: chip, then "Your turn: …" on pending rows, or what happened ("Done. The course stays mandatory.", "Approved · paid from the wallet.") | Status chip only | different | Add the next step |

#### 12 Course removals list

| Board section | Page now | Result | Change / reason |
|---|---|---|---|
| Columns: Student, Course, Requested by · reason, Submitted, Status · next step, › | Reason in its own column; advisor email under the name | different | Reason goes under the advisor on one line, cut with … and the full text on hover. Email stays searchable |
| Filters inline: Advisor, Status, Submitted (Last 7 days / Last 30 days) | Status, Advisor; More: Submitted from / to | different | Board presets, sent as `submittedFrom`. The from / to range stays under More filters so any range can still be picked |

#### 12 Course removal request

| Board section | Page now | Result | Change / reason |
|---|---|---|---|
| Head: "Course removal request", chip, "From Mona Saleh · 17 Nov, 09:40", Your turn box | "Remove CSEN 601", chip and date under the head | different | Board head |
| Left: form "Course removal request · copy for the coordinator" (Student, Advising reason, Course, Offered in, Reason, Requested by / Date / Decision stamp line, Advising details → / Academic history →) | Request and Student windows side by side | different | One form, like the advisor's copy on board 11 |
| Right pane "Your decision": Approve / Reject cards saying what each does, Response note (Required), Confirm… with the reason it is off | Note box and red Reject / green Approve buttons | different | Board pane; Confirm… opens "Confirm your decision" with What happens. Red and green main buttons break the amber-only rule |
| — | Blue note "No unprocessed schedule of this student holds CSEN 601 right now…" | kept | Server field; it moves into the Approve card's text |
| Decided: stamp on the form's Decision line, note slip | Coordinator decision window | different | As on the decided exit exam |

#### 12 Extra hours list

| Board section | Page now | Result | Change / reason |
|---|---|---|---|
| Columns: Student, Courses · hours (codes, then "6 hours · 11,500 EGP"), Requested by, Submitted, Decision · settlement (one chip + next step), › | Course code chips, Hours, Requested by, Submitted, Decision, Settlement | different | Board columns: one chip (Pending / Rejected, or the settlement once approved) with "Approved · …" under it |
| Filters: Requested by, Coordinator decision; More: Settlement option, Settlement status | Requested by, Decision, More filters | different | Board filters and labels |

#### 12 Extra-hours request (coordinator)

| Board section | Page now | Result | Change / reason |
|---|---|---|---|
| Head: title, chip, "Farah Hesham · 51-10606 · from Karim Fawzy · 18 Nov, 21:05", Your turn box | Subtitle plus separate Decision / Settlement chips | different | Board head |
| Collapse all, then one split window: folds Courses and cost (receipt with total), Eligibility checks · saved when sent (✓ list), Settlement | Request, Eligibility, Courses and cost and Settlement as striped windows | different | Folds in one split window; the Request window's fields are already in the head |
| Right pane "Your decision" (as removals) | Decision window with coloured buttons | different | Board pane and confirm window |
| — | Status history window | kept | Requirement asks for it; it becomes a fourth fold with the timeline |

#### N4 Exit exams list

| Board section | Page now | Result | Change / reason |
|---|---|---|---|
| Columns: Student, Course, Requested by, Submitted, Status · next step, › | Extra "Why it cannot be placed" column | different | Board columns; the reason is on the request page |
| Search "Student ID, name or course code" | Longer hint | different | Board hint |

#### N4 Exit-exam request (pending and decided)

| Board section | Page now | Result | Change / reason |
|---|---|---|---|
| Head: "Exit-exam request", chip, Reject… / Approve… in the head, "Farah Hesham · 51-10606 · from Karim Fawzy · 21 Nov, 10:15", Your turn box | "Exit exam for CSEN 702", decision window at the bottom | different | Board head; Reject… `out-dan`, Approve… amber; each opens a confirm window with What happens and the Response note |
| Fold "The request": course card (code, name · hours, "her only remaining failed course", past grades, offered in), slip "Why it can't be placed · advisor · date", check list "Where it could go · the next 3 terms" | Request window with rows | different | Board parts. Past grades come from the student's academic history; the three terms from the upcoming terms and the course's seasons |
| Fold "Student": ID card, Advising details → / Academic history → | Student window | different | Board fold and ID card |
| Decided: split with a "Decision" receipt (number, result, decided on, signature and stamp), response note slip, "Karim and Farah got an alert" | Coordinator decision window | different | Board receipt pane |

#### N3 Graduation plans list

| Board section | Page now | Result | Change / reason |
|---|---|---|---|
| Columns: Student, Plan ("3 terms + exit exam", "40 hours · ends Summer 2027"), Advisor (+ email), Submitted, Status · next step, › | Advisor before Plan; plan as courses · hours · exit exam + term list | different | Board order and wording |
| Caption "4 of 4 submitted plans · Waiting first, then newest · drafts stay private to their advisor" | "2 plans · Newest first" | different | Board caption |

#### N3 Graduation plan (submitted and decided)

| Board section | Page now | Result | Change / reason |
|---|---|---|---|
| Head: "Graduation plan", chip, Reject… / Accept… in the head, "Farah Hesham · 51-10606 · by Karim Fawzy · submitted 21 Nov, 12:40", Your turn box | "Graduation plan: Farah Hesham", step tracker, facts row | different | Board head; the step tracker and the facts row go (no KPI rows) |
| Collapse all; folds The plan (read-only folder tree, "18 of 28 h · 4 courses" per term, Exit exam folder), Checks ("Checked by the system · again when you accept"), Student (ID card, links) | Plan-by-term tables, Student window, Your decision window | different | Board folds. The 28-hour limit comes from the advising summary; Checks show the server's `acceptanceProblems` (none: the four checks pass) |
| Confirm windows: What happens + Response note (Required, 0 / 1000) | Note box on the page | different | Board confirm windows |
| Decided: plan and Student folds on the left, "Decision" receipt on the right | Coordinator decision window | different | Board receipt pane |

#### Kept, with the server reason

| Where | Board shows | Page will show | Server reason |
|---|---|---|---|
| Exit-exam request | "Checked when the request was sent." | "Checked against the next 3 terms." | The request doesn't store the check; the page works it out when it opens |
| ID card | Standing | No standing line | No academic-standing field |
| Exit-exam decision receipt | "No. 7C30E1" | Last 6 characters of the request id | No receipt-number field |
