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
| 3 Record · Graduation (also N1) | Folder tree, exit exam, footer | `GraduationPlanPage` | fixed | "Saved" said once (fold right and footer); missing folder shows hours to place; select errors tied to the field |
| 9 Schedule builder list | Hours bar, problems, last update | `ScheduleBuilderListPage` | fixed | Hours as a bar; Not Started allowance from the advising summary |
| 10 Plans & requests | Tabs in head, table, Withdraw… | `PlansRequestsPage` | fixed | Tabs in the head; Withdraw… in its own column |
| 11 New extra-hours request | Courses, bar, Before you send | `ExtraHoursRequestFormPage` | fixed | Bar drawn with cells, no inline styles; next box in the head |
| 11 Request details | Slip, Courses and cost, Eligibility, Status history | `ExtraHoursRequestPage` (advisor) | fixed | Full-width slip; cost columns Course / Hours / Cost type / Per hour / Subtotal; status history timeline on the right; no "0 checks" footer; labelled cost lines on phones |
| N1 Graduation | see Record · Graduation | | kept | The newer Record board replaces the NGrad check list and inline exit-exam card for the same route |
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
