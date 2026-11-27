import { useEffect, useMemo, useState } from "react";
import { useLocation, useParams, useSearchParams } from "react-router-dom";
import Shell from "../../components/ui/Shell.jsx";
import PageHead from "../../components/ui/PageHead.jsx";
import GpaPlate from "../../components/paper/GpaPlate.jsx";
import SortTable from "../../components/s3/SortTable.jsx";
import DefsToolbar from "../../components/s3/DefsToolbar.jsx";
import ListPager, { usePagedRows } from "../../components/ui/ListPager.jsx";
import { useAuth } from "../../state/AuthContext.jsx";
import { ROLE_LABELS, getRoleKey } from "../../config/navigation.js";
import { academicHistoryApi } from "../../services/academicHistoryApi.js";
import { normalizeHistory } from "../../utils/academicHistory.js";
import { cleanMessage } from "../../utils/cleanMessage.js";
import RecordTabs, {
  RecordSection,
  recordTo,
} from "../../components/RecordTabs.jsx";
import { useRecordHead } from "../../components/RecordHead.jsx";
import { ScheduleHistorySection } from "./ActivityHistoryPage.jsx";
import RecordsFolds, { semestersOf } from "./RecordsFolds.jsx";
import "./AcademicHistoryPage.css";

const VIEWERS = {
  advisingStudent: {
    path: ["ADVISING_STUDENT", "ACADEMIC_HISTORY"],
    backTo: "/",
    transcriptTo: () => "/advising/history/transcript",
    tip: "Red prerequisites are not passed yet. Pass them first to unlock the course.",
  },
  advisor: {
    path: ["ADVISOR", "ADVISING_STUDENTS", "ACADEMIC_HISTORY"],
    backTo: "/advisor/students",
    tip: "Red prerequisites are not passed yet, so that course cannot be scheduled.",
  },
  coordinator: {
    path: ["COORDINATOR", "PEOPLE", "ACADEMIC_HISTORY"],
    backTo: "/coordinator/people",
    tip: "Red prerequisites are not passed yet, so that course cannot be scheduled.",
  },
};

const TABS = [
  {
    key: "completed",
    label: "Completed",
    icon: "check",
    title: "Completed courses",
  },
  { key: "current", label: "Current", icon: "clock", title: "Current courses" },
  {
    key: "remaining",
    label: "Remaining",
    icon: "list",
    title: "Remaining courses",
  },
];

const DEFAULT_SORT = {
  completed: { sortBy: "taken", sortDir: "desc" },
  current: { sortBy: "plan", sortDir: "asc" },
  remaining: { sortBy: "plan", sortDir: "asc" },
};

const SORTERS = {
  code: (course) => course.code,
  taken: (course) => course.order,
  grade: (course) => course.rank,
  plan: (course) =>
    `${String(course.semester ?? 99).padStart(2, "0")} ${course.code}`,
  hours: (course) => course.hours ?? 0,
  note: (course) => course.note || "~",
  prereq: (course) =>
    course.prerequisites.filter((p) => p.status === "missing").length,
  seasons: (course) => course.seasons.join(" ") || "~",
};

export const EMPTY_TEXT = {
  completed: [
    "No completed courses yet",
    "Courses appear here after their grades are recorded.",
  ],
  current: [
    "No current courses",
    "Courses appear here once a schedule is processed for this term.",
  ],
  remaining: [
    "No remaining courses",
    "Every course in the study plan is completed or in progress.",
  ],
};

const PREREQUISITE_STATES = {
  passed: { tone: "green", label: "Passed" },
  taking: { tone: "amber", label: "Taking now" },
  missing: { tone: "red", label: "Not passed yet" },
};

function CourseCell({ course, tag }) {
  return (
    <span className="col history-course">
      <span>
        <span className="nm">{course.code || "—"}</span>
        <span className="sub">{course.name}</span>
      </span>
      {tag && <span className="chip red history-note">{tag}</span>}
    </span>
  );
}

const hoursColumn = {
  key: "hours",
  header: "Hours",
  width: "minmax(0, 0.5fr)",
  align: "center",
  sortKey: "hours",
  render: (course) => course.hours ?? "—",
};

