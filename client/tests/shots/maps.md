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
| H2 My slot changes | Own page under My schedule | `WeeklySchedulePage` (`/advising/schedule#slot-changes`) | fixed | Board 8 puts it back on My schedule as the last section; the old address redirects there |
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

### Requests inbox (boards 12, N3, N4) — built

Shots (board left, page right): `12-inbox-removals`, `12-removal`, `12-inbox-extra`, `12-extra`, `N4-exit-list`, `N4-exit-pending`, `N4-exit-done`, `N3-plans-list`, `N3-plan`, `N3-plan-done` (all `-1440.png`). Slot changes were done under H3 and are unchanged.

#### All five lists

| Board part | Page | Result |
|---|---|---|
| Subtitle "Requests from advisors and students that need you" | Same words | same |
| Tabs: Course removals, Extra hours, Slot changes, Exit exams, Graduation plans | Same labels and order | same |
| Caption "N of M …" with the sort note | "N of M" plus the board's note; pending (Submitted for plans) first, then newest | same |
| No footer | Footer and Refresh removed | same |
| "Status · next step": chip, then "Your turn: …" or what happened | Same | same |

#### 12 Course removals list

| Board part | Page | Result |
|---|---|---|
| Columns: Student, Course, Requested by · reason, Submitted, Status · next step, › | Same; reason cut with … and full on hover | same |
| Filters: Advisor, Status, Submitted (Last 7 days / Last 30 days) | Same; sent as `submittedFrom` | same |
| Search "Student ID, course code or advisor" | Shorter | changed | The full sentence was cut off in the search box |

#### 12 Course removal request

| Board part | Page | Result |
|---|---|---|
| Title "Course removal request" + chip; "From Mona Saleh · 17 Nov, 09:40"; Your turn box | Same | same |
| Left: form "Course removal request · Form CR · copy for the coordinator": Student, Advising reason, Course, Offered in, Reason; Requested by / Date / Decision line; Advising details → / Academic history → | Same | same |
| Right "Your decision": Approve / Reject cards with what each does, Response note (Required), Confirm… with its reason when off | Same; Confirm… opens "Confirm your decision" | same |
| Decided: stamp on the Decision line, "Decision" receipt, note slip, alert line | Same | same |

#### 12 Extra hours list

| Board part | Page | Result |
|---|---|---|
| Columns: Student, Courses · hours, Requested by, Submitted, Decision · settlement, › | Same | same |
| Filters: Requested by, Coordinator decision; More: Settlement option, Settlement status | Same | same |

#### 12 Extra-hours request (coordinator)

| Board part | Page | Result |
|---|---|---|
| Title + chip; "Farah Hesham · 51-10606 · from Karim Fawzy · 18 Nov, 21:05"; Your turn box | Same | same |
| Collapse all; one split window: Courses and cost, Eligibility checks · saved when sent, Settlement | Same folds | same |
| Right "Your decision" pane | Same as removals | same |
| — | Fourth fold "Status history" (closed) | kept: a requirement asks for the history |
| — | Estimate help text under the receipt | kept: requirement text |

#### N4 Exit exams list

| Board part | Page | Result |
|---|---|---|
| Columns: Student, Course, Requested by, Submitted, Status · next step, › | Same | same |
| Search "Student ID, name or course code"; Status, Advisor filters | Same | same |

#### N4 Exit-exam request

| Board part | Page | Result |
|---|---|---|
| Title "Exit-exam request" + chip; "student · ID · from advisor · date, time"; Reject… / Approve… in the head while pending; head box with the next step or outcome | Same | same |
| Fold "The request": course card, "Why it can't be placed · advisor · date", "Where it could go · the next 3 terms" with ✓ / ✕ | Same | same |
| Collapsed fold "Student" with Advising details → / Academic history → | Same; the board's small ID card sits inside the fold | same |
| Decided: one window split in two; right "Decision": receipt (number, course, result, decided on, signature, stamp), response note, "Advisor and student get an alert with this decision." | Same | same |
| Confirm windows: What happens + Response note | Same | same |

#### N3 Graduation plans list

