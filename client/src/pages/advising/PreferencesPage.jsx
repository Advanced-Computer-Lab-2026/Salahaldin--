import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import Shell from "../../components/ui/Shell.jsx";
import PageHead from "../../components/ui/PageHead.jsx";
import Toast from "../../components/ui/Toast.jsx";
import WeeklyCalendar from "../../components/ui/WeeklyCalendar.jsx";
import WeekPlanner, {
  ChoicesSummary,
} from "../../components/paper/WeekPlanner.jsx";
import { useAuth } from "../../state/AuthContext.jsx";
import { useUnsavedChanges } from "../../state/useUnsavedChanges.jsx";
import { academicTermsApi } from "../../services/academicTermsApi.js";
import { offeringsApi } from "../../services/offeringsApi.js";
import { preferencesApi } from "../../services/preferencesApi.js";
import { termName } from "../../utils/academicTerms.js";
import { cleanMessage } from "../../utils/cleanMessage.js";
import { formatDate, formatDateTime } from "../../utils/formatDate.js";
import { isOpenTo } from "../../utils/templates.js";
import {
  DAYS,
  PERIODS,
  daysOffText,
  deadlineState,
  groupText,
  lectureGroupsFor,
  pickAdvisingTerm,
  plannerOf,
  timesText,
  toForm,
} from "../../utils/preferences.js";
import "./PreferencesPage.css";

/*
 * My preferences (req 57). One preference per student per term (the server keeps one record).
 * The page shows that preference as a card; Create / Edit opens a 4-step builder:
 * 1 Days off or a preferred group · 2 Start and end of the day · 3 Note · 4 Confirm.
 * It saves into the existing record, so the advisor's builder reads it unchanged.
 */

// Same step page as the advisor's schedule builder: "Step N of 4", a numbered title, a one-line summary.
const STEPS = [
  "Days off or a preferred group",
  "When your day starts and ends",
  "Note for your advisor",
  "What your advisor will see",
];
const FIRST_START = PERIODS[0].startTime;
const LAST_END = PERIODS[PERIODS.length - 1].endTime;

const blankDraft = () => ({
  mode: "",
  off1: "",
  off2: "",
  group: "",
  start: "",
  end: "",
  note: "",
});

const listOf = (value) => (Array.isArray(value) ? value : []);

function draftOf(saved) {
  if (!saved) return blankDraft();
  const avoided = listOf(saved.avoidedDays).filter((day) => DAYS.includes(day));
  const groups = listOf(saved.preferredGroups).filter((g) =>
    Number.isInteger(g),
  );
  const range = listOf(saved.preferredTimeRanges)[0];
  const mode = avoided.length > 0 ? "off" : groups.length > 0 ? "group" : "";
  return {
    mode,
    off1: mode === "off" ? avoided[0] || "" : "",
    off2: mode === "off" ? avoided[1] || "" : "",
    group: mode === "group" ? String(groups[0]) : "",
    start: range && range.start !== FIRST_START ? range.start : "",
    end: range && range.end !== LAST_END ? range.end : "",
    note: saved.note || "",
  };
}

function bodyOf(draft) {
  const off =
    draft.mode === "off" ? [draft.off1, draft.off2].filter(Boolean) : [];
  const timed = draft.start || draft.end;
  return {
    preferredDays: [],
    avoidedDays: off,
    preferredTimeRanges: timed
      ? [{ start: draft.start || FIRST_START, end: draft.end || LAST_END }]
      : [],
    avoidedTimeRanges: [],
    preferredGroups:
      draft.mode === "group" && draft.group ? [Number(draft.group)] : [],
    desiredDaysOff: off.length ? off.length : null,
    note: draft.note.trim(),
  };
}

