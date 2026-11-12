import { useEffect, useState } from 'react';
import Window from '../../components/ui/Window.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { keepTerm, normalizeDraft } from '../../utils/draftSchedule.js';

// req 60: the Advisor or Coordinator adds the bachelor project to an eligible student's draft and chooses whether
// it is taken in Winter or Spring. In the draft's own season the student takes at most four courses with it:
// at most two core courses and two humanities (German, Seminar, Introduction to Management, Project Management).
// Those courses are extra hours, so each needs an extra-hours request the Coordinator approves and the student pays
// or defers. Saving calls PATCH /api/advisingSchedules/:studentId/bachelor-project, which a teammate builds; until
// it exists the window says so and nothing changes. The counts here are a guide; the server has the final say.
//
// <BachelorProjectWindow studentId draft={normalized draft} editable canEdit name onSaved={(nextDraft, message) => ...} />

const SEASONS = ['Winter', 'Spring'];

// 501 (stub), or a 404 without the API's JSON reply (no such route yet): the server part isn't finished.
const notBuiltYet = (err) => err?.status === 501 || (err?.status === 404 && /\(error 404\)/.test(err.message || ''));
const NOT_BUILT = "The bachelor project can't be saved yet because the server part isn't finished. Try again once it is.";

const LIMITS = { all: 4, core: 2, huma: 2 };

function Count({ label, value, max }) {
  const over = value > max;
  return (
    <span className={`chip ${over ? 'red' : value === max ? 'amber' : ''}`.trim()}>
      {label} {value} / {max}
    </span>
  );
}

export default function BachelorProjectWindow({ studentId, draft, editable, canEdit, name, onSaved }) {
  const [eligibility, setEligibility] = useState({ status: 'loading', data: null, error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const termSeason = draft.term?.season || '';
  const project = draft.bachelorProject || { included: false, season: null };
  const [season, setSeason] = useState(project.season || (SEASONS.includes(termSeason) ? termSeason : 'Winter'));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setEligibility({ status: 'loading', data: null, error: '' });
    studentsApi
      .advisingSummary(studentId, { signal: controller.signal })
      .then((data) => setEligibility({ status: 'ready', data: data?.bachelorProject || null, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setEligibility({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, loadKey]);

  // Keep the radio on the saved season after a save or a reload.
  useEffect(() => {
    if (project.season) setSeason(project.season);
  }, [project.season]);

  const eligible = eligibility.data?.eligible === true;
  const huma = draft.courses.filter((c) => c.type === 'Huma').length;
  const core = draft.courses.length - huma;
  const thisTerm = (included, chosen) => included && chosen === termSeason;
  const canChange = editable && canEdit && !busy;

  const save = async (body, message) => {
    if (!canChange) return;
    setBusy(body.included ? 'add' : 'remove');
    setError('');
    try {
      const next = normalizeDraft(await draftSchedulesApi.setBachelorProject(studentId, draft.termId || undefined, body));
      onSaved(keepTerm(draft, next), message);
    } catch (err) {
      setError(notBuiltYet(err) ? NOT_BUILT : err.message);
    } finally {
      setBusy('');
    }
  };

  const add = () =>
    save(
      { included: true, season },
      project.included ? `The bachelor project now runs in ${season}.` : `The bachelor project was added to ${name}'s draft for ${season}.`
    );
  const takeOff = () => save({ included: false }, `The bachelor project was taken off ${name}'s draft.`);

  return (
    <Window title="BACHELOR_PROJECT.DB" icon="grad" bodyClassName="win-b col bp-body">
      {eligibility.status === 'loading' && (
        <p className="px" role="status" style={{ margin: 0, fontSize: 13 }}>
          Checking eligibility
          <span className="cur" style={{ marginLeft: 8 }} />
        </p>
      )}
      {eligibility.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not check bachelor-project eligibility</b>
            <span>{eligibility.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setLoadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {eligibility.status === 'ready' && (
        <>
          <div className="row wrap bp-line">
            <span className="px bp-key">Eligibility</span>
            <span className={`chip ${eligible ? 'green' : 'red'}`}>{eligible ? 'Eligible' : 'Not eligible'}</span>
            <span className="px bp-key">On this draft</span>
            {project.included ? <span className="chip blue">Yes · {project.season}</span> : <span className="chip">No</span>}
          </div>
          {eligibility.data?.summary && <span className="help">{eligibility.data.summary}</span>}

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

              {thisTerm(true, season) ? (
                <div className="col" style={{ gap: 8 }}>
                  <div className="row wrap" style={{ gap: 8 }} aria-label="Courses with the bachelor project">
                    <Count label="Courses" value={draft.courses.length} max={LIMITS.all} />
                    <Count label="Core" value={core} max={LIMITS.core} />
                    <Count label="Humanities" value={huma} max={LIMITS.huma} />
                  </div>
                  <div className="alert info" role="note">
                    <i className="ic ic-coin lg" aria-hidden="true" />
                    <span>
                      With the project, {name} takes at most four courses: two core and two humanities (German, Seminar, Introduction to
                      Management or Project Management). They are extra hours, so each needs an extra-hours request that the coordinator
                      approves and {name} pays or adds to the next installment.
                    </span>
                  </div>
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
                {project.included && (
                  <button type="button" className="btn" onClick={takeOff} disabled={!canChange}>
                    <i className="ic ic-x" aria-hidden="true" />
                    {busy === 'remove' ? 'Taking it off…' : 'Take it off'}
                  </button>
                )}
                <span className="sp" />
                <button
                  type="button"
                  className="btn pri"
                  onClick={add}
                  disabled={!canChange || (!eligible && !project.included) || (project.included && project.season === season)}
                >
                  <i className="ic ic-grad" aria-hidden="true" />
                  {busy === 'add'
                    ? 'Saving…'
                    : !project.included
                      ? `Add the bachelor project (${season})`
                      : project.season === season
                        ? `Saved for ${season}`
                        : `Move to ${season}`}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </Window>
  );
}