| Board part | Page | Result |
|---|---|---|
| Columns: Student, Plan ("3 terms + exit exam" / "40 hours · ends Summer 2027"), Advisor (+ email), Submitted, Status · next step, › | Same | same |
| Caption "N of M submitted plans · Waiting first, then newest · drafts stay private to their advisor" | Same | same |

#### N3 Graduation plan

| Board part | Page | Result |
|---|---|---|
| Title "Graduation plan" + chip; "student · ID · by advisor · submitted date, time"; Reject… / Accept… in the head; head box | Same; Accept… is off with its reason when a check fails | same |
| Collapse all; folds The plan (read-only folder tree), Checks ("Checked by the system · again when you accept"), Student | Same | same |
| Decided: plan and Student folds left, "Decision" receipt right | Same | same |
| Confirm windows "Accept plan" / "Reject plan" | Same | same |

#### Differences, with the server reason

| Where | Board shows | Page shows | Reason |
|---|---|---|---|
| Decision receipts | "No. 7C30E1" | Last 6 characters of the request id | No receipt-number field |
| Plan, Exit exam folder | Approved with a date | "approved" | The plan doesn't carry the exit-exam decision date |
| Extra hours, paid | "Approved · paid from the wallet." | "Approved · paid." | The payment method isn't stored |
| Exit-exam placement | "Checked when the request was sent." | "Checked against the terms on file now." | The request doesn't store the check |
| Advisor plan view | — | Unchanged | Not on these boards |

## Coordinator pages built (boards 6, 13, 14, 15)

Kept differences, each with its reason:

- People (6): no "+1 pending request" line per student. The server's student list has no pending requests per student.
- Advisors (13): each advisor's student count is a separate request. The server's advisor list sends no count.
- Student details (13): no advising-reason sentence. The server has no such field.
- Student details (13): advising details open on their own page, /coordinator/people/:id/advising, so nothing the requirement asks for is lost.
- Templates (14): the Term filter has no "Any". The server needs a term to list templates.
- Template editor (14): each course has a tick box. The coordinator must choose the courses (requirement).
- Assign students (14): the Schedule column shows "Assigned" where the board says "Processed". Normal students have no Processed state on the server.
- History & finance (15): Export makes a PDF, not a CSV. The server only exports PDFs.
- Financial records (15): the Settlement filter has no "Not chosen yet", and rows have no "Your turn" note. The server only lists payment attempts and sends no request status in the list.
- Financial records (15): one search box for a student ID, a request ID or a reference, matched by its shape. The server only searches whole values.
- Financial record (15): the receipt also lists the request's courses and costs, and the timeline includes wallet movements and the decision. A requirement asks for the request and the wallet movements.
- Financial record (15): Refund only appears for an approved request. The server refunds only approved requests.
- Wording: "their" replaces the board's "her".

## Admin, student and shared pages built (boards 7, 8, 16–25, N5, N6, N8)

Kept differences and why:

- Offerings (17): Seats left shows the fewest seats of any one type; the hover text has each type. A course is full when one part is full.
- Offering details (17): each slot keeps its own Delete. The board drops it, but a requirement asks to delete a slot.
- Offering editor (17): the detailed slot editors stay, inside a Slots fold, instead of the board's compact table. The server needs every field they hold.
- Course details (16): Delete is blocked with the server's own usage reason.
- Staff accounts (19): advisors not in the advising system show "Not in the system"; the server sends no student count for them.
- My schedule (8): Print and Download PDF stay in the head. A requirement asks for both; they open only once the schedule is final.
- My schedule (8): the Overview page is gone. Its advisor name, email and status now sit in the My schedule head; /advising/overview redirects there.
- Academic history (20): no Graduation plan button in the head; it is in the menu.
- Wallet (22): "N requests waiting to be paid" instead of an amount. The waiting count comes from the request list, which the page does not price.
- Wallet (22): the Payment history tab stays. A requirement asks for every payment attempt and deferred charge.
- Profile (24): staff see only their card and Display. The board's term, offerings and accounts counts need calls the profile does not make.
- Another role's page (N8): the board names the right page for the signed-in role; the app links to the role's home page.