// Anything the old form could save that this builder does not ask for.
function olderChoices(saved) {
  if (!saved) return [];
  const lines = [];
  const preferred = listOf(saved.preferredDays);
  const avoided = listOf(saved.avoidedDays);
  const groups = listOf(saved.preferredGroups);
  if (preferred.length) lines.push(`Preferred days: ${preferred.join(", ")}`);
  if (avoided.length > 2) lines.push(`Days to avoid: ${avoided.join(", ")}`);
  if (avoided.length && groups.length)
    lines.push(`Groups: ${groups.join(", ")}`);
  else if (groups.length > 1)
    lines.push(`Groups in order: ${groups.join(", ")}`);
  if (listOf(saved.preferredTimeRanges).length > 1)
    lines.push(
      `More preferred times: ${listOf(saved.preferredTimeRanges)
        .slice(1)
        .map((r) => `${r.start}–${r.end}`)
        .join(", ")}`,
    );
  if (listOf(saved.avoidedTimeRanges).length)
    lines.push(
      `Times to avoid: ${listOf(saved.avoidedTimeRanges)
        .map((r) => `${r.start}–${r.end}`)
        .join(", ")}`,
    );
  return lines;
}

// Step 1 problems (null when fine).
function daysProblem(draft) {
  if (draft.mode === "off" && (!draft.off1 || !draft.off2))
    return "Pick both days off, or choose a preferred group instead.";
  if (draft.mode === "off" && draft.off1 === draft.off2)
    return "Pick two different days.";
  if (draft.mode === "group" && !draft.group)
    return "Pick a group, or choose days off instead.";
  return null;
}

function periodProblem(draft) {
  if (draft.start && draft.end && draft.start >= draft.end)
    return "Your day must end after it starts. Pick a later end time.";
  return null;
}

// The lectures of one group, for its mini week.
function groupSessions(offerings, group, major, semester) {
  return listOf(offerings)
    .filter(
      (o) =>
        o.publicationStatus !== "Unpublished" && isOpenTo(o, major, semester),
    )
    .flatMap((o) =>
      listOf(o.slots)
        .filter(
          (s) =>
            s.type === "Lecture" &&
            s.groupNumber === group &&
            isOpenTo(s, major, semester),
        )
        .map((s) => ({
          key: String(
            s._id || `${o.course?.courseCode}-${s.day}-${s.startTime}`,
          ),
          type: s.type,
          groupNumber: s.groupNumber,
          code: o.course?.courseCode,
          name: o.course?.courseName,
          room: s.room,
          day: s.day,
          startTime: s.startTime,
          endTime: s.endTime,
        })),
    );
}

// A copy of the preferences panel in the advisor's schedule builder (ScheduleBuilderPage),
// built from exactly what will be saved, so the student sees what the advisor will see.
// Pass the saved record as `saved` to show it exactly as stored; with neither it shows
// the advisor's "None submitted" state.
// `wide` puts the week and the choices side by side; `action` sits at the right of the header.
function AdvisorPreview({
  caption,
  draft,
  saved,
  name,
  termLabel,
  savedAt,
  wide,
  action,
}) {
  const form = saved
    ? toForm(saved)
    : draft
      ? toForm({ ...bodyOf(draft), note: draft.note })
      : null;
  const planner = form ? plannerOf(form) : null;
  const when = !form
    ? "None submitted"
    : savedAt
      ? `Last updated ${formatDateTime(savedAt)}`
      : "Not saved yet";
  return (
    <section
      className={`prefs-adv${wide ? " wide" : ""}`}
      aria-label="Your advisor's view"
    >
      <div className="prefs-adv-hd">
        <b>
          {caption && <span className="prefs-adv-cap">{caption}</span>}
          {name}'s preferences
          <span className="prefs-adv-when">{when}</span>
        </b>
        {action}
      </div>
      <div className="prefs-adv-bdy">
        {!form ? (
          <p className="prefs-adv-m0">
            {name} has not submitted preferences
            {termLabel ? ` for ${termLabel}` : ""}. The draft can still be
            built.
          </p>
        ) : (
          <>
            <WeekPlanner
              small
              term={termLabel}
              days={planner.days}
              periods={planner.periods}
              label={`${name}'s week`}
            />
            <ChoicesSummary
              small
              label={`${name}'s choices`}
              rows={[
                ["Times", timesText(form)],
                [
                  "Groups",
                  form.preferredGroups.length
                    ? form.preferredGroups.map(groupText).join(", then ")
                    : "No preference",
                ],
                ["Days off", daysOffText(form.desiredDaysOff)],
                ["Note", form.note.trim() || "No note"],
              ]}
            />
          </>
        )}
      </div>
    </section>
  );
}

