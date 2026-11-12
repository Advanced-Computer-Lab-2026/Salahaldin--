import { useEffect, useState } from 'react';
import Window from '../../components/ui/Window.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { coursesApi } from '../../services/coursesApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { keepTerm, normalizeDraft } from '../../utils/draftSchedule.js';
import './BachelorProjectWindow.css';

// req 60: the Advisor or Coordinator adds the bachelor project to an eligible student's draft and chooses whether
// it is taken in Winter or Spring. In the draft's own season the student takes at most four courses with it:
// at most two core courses and two humanities (German, Seminar, Introduction to Management, Project Management).
// Only Core and Huma courses are allowed with the project, so an Elective in that term has to be removed.
// Those courses are extra hours, so each needs an extra-hours request the Coordinator approves and the student pays
// or defers. Saving calls PATCH /api/advisingSchedules/:studentId/bachelor-project, which a teammate builds; until
// it exists the window says so and nothing changes. The server has the final say on every rule.
//
// <BachelorProjectWindow studentId draft={normalized draft} editable canEdit name onSaved={(nextDraft, message) => ...} />

const SEASONS = ['Winter', 'Spring'];
const LIMITS = { all: 4, core: 2, huma: 2 };

// 501 (stub), or a 404 without the API's JSON reply (no such route yet): the server part isn't finished.
const notBuiltYet = (err) => err?.status === 501 || (err?.status === 404 && /\(error 404\)/.test(err.message || ''));
const NOT_BUILT = "The bachelor project can't be saved yet because the server part isn't finished. Try again once it is.";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const codes = (list) => list.map((c) => c.code).join(', ');

function Count({ label, value, max }) {
  const over = value > max;
  return (
    <span className={`chip ${over ? 'red' : value === max ? 'amber' : ''}`.trim()}>
      {label} {value} / {max}
    </span>
  );
}

// The draft's courses split by catalogue type. The draft reply has no courseType, so it comes from the catalogue
// (GET /api/courses); a course missing there keeps the type the draft gave it (humanities are known by name).
function splitCourses(courses, types) {
  const typed = courses.map((c) => ({ ...c, kind: types[c.id] || c.type || 'Core' }));
  return {
    core: typed.filter((c) => c.kind === 'Core'),
    huma: typed.filter((c) => c.kind === 'Huma'),
    electives: typed.filter((c) => c.kind === 'Elective')
  };
}

// What has to leave the draft before the project fits, one line each; empty when it fits.
function overLimit({ core, huma, electives }) {
  const lines = [];
  if (electives.length > 0)
    lines.push(
      `Remove ${plural(electives.length, 'elective', 'electives')} (${codes(electives)}): only core and humanities go with the project.`
    );
  if (core.length > LIMITS.core)
    lines.push(`Remove ${core.length - LIMITS.core} of the core courses (${codes(core)}): at most ${LIMITS.core}.`);
  if (huma.length > LIMITS.huma)
    lines.push(`Remove ${huma.length - LIMITS.huma} of the humanities (${codes(huma)}): at most ${LIMITS.huma}.`);
  return lines;
}