const COLUMNS = {
  completed: [
    {
      key: "course",
      header: "Course",
      width: "minmax(0, 1.6fr)",
      sortKey: "code",
      render: (course) => <CourseCell course={course} />,
    },
    hoursColumn,
    {
      key: "taken",
      header: "Taken",
      width: "minmax(0, 0.9fr)",
      align: "center",
      sortKey: "taken",
    },
    {
      key: "grade",
      header: "Grade",
      width: "minmax(0, 0.6fr)",
      align: "center",
      sortKey: "grade",
      render: (course) => (
        <span className="history-grade">{course.grade || "—"}</span>
      ),
    },
  ],
  current: [
    {
      key: "course",
      header: "Course",
      width: "minmax(0, 1.6fr)",
      sortKey: "code",
      render: (course) => <CourseCell course={course} />,
    },
    hoursColumn,
    {
      key: "note",
      header: "Note",
      width: "minmax(0, 1fr)",
      sortKey: "note",
      render: (course) =>
        course.note ? (
          <span className="chip red history-note">{course.note}</span>
        ) : (
          <span className="mut">—</span>
        ),
    },
  ],
  remaining: [
    {
      key: "course",
      header: "Course",
      width: "minmax(0, 1.5fr)",
      sortKey: "code",
      render: (course) => (
        <CourseCell course={course} tag={course.lastAttempt} />
      ),
    },
    hoursColumn,
    {
      key: "prerequisites",
      header: "Prerequisites",
      width: "minmax(0, 1.3fr)",
      sortKey: "prereq",
      render: (course) =>
        course.prerequisites.length === 0 ? (
          <span className="mut">None</span>
        ) : (
          <span className="row history-tags">
            {course.prerequisites.map((item) => {
              const state = PREREQUISITE_STATES[item.status];
              if (item.status === "missing") {
                return (
                  <span
                    key={item.id || item.code}
                    className="chip red"
                    title={state.label}
                  >
                    {item.code}
                    <span className="history-sr">, {state.label}</span>
                  </span>
                );
              }
              return (
                <span
                  key={item.id || item.code}
                  className="history-pre"
                  title={state.label}
                >
                  {item.code}
                  {item.status === "passed" ? " ✓" : " · now"}
                  <span className="history-sr">, {state.label}</span>
                </span>
              );
            })}
          </span>
        ),
    },
    {
      key: "seasons",
      header: "Offered in",
      width: "150px",
      sortKey: "seasons",
      render: (course) =>
        course.seasons.length === 0 ? (
          <span className="mut">Not set</span>
        ) : (
          <span className="row history-tags">
            {course.seasons.map((season) => (
              <span key={season} className="tag">
                {season}
              </span>
            ))}
          </span>
        ),
    },
  ],
};

export const STAFF_COLUMNS = {
  current: [
    {
      ...COLUMNS.current[0],
      render: (course) => <CourseCell course={course} tag={course.note} />,
    },
    hoursColumn,
  ],
  completed: COLUMNS.completed,
  remaining: [
    {
      key: "course",
      header: "Course",
      width: "minmax(0, 1.6fr)",
      render: (course) => (
        <span className="col history-course">
          <span>
            <span className="nm">{course.code || "—"}</span>
            <span className="sub">{course.name}</span>
          </span>
          {course.lastAttempt && (
            <span className="sub history-miss">{course.lastAttempt}</span>
          )}
        </span>
      ),
    },
    hoursColumn,
    {
      key: "prerequisites",
      header: "Prerequisites",
      width: "minmax(0, 1fr)",
      align: "center",
      render: (course) =>
        course.prerequisites.length === 0 ? (
          <span className="mut">None</span>
        ) : (
          <span>
            {course.prerequisites.map((item, index) => (
              <span key={item.id || item.code}>
                {index > 0 && ", "}
                <span
                  className={
                    item.status === "missing" ? "history-miss" : undefined
                  }
                  title={PREREQUISITE_STATES[item.status].label}
                >
                  {item.code}
                </span>
              </span>
            ))}
          </span>
        ),
    },
    {
      key: "seasons",
      header: "Offered",
      width: "minmax(0, 0.8fr)",
      align: "center",
      render: (course) =>
        course.seasons.length ? (
          course.seasons.join(" · ")
        ) : (
          <span className="mut">Not set</span>
        ),
    },
  ],
};

const sumHours = (courses) =>
  courses.reduce((sum, course) => sum + (course.hours || 0), 0);

