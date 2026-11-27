import { useEffect, useState } from 'react';
import { useFold } from '../../components/paper/Fold.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { coursesApi } from '../../services/coursesApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { keepTerm, normalizeDraft } from '../../utils/draftSchedule.js';
import './BachelorProjectWindow.css';

const SEASONS = ['Winter', 'Spring'];
const LIMITS = { all: 4, core: 2, huma: 2 };

const notBuiltYet = (err) => err?.status === 501 || (err?.status === 404 && /\(error 404\)/.test(err.message || ''));
const NOT_BUILT = "The bachelor project can't be saved yet because the server part isn't finished. Try again once it is.";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// A mandatory course is listed in step 1, not in the step 2 table, so say so next to its code.
const codes = (list) => list.map((c) => (c.mandatory ? `${c.code} (mandatory, step 1)` : c.code)).join(', ');

function Count({ label, value, max }) {
  const over = value > max;
  return (
    <span className={`chip ${over ? 'red' : value === max ? 'amber' : ''}`.trim()}>
      {label} {value} / {max}
    </span>
  );
}

function splitCourses(courses, types) {
  const typed = courses.map((c) => ({ ...c, kind: types[c.id] || c.type || 'Core' }));
  return {
    core: typed.filter((c) => c.kind === 'Core'),
    huma: typed.filter((c) => c.kind === 'Huma'),
    electives: typed.filter((c) => c.kind === 'Elective')
  };
}