function NotGuaranteed() {
  return (
    <div className="alert warn" role="note">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-6">
        <b className="px">Not guaranteed</b>
        <span>
          Your advisor follows your preferences when they can. They cannot
          override mandatory courses, prerequisites, published offerings,
          capacity, timetable clashes, credit-hour limits or approved extra-hour
          rules.
        </span>
      </div>
    </div>
  );
}

function Builder({
  saved,
  savedDraft,
  older,
  locked,
  offerings,
  groups,
  user,
  termLabel,
  exitRef,
  onClose,
  onSave,
}) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(savedDraft);
  const [shownGroup, setShownGroup] = useState(null);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const unsaved = useUnsavedChanges(draft, "your preference");

  // Back in the page head leaves the builder (asking first if something changed).
  exitRef.current = () => unsaved.guard(onClose);
  useEffect(
    () => () => {
      exitRef.current = null;
    },
    [exitRef],
  );

  const update = (changes) => {
    setDraft((prev) => ({ ...prev, ...changes }));
    setSaveError("");
  };

  const problems = [daysProblem(draft), periodProblem(draft), null, null];
  const goTo = (target) => {
    // Moving forward checks the steps you pass; going back is always allowed.
    const blocking = problems.slice(0, target).findIndex(Boolean);
    if (target > step && blocking !== -1) {
      setTried(true);
      setStep(blocking);
      return;
    }
    setTried(false);
    setStep(target);
  };

  const save = async () => {
    if (saving || problems.some(Boolean)) return;
    setSaving(true);
    setSaveError("");
    try {
      await onSave(draft);
    } catch (err) {
      setSaveError(cleanMessage(err.message));
      setSaving(false);
    }
  };

  const shownProblem = tried ? problems[step] : null;

  // The grey line under the step title: what is chosen on this step so far.
  const stepSummary = [
    draft.mode === "off"
      ? [draft.off1, draft.off2].filter(Boolean).length
        ? `Days off: ${[draft.off1, draft.off2].filter(Boolean).join(" and ")}`
        : "Pick two days"
      : draft.mode === "group"
        ? draft.group
          ? `Group ${draft.group}`
          : "Pick a group"
        : "No preference",
    draft.start || draft.end
      ? [draft.start && `start no earlier than ${draft.start}`, draft.end && `end by ${draft.end}`].filter(Boolean).join(" · ")
      : "No preference",
    draft.note.trim() ? "With a note" : "Optional",
    saved ? "Saving replaces your current preference" : "Not saved yet",
  ][step];

  return (
    <>
      <section
        className="win prefs-build"
        aria-label="Preference builder"
        {...unsaved.formProps}
      >
        <div className="win-b col prefs-build-b">
          <div className="prefs-ph">
            <span className="prefs-of">
              Step {step + 1} of {STEPS.length}
            </span>
            <h2 className="prefs-pt" id="prefs-step-title">
              <span className="prefs-num" aria-hidden="true">
                {step + 1}
              </span>
              {STEPS[step]}
            </h2>
            <span className="prefs-sum">{stepSummary}</span>
          </div>

          {step === 0 && (
            <div className="col prefs-step">
              <div
                className="seg prefs-mode"
                role="radiogroup"
                aria-label="What you prefer"
              >
                {[
                  ["off", "2 days off"],
                  ["group", "A preferred group"],
                  ["", "No preference"],
                ].map(([value, label]) => (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={draft.mode === value}
                    className={draft.mode === value ? "on" : ""}
                    onClick={() =>
                      update({ mode: value, off1: "", off2: "", group: "" })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>

              {draft.mode === "off" && (
                <div className="row wrap prefs-offs">
                  {["off1", "off2"].map((key, index) => (
                    <label key={key} className="field prefs-off">
                      <span>
                        {index === 0 ? "First day off" : "Second day off"}
                      </span>
                      <select
                        value={draft[key]}
                        onChange={(event) =>
                          update({ [key]: event.target.value })
                        }
                      >
                        <option value="">Choose a day</option>
                        {DAYS.filter(
                          (day) => day !== draft[index === 0 ? "off2" : "off1"],
                        ).map((day) => (
                          <option key={day} value={day}>
                            {day}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}

              {draft.mode === "group" && (
                <div
                  className="prefs-groups"
                  role="radiogroup"
                  aria-label="Preferred group"
                >
                  {offerings.status === "loading" && (
                    <p className="mut">Loading the groups…</p>
                  )}
                  {offerings.status === "error" && (
                    <p className="mut">
                      The groups could not be loaded. Choose days off instead,
                      or try again later.
                    </p>
                  )}
                  {offerings.status === "ready" && groups.length === 0 && (
                    <p className="mut">
                      No groups are published for your semester yet. Choose days
                      off instead.
                    </p>
                  )}
                  {groups.map((group) => {
                    const on = draft.group === String(group);
                    const open = shownGroup === group;
                    return (
                      <div
                        key={group}
                        className={`prefs-grp ${on ? "on" : ""}`.trim()}
                      >
                        <div className="prefs-grp-r">
                          <button
                            type="button"
                            role="radio"
                            aria-checked={on}
                            className="prefs-grp-pick"
                            onClick={() => update({ group: String(group) })}
                          >
                            <span className="prefs-dot" aria-hidden="true">
                              {on ? "●" : ""}
                            </span>
                            <b>Group {group}</b>
                          </button>
                          <button
                            type="button"
                            className="prefs-see"
                            aria-expanded={open}
                            aria-controls={`prefs-week-${group}`}
                            onClick={() => setShownGroup(open ? null : group)}
                          >
                            {open ? "Hide schedule" : "See schedule"}
                          </button>
                        </div>
                        {open && (
                          <div
                            className="prefs-week"
                            id={`prefs-week-${group}`}
                          >
                            <WeeklyCalendar
                              compact
                              label={`Lectures of Group ${group}`}
                              sessions={groupSessions(
                                offerings.list,
                                group,
                                user?.major,
                                user?.currentSemester,
                              )}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="col prefs-step">
              <div className="row wrap prefs-offs">
                <label className="field prefs-off">
                  <span>Start my day no earlier than</span>
                  <select
                    value={draft.start}
                    onChange={(event) => update({ start: event.target.value })}
                  >
                    <option value="">No preference</option>
                    {PERIODS.map((p) => (
                      <option key={p.label} value={p.startTime}>
                        {p.startTime} · {p.label} period
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field prefs-off">
                  <span>End my day by</span>
                  <select
                    value={draft.end}
                    onChange={(event) => update({ end: event.target.value })}
                  >
                    <option value="">No preference</option>
                    {PERIODS.map((p) => (
                      <option key={p.label} value={p.endTime}>
                        {p.endTime} · {p.label} period
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="col prefs-step">
              <label className="field">
                <textarea
                  aria-label="Note for your advisor"
                  value={draft.note}
                  onChange={(event) => update({ note: event.target.value })}
                  placeholder="Optional: for example work hours or a long commute"
                />
              </label>
            </div>
          )}

          {step === 3 && (
            <div className="col prefs-step">
              <AdvisorPreview
                draft={draft}
                name={(user?.fullName || "Your").split(" ")[0]}
                termLabel={termLabel}
                savedAt={null}
              />
              {older.length > 0 && (
                <p className="mut u-m-0">Saving replaces your older choices.</p>
              )}
              <NotGuaranteed />
            </div>
          )}

          {shownProblem && (
            <span className="msg-err" role="alert">
              <i className="ic ic-warn" aria-hidden="true" />
              {shownProblem}
            </span>
          )}
          {saveError && (
            <span className="msg-err" role="alert">
              <i className="ic ic-warn" aria-hidden="true" />
              Not saved: {saveError}
            </span>
          )}

          <div className="row prefs-nav">
            <button
              type="button"
              className="btn"
              onClick={() => goTo(step - 1)}
              disabled={step === 0}
              aria-label={step > 0 ? `Back to step ${step}, ${STEPS[step - 1]}` : "Back"}
            >
              <i className="ic ic-left" aria-hidden="true" />
              Back
            </button>
            <span className="sp" />
            {step < 3 ? (
              <button
                type="button"
                className="btn pri"
                onClick={() => goTo(step + 1)}
                aria-label={`Next: step ${step + 2}, ${STEPS[step + 1]}`}
              >
                Next
                <i className="ic ic-left prefs-flip" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="btn pri"
                onClick={save}
                disabled={saving || locked}
              >
                {saving ? "Saving…" : "Save preference"}
              </button>
            )}
          </div>
        </div>
      </section>
      {unsaved.dialog}
    </>
  );
}

export default function PreferencesPage() {
  const { user } = useAuth();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === "default");
  const studentId = user?.id ?? user?._id;

  const [page, setPage] = useState({
    status: "loading",
    term: null,
    saved: null,
    error: "",
  });
  const [reloadKey, setReloadKey] = useState(0);
  const [offerings, setOfferings] = useState({ status: "loading", list: [] });
  const [building, setBuilding] = useState(false);
  const [lockedByServer, setLockedByServer] = useState(false);
  const [toast, setToast] = useState("");
  const exitRef = useRef(null);

  useEffect(() => {
    if (!studentId) return undefined;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setPage({ status: "loading", term: null, saved: null, error: "" });
    setLockedByServer(false);

    const load = async () => {
      const term = pickAdvisingTerm(await academicTermsApi.list(options));
      if (!term) {
        setPage({ status: "noTerm", term: null, saved: null, error: "" });
        return;
      }
      const data = await preferencesApi.get(studentId, term._id, options);
      setPage({
        status: "ready",
        term,
        saved: data?.preferences || null,
        error: "",
      });
      offeringsApi
        .list(term._id, options)
        .then((list) => setOfferings({ status: "ready", list: listOf(list) }))
        .catch((err) => {
          if (err.name !== "AbortError")
            setOfferings({ status: "error", list: [] });
        });
    };

    load().catch((err) => {
      if (err.name !== "AbortError")
        setPage({
          status: "error",
          term: null,
          saved: null,
          error: err.message,
        });
    });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const { term, saved } = page;
  const isReady = page.status === "ready";
  const deadline = isReady ? deadlineState(term) : "open";
  const locked = isReady && (deadline !== "open" || lockedByServer);
  const groups = useMemo(
    () =>
      offerings.status === "ready"
        ? lectureGroupsFor(offerings.list, user?.major, user?.currentSemester)
        : [],
    [offerings, user?.major, user?.currentSemester],
  );
  const older = olderChoices(saved);
  const savedDraft = useMemo(() => draftOf(saved), [saved]);

  // The builder saves through here; a thrown error stays in the builder.
  const save = async (draft) => {
    try {
      const body = bodyOf(draft);
      const data = await preferencesApi.save(studentId, term._id, body);
      const next = data?.preferences || {
        ...body,
        updatedAt: new Date().toISOString(),
      };
      setPage((prev) => ({ ...prev, saved: next }));
      setBuilding(false);
      setToast("Your preference was saved. Your advisor sees this version.");
    } catch (err) {
      if (err.status === 409 && /deadline/i.test(err.message))
        setLockedByServer(true);
      throw err;
    }
  };

  const closeToast = useCallback(() => setToast(""), []);

  const firstName = (user?.fullName || "Your").split(" ")[0];

  const chip = !isReady ? null : locked ? (
    <span className="chip">Locked</span>
  ) : saved ? (
    <span className="chip green">Saved {formatDate(saved.updatedAt)}</span>
  ) : (
    <span className="chip">Not submitted</span>
  );

  return (
    <Shell
      path={["ADVISING_STUDENT", "PREFERENCES"]}
      backTo={openedDirectly ? "/advising/schedule" : undefined}
      onBack={(goBack) =>
        building && exitRef.current ? exitRef.current() : goBack()
      }
      help="Preferences are optional: your advisor can build your schedule without them. Choose two days off or a group you like, and when you would like your day to start and end."
    >
      <PageHead
        title="My preferences"
        chip={chip}
        subtitle={building ? `${saved ? "Edit" : "New"} preference` : undefined}
      />

      {page.status === "loading" && (
        <p className="px" role="status">
          Loading your preferences
          <span className="cur u-ml-8" />
        </p>
      )}

      {page.status === "error" && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load your preferences</b>
            <span>{page.error}</span>
            <div>
              <button
                type="button"
                className="btn sm"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {page.status === "noTerm" && (
        <div className="alert info" role="status">
          <i className="ic ic-cal lg" aria-hidden="true" />
          <span>Preferences open once the administrator sets up the term.</span>
        </div>
      )}

      {/* ---------- The preference card ---------- */}
      {/* ---------- Saved: the advisor's panel, wide, with Edit in its header ---------- */}
      {isReady && !building && saved && (
        <div className="col prefs-home-adv prefs-saved">
          <AdvisorPreview
            caption="What your advisor sees"
            wide
            saved={saved}
            savedAt={saved.updatedAt}
            name={firstName}
            termLabel={termName(term)}
            action={
              !locked && (
                <button
                  type="button"
                  className="btn pri sm"
                  onClick={() => setBuilding(true)}
                >
                  Edit preference
                </button>
              )
            }
          />
        </div>
      )}

      {/* ---------- Nothing saved: the start card beside the advisor's empty panel ---------- */}
      {isReady && !building && !saved && (
        <div className="prefs-home">
          <section className="win prefs-card" aria-label="Your preference">
            <div className="win-b col prefs-card-b">
              <p className="mut prefs-empty">
                {locked
                  ? `You did not send a preference for ${termName(term)}. Your advisor builds your schedule either way.`
                  : "No preference for this term yet. It’s optional: your advisor can build your schedule without one."}
              </p>
              {locked && deadline === "missing" && (
                <p className="mut prefs-empty">
                  Preferences open once the advising deadline is set.
                </p>
              )}
              {!locked && (
                <div className="row prefs-card-f">
                  <button
                    type="button"
                    className="btn pri"
                    onClick={() => setBuilding(true)}
                  >
                    + Create preference
                  </button>
                </div>
              )}
            </div>
          </section>
          <div className="col prefs-home-adv">
            <AdvisorPreview
              caption="What your advisor sees"
              name={firstName}
              termLabel={termName(term)}
            />
          </div>
        </div>
      )}

      {isReady && building && (
        <Builder
          saved={saved}
          savedDraft={savedDraft}
          older={older}
          locked={locked}
          offerings={offerings}
          groups={groups}
          user={user}
          termLabel={termName(term)}
          exitRef={exitRef}
          onClose={() => setBuilding(false)}
          onSave={save}
        />
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