export default function BachelorProjectWindow({ studentId, draft, editable, canEdit, name, onSaved }) {
  const [info, setInfo] = useState({ status: 'loading', eligibility: null, types: {}, error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const termSeason = draft.term?.season || '';
  const project = draft.bachelorProject || { included: false, season: null };
  const [season, setSeason] = useState(project.season || (SEASONS.includes(termSeason) ? termSeason : 'Winter'));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [removeError, setRemoveError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setInfo({ status: 'loading', eligibility: null, types: {}, error: '' });
    Promise.all([studentsApi.advisingSummary(studentId, options), coursesApi.list(options)])
      .then(([summary, catalogue]) => {
        const types = Object.fromEntries(
          (Array.isArray(catalogue) ? catalogue : [])
            .map((c) => [String(c._id ?? c.id ?? ''), c.courseType])
            .filter(([id, type]) => id && type)
        );
        setInfo({ status: 'ready', eligibility: summary?.bachelorProject || null, types, error: '' });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setInfo({ status: 'error', eligibility: null, types: {}, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, loadKey]);

  // Keep the radio on the saved season after a save or a reload.
  useEffect(() => {
    if (project.season) setSeason(project.season);
  }, [project.season]);

  const eligible = info.eligibility?.eligible === true;
  const groups = splitCourses(draft.courses, info.types);
  const inThisTerm = season === termSeason;
  const problems = inThisTerm ? overLimit(groups) : [];
  const canChange = editable && canEdit && !busy;
  // Why the buttons are greyed out, as the other builder windows say it.
  const blockedReason = !canEdit
    ? `Only ${name}'s assigned advisor or the coordinator can change the bachelor project.`
    : !editable
      ? `${draft.status}: nothing can be changed. Reopen the schedule to change the bachelor project.`
      : '';
  const sameSeason = project.included && project.season === season;

  const save = async (body, message, onError = setError) => {
    if (!canChange) return false;
    setBusy(body.included ? 'add' : 'remove');
    onError('');
    try {
      const next = normalizeDraft(await draftSchedulesApi.setBachelorProject(studentId, draft.termId || undefined, body));
      onSaved(keepTerm(draft, next), message);
      return true;
    } catch (err) {
      onError(notBuiltYet(err) ? NOT_BUILT : err.message);
      return false;
    } finally {
      setBusy('');
    }
  };

  const add = () => {
    if (problems.length > 0) return;
    save(
      { included: true, season },
      project.included ? `The bachelor project now runs in ${season}.` : `The bachelor project was added to ${name}'s draft for ${season}.`
    );
  };
  const takeOff = async () => {
    const done = await save({ included: false }, `The bachelor project was taken off ${name}'s draft.`, setRemoveError);
    if (done) setConfirming(false);
  };

  return (
    <Window title="BACHELOR_PROJECT.DB" icon="grad" bodyClassName="win-b col bp-body">
      {info.status === 'loading' && (
        <p className="px" role="status" style={{ margin: 0, fontSize: 13 }}>
          Checking eligibility
          <span className="cur" style={{ marginLeft: 8 }} />
        </p>
      )}
      {info.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not check bachelor-project eligibility</b>
            <span>{info.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setLoadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {info.status === 'ready' && (
        <>
          <div className="row wrap bp-line">
            <span className="px bp-key">Eligibility</span>
            <span className={`chip ${eligible ? 'green' : 'red'}`}>{eligible ? 'Eligible' : 'Not eligible'}</span>
            <span className="px bp-key">On this draft</span>
            {project.included ? <span className="chip blue">Yes · {project.season}</span> : <span className="chip">No</span>}
          </div>
          {info.eligibility?.summary && <span className="help">{info.eligibility.summary}</span>}

          {!eligible && !project.included && (
            <p className="mut" style={{ margin: 0 }}>
              {name} can't take the bachelor project yet: every course of semesters 1–6 (one or two failed ones are allowed) and every
              English course including RPW must be complete.
            </p>
          )}

          {(eligible || project.included) && (
            <>
              <fieldset className="bp-seasons">
                <legend>Taken in</legend>
                {SEASONS.map((s) => (
                  <label key={s} className={`bp-season ${season === s ? 'on' : ''}`.trim()}>
                    <input
                      type="radio"
                      name="bp-season"
                      value={s}
                      checked={season === s}
                      disabled={!canChange}
                      onChange={() => setSeason(s)}
                    />
                    {s}
                    {s === termSeason && <span className="help">this draft's term</span>}
                  </label>
                ))}
              </fieldset>

              {inThisTerm ? (
                <div className="col" style={{ gap: 8 }}>
                  <div className="row wrap" style={{ gap: 8 }} aria-label="Courses with the bachelor project">
                    <Count label="Courses" value={draft.courses.length} max={LIMITS.all} />
                    <Count label="Core" value={groups.core.length} max={LIMITS.core} />
                    <Count label="Humanities" value={groups.huma.length} max={LIMITS.huma} />
                    {groups.electives.length > 0 && <Count label="Electives" value={groups.electives.length} max={0} />}
                  </div>
                  {problems.length > 0 ? (
                    <div className="alert warn" role="status">
                      <i className="ic ic-warn lg" aria-hidden="true" />
                      <div className="col" style={{ gap: 6 }}>
                        <b className="px">
                          {project.included ? 'The draft breaks the bachelor-project limit' : 'The project can’t be added yet'}
                        </b>
                        {problems.map((line) => (
                          <span key={line}>{line}</span>
                        ))}
                        <span>Remove them in Draft courses above, then add the project.</span>
                      </div>
                    </div>
                  ) : (
                    <div className="alert info" role="note">
                      <i className="ic ic-coin lg" aria-hidden="true" />
                      <span>
                        With the project, {name} takes at most four courses: two core and two humanities (German, Seminar, Introduction to
                        Management or Project Management). They are extra hours, so each needs an extra-hours request that the coordinator
                        approves and {name} pays or adds to the next installment.
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="help" style={{ margin: 0 }}>
                  This draft is for {termSeason || 'another term'}, so the four-course limit applies in the {season} term, not here.
                </p>
              )}

              {error && (
                <div className="alert" role="alert">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <div className="col" style={{ gap: 6 }}>
                    <b className="px">Nothing was changed</b>
                    <span>{error}</span>
                  </div>
                </div>
              )}

              <div className="row wrap bp-actions">
                {blockedReason && <span className="help bp-grow">{blockedReason}</span>}
                {project.included && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setRemoveError('');
                      setConfirming(true);
                    }}
                    disabled={!canChange}
                  >
                    <i className="ic ic-x" aria-hidden="true" />
                    Take it off
                  </button>
                )}
                <span className="sp" />
                <button
                  type="button"
                  className="btn pri"
                  onClick={add}
                  disabled={!canChange || (!eligible && !project.included) || sameSeason || problems.length > 0}
                >
                  <i className="ic ic-grad" aria-hidden="true" />
                  {busy === 'add'
                    ? 'Saving…'
                    : !project.included
                      ? `Add the bachelor project (${season})`
                      : sameSeason
                        ? `Saved for ${season}`
                        : `Move to ${season}`}
                </button>
              </div>
            </>
          )}
        </>
      )}

      {confirming && (
        <Modal title="Take the bachelor project off the draft?" icon="warn" onClose={() => setConfirming(false)} busy={busy === 'remove'}>
          <dl className="dl">
            <dt>Student</dt>
            <dd>{name}</dd>
            <dt>Taken in</dt>
            <dd>{project.season}</dd>
          </dl>
          <div className="alert warn">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>
                The bachelor project leaves {name}'s draft. The courses in the draft stay as they are. You can add the project again later
                while {name} is eligible.
              </span>
            </div>
          </div>
          {removeError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not take the project off</b>
                <span>{removeError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row" style={{ gap: 12 }}>
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy === 'remove'} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={takeOff} disabled={busy === 'remove'}>
              <i className="ic ic-x" aria-hidden="true" />
              {busy === 'remove' ? 'Taking it off…' : 'Take it off'}
            </button>
          </div>
        </Modal>
      )}
    </Window>
  );
}