function overLimit({ core, huma, electives }) {
  const lines = [];
  if (electives.length > 0)
    lines.push(
      `Remove ${plural(electives.length, 'elective', 'electives')} (${codes(electives)}): only core and humanities go with the project.`
    );
  if (core.length > LIMITS.core)
    lines.push(`To add the project this term, remove ${core.length - LIMITS.core} core ${core.length - LIMITS.core === 1 ? 'course' : 'courses'} (at most ${LIMITS.core}): ${codes(core)}.`);
  if (huma.length > LIMITS.huma)
    lines.push(`To add the project this term, remove ${huma.length - LIMITS.huma} humanities (at most ${LIMITS.huma}): ${codes(huma)}.`);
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
  const [open, toggle] = useFold('builder.bachelor', false);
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

  useEffect(() => {
    if (project.season) setSeason(project.season);
  }, [project.season]);

  const eligible = info.eligibility?.eligible === true;
  const groups = splitCourses(draft.courses, info.types);
  const inThisTerm = season === termSeason;
  const problems = inThisTerm ? overLimit(groups) : [];
  // The limits apply only once the project is saved for this term. Before that, picking "This term" is a preview:
  // its problems are the reason "Add to this term" is off, not a check on the draft.
  const liveHere = project.included && project.season === termSeason;
  const canChange = editable && canEdit && !busy;
  const blockedReason = !canEdit
    ? `Only ${name}'s assigned advisor or the coordinator can change the bachelor project.`
    : !editable
      ? `${draft.status}: nothing can be changed. Reopen the schedule to change the bachelor project.`
      : '';
  const sameSeason = project.included && project.season === season;
  // The draft's own season is "this term"; the other season is the next term (req 60: the draft only records it).
  const when = (s) => (s === termSeason ? `this term (${s})` : `next term (${s})`);
  const When = (s) => when(s).charAt(0).toUpperCase() + when(s).slice(1);
  const addWhy = !canChange
    ? busy
      ? ''
      : blockedReason
    : !eligible && !project.included
      ? `${name} isn't eligible for the bachelor project.`
      : sameSeason
        ? `It is already saved for ${when(season)}. Pick the other option to change it.`
        : problems.length > 0 && !liveHere
          ? `To add it this term, first remove ${[
              groups.electives.length ? `${codes(groups.electives)} (${groups.electives.length === 1 ? 'an elective' : 'electives'})` : null,
              groups.core.length > LIMITS.core ? plural(groups.core.length - LIMITS.core, 'core course', 'core courses') : null,
              groups.huma.length > LIMITS.huma ? plural(groups.huma.length - LIMITS.huma, 'humanities course', 'humanities courses') : null
            ]
              .filter(Boolean)
              .join(' and ')}.`
          : ''; // once it is saved for this term, the red line under the chips says it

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
      season === termSeason
        ? `The bachelor project is now in ${name}'s draft for this term (${season}).`
        : `The bachelor project is planned for ${name}'s next term (${season}).`
    );
  };
  const takeOff = async () => {
    const done = await save({ included: false }, `The bachelor project was taken off ${name}'s draft.`, setRemoveError);
    if (done) setConfirming(false);
  };

  const bpSummary = project.included
    ? project.season === termSeason
      ? `In this term (${project.season})`
      : `Planned for next term (${project.season})`
    : info.status === 'loading'
      ? 'Checking eligibility'
      : eligible
        ? 'Eligible · not planned'
        : info.status === 'ready'
          ? 'Not eligible'
          : 'Not loaded';

  return (
    <div className="sbx-bp">
      <button type="button" className="disc" aria-expanded={open} onClick={toggle}>
        <span className="bx" aria-hidden="true">
          {open ? '−' : '+'}
        </span>
        Bachelor project · {bpSummary.charAt(0).toLowerCase() + bpSummary.slice(1)}
      </button>
      {open && (
      <div className="col bp-body">
      {info.status === 'loading' && (
        <p className="px sb-wait" role="status">
          Checking eligibility
          <span className="cur" />
        </p>
      )}
      {info.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col sb-g8">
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

      {info.status === 'ready' && !eligible && !project.included && (
        <p className="mut sb-m0">
          {name} isn't eligible yet. {info.eligibility?.summary || 'Semesters 1–6 (up to two failed courses) and every English course, RPW included, must be done.'}
        </p>
      )}

      {info.status === 'ready' && (eligible || project.included) && (
        <>
          <fieldset className="bp-seasons">
            <legend className="bp-hide">When does {name} do the project?</legend>
            {[...SEASONS].sort((a, b) => Number(b === termSeason) - Number(a === termSeason)).map((s) => (
              <label key={s} className={`bp-season ${season === s ? 'on' : ''}`.trim()}>
                <input type="radio" name="bp-season" value={s} checked={season === s} disabled={!canChange} onChange={() => setSeason(s)} />
                {When(s)}
              </label>
            ))}
          </fieldset>

          {liveHere ? (
            <div className="row wrap sb-g8" aria-label="Courses with the bachelor project">
              <Count label="Core" value={groups.core.length} max={LIMITS.core} />
              <Count label="Humanities" value={groups.huma.length} max={LIMITS.huma} />
              {groups.electives.length > 0 && <Count label="Electives" value={groups.electives.length} max={0} />}
              <span className="mut bp-note">With the project, every course needs paid or deferred extra hours.</span>
            </div>
          ) : (
            !inThisTerm && <p className="mut sb-m0">Nothing changes in this draft.</p>
          )}

          {/* The one warning about the limits once the project is in this term (the red chip marks which). */}
          {liveHere && problems.length > 0 && (
            <div className="col bp-over" role="status" id="bp-over">
              {problems.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </div>
          )}

          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col sb-g6">
                <b className="px">Nothing was changed</b>
                <span>{error}</span>
              </div>
            </div>
          )}

          <div className="row wrap bp-actions">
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
            {!sameSeason && (
              <button
                type="button"
                className="btn pri"
                onClick={add}
                disabled={!canChange || (!eligible && !project.included) || problems.length > 0}
                aria-describedby={addWhy ? 'bp-add-why' : liveHere && problems.length > 0 ? 'bp-over' : undefined}
                title={problems.length > 0 ? problems.join(' ') : undefined}
              >
                <i className="ic ic-grad" aria-hidden="true" />
                {busy === 'add' ? 'Saving…' : season === termSeason ? 'Add to this term' : 'Plan for next term'}
              </button>
            )}
            {!sameSeason && addWhy && <ReasonBox id="bp-add-why">{addWhy}</ReasonBox>}
          </div>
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
            <div className="col sb-g6">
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
              <div className="col sb-g6">
                <b className="px">Could not take the project off</b>
                <span>{removeError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row sb-g12">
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
      </div>
      )}
    </div>
  );
}