export default function AcademicHistoryPage() {
  const { user } = useAuth();
  const params = useParams();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === "default");
  const [searchParams, setSearchParams] = useSearchParams();
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisingStudent;
  const isStudent = roleKey === "advisingStudent";
  const studentId = isStudent ? (user?.id ?? user?._id) : params.studentId;

  const requested = searchParams.get("view");
  const tab = TABS.some((item) => item.key === requested)
    ? requested
    : "completed";
  const tabInfo = TABS.find((item) => item.key === tab);

  const [history, setHistory] = useState({
    status: "loading",
    data: null,
    error: "",
  });
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [season, setSeason] = useState("");
  const [sort, setSort] = useState(DEFAULT_SORT[tab]);

  useEffect(() => {
    if (!studentId) {
      setHistory({
        status: "error",
        data: null,
        error: "This student could not be found.",
      });
      return undefined;
    }
    const controller = new AbortController();
    setHistory({ status: "loading", data: null, error: "" });
    academicHistoryApi
      .get(studentId, { signal: controller.signal })
      .then((data) =>
        setHistory({
          status: "ready",
          data: normalizeHistory(data),
          error: "",
        }),
      )
      .catch((err) => {
        if (err.name === "AbortError") return;
        setHistory({
          status: "error",
          data: null,
          error: cleanMessage(err.message),
          code: err.status,
        });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const recordHead = useRecordHead(studentId, !isStudent);
  const isReady = history.status === "ready";
  const isLoading = history.status === "loading";
  const data = history.data;
  const student = data?.student;
  const groups = useMemo(
    () => ({
      completed: data?.completed || [],
      current: data?.current || [],
      remaining: data?.remaining || [],
    }),
    [data],
  );

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    const pick = SORTERS[sort.sortBy] || SORTERS.plan;
    const factor = sort.sortDir === "asc" ? 1 : -1;
    return groups[tab]
      .filter(
        (course) =>
          !query ||
          `${course.code} ${course.name}`.toLowerCase().includes(query),
      )
      .filter(
        (course) =>
          tab !== "remaining" || !season || course.seasons.includes(season),
      )
      .sort((a, b) => {
        const first = pick(a);
        const second = pick(b);
        if (first > second) return factor;
        if (first < second) return -factor;
        return a.code.localeCompare(b.code);
      });
  }, [groups, tab, search, season, sort]);

  const { pageRows, pager } = usePagedRows(shown, {
    id: "academicHistory",
    resetKey: JSON.stringify([tab, search, season, sort]),
  });
  const onSort = (key) =>
    setSort((cur) =>
      cur.sortBy === key
        ? { sortBy: key, sortDir: cur.sortDir === "asc" ? "desc" : "asc" }
        : { sortBy: key, sortDir: key === "taken" ? "desc" : "asc" },
    );

  const openTab = (key) => {
    setSearch("");
    setSeason("");
    setSort(DEFAULT_SORT[key]);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (key === "completed") next.delete("view");
        else next.set("view", key);
        return next;
      },
      { replace: true },
    );
  };

  const filtered =
    Boolean(search.trim()) || (tab === "remaining" && Boolean(season));
  const total = groups[tab].length;
  const groupName = tabInfo.label.toLowerCase();

  const title = isStudent ? "Academic history" : student?.fullName || "Records";
  const transcriptTo = isStudent
    ? null
    : `${recordTo(roleKey, studentId)}/transcript`;
  const crumbs = isStudent
    ? viewer.path
    : [...viewer.path.slice(0, -1), student?.fullName || "RECORDS"];
  const subtitle = isStudent
    ? [
        student?.major,
        student?.advisor?.fullName
          ? `Advisor: ${student.advisor.fullName}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ") || "Your completed, current and remaining courses"
    : undefined;

  return (
    <Shell
      path={crumbs}
      backTo={
        isStudent ? (openedDirectly ? viewer.backTo : undefined) : viewer.backTo
      }
      help={viewer.tip}
    >
      <PageHead
        title={title}
        chip={isStudent ? undefined : recordHead.chip}
        subtitle={subtitle}
      />
      <RecordTabs
        hidden={isStudent}
        studentId={studentId}
        current="records"
        isAdvising
        student={student}
        failedStatus={history.code}
      >
        {history.status === "error" && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col history-gap">
              <b className="px">Could not load the academic history</b>
              <span>{history.error}</span>
              <div>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => setReloadKey((key) => key + 1)}
                >
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              </div>
            </div>
          </div>
        )}

        {!isStudent && isReady && (
          <RecordsFolds
            data={data}
            transcriptTo={transcriptTo}
            scheduleTo={`${recordTo(roleKey, studentId)}/schedule`}
            remainingTo={`${recordTo(roleKey, studentId, "records")}/remaining`}
          />
        )}
        {!isStudent && isLoading && (
          <section className="win history-load" aria-label="Academic history">
            <p className="px" role="status">
              Loading the academic history
              <span className="cur" />
            </p>
          </section>
        )}
        {isStudent && (
          <>
            {isReady && (
              <GpaPlate
                gpa={student?.gpa}
                info={[
                  "Semesters",
                  student?.completedHours != null
                    ? `${student.completedHours} h completed`
                    : "",
                ]}
                semesters={semestersOf(student, groups.completed)}
              />
            )}

            <section className="win history-card s3" aria-label={tabInfo.title}>
              <nav
                className="rtabs ftabs history-tabs"
                role="tablist"
                aria-label="Course groups"
              >
                {TABS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    id={`history-tab-${item.key}`}
                    aria-selected={tab === item.key}
                    aria-controls="history-panel"
                    className={`tab ${tab === item.key ? "on" : ""}`.trim()}
                    onClick={() => openTab(item.key)}
                  >
                    {item.label}
                    {isReady && groups[item.key].length > 0 && (
                      <b>{groups[item.key].length}</b>
                    )}
                  </button>
                ))}
              </nav>
              <div
                className="col history-panel"
                role="tabpanel"
                id="history-panel"
                aria-labelledby={`history-tab-${tab}`}
              >
                {(isLoading || total > 0) && (
                  <>
                    <DefsToolbar
                      search={{
                        label: `Search ${groupName} courses`,
                        placeholder: "Search by code or name",
                        value: search,
                        onChange: setSearch,
                      }}
                      filters={
                        tab === "remaining"
                          ? [
                              {
                                key: "season",
                                label: "Offered in",
                                value: season,
                                options: ["Winter", "Spring", "Summer"].map(
                                  (x) => ({ value: x, label: x }),
                                ),
                                onChange: setSeason,
                              },
                            ]
                          : []
                      }
                      onClearAll={() => {
                        setSearch("");
                        setSeason("");
                      }}
                    />
                    <div className="rescap" aria-live="polite">
                      <b>
                        {isLoading
                          ? "Loading…"
                          : `${shown.length} of ${total} ${total === 1 ? "course" : "courses"}`}
                      </b>
                      {!isLoading && tab === "remaining" && total > 0 && (
                        <span className="mut">
                          {sumHours(groups.remaining)} h left
                        </span>
                      )}
                      {!isLoading && tab === "current" && total > 0 && (
                        <span className="mut">
                          {sumHours(groups.current)} h this term
                        </span>
                      )}
                    </div>
                  </>
                )}

                {history.status === "error" ? (
                  <p className="mut" role="status">
                    The course list is not available right now.
                  </p>
                ) : (
                  <SortTable
                    label={`${tabInfo.label} courses`}
                    className={`history-table history-${tab}`}
                    columns={COLUMNS[tab]}
                    sort={sort}
                    onSort={onSort}
                    rows={pageRows}
                    getRowKey={(course) => course.key}
                    loading={isLoading}
                    emptyFloppy
                    emptyTitle={filtered ? "No matches" : EMPTY_TEXT[tab][0]}
                    emptyMessage={
                      filtered
                        ? "Try another course code or name, or clear the filter."
                        : EMPTY_TEXT[tab][1]
                    }
                  />
                )}
                {pager.total > 0 && (
                  <div className="lp-foot">
                    <ListPager pager={pager} />
                  </div>
                )}
              </div>
            </section>
          </>
        )}
        {roleKey === "coordinator" && studentId && (
          <RecordSection title="Schedule history" id="schedule-history">
            <ScheduleHistorySection
              studentId={studentId}
              studentCode={student?.studentId}
            />
          </RecordSection>
        )}
      </RecordTabs>
    </Shell>
  );
}
