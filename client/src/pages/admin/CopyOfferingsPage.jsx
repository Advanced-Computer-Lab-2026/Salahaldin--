import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Stepper from '../../components/s3/Stepper.jsx';
import FloppyFace, { S3State } from '../../components/s3/FloppyFace.jsx';
import useFitRows from '../../components/s3/useFitRows.js';
import '../../components/s3/s3.css';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { coursesApi } from '../../services/coursesApi.js';
import { defaultTerm, slotSummary, sortTerms, termLabel } from '../../utils/offerings.js';

const STEPS = ['Choose the terms', 'Check the offerings', 'Done'];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const termTime = (term, sorted) => (term?.termStart ? new Date(term.termStart).getTime() : -sorted.indexOf(term));

const SEASON_BOUND_TERMS = ['Winter', 'Spring'];
function wrongSeason(seasons, targetSeason) {
  if (!SEASON_BOUND_TERMS.includes(targetSeason) || !seasons?.length || seasons.includes(targetSeason)) return null;
  return seasons;
}

/* The server copies every offering of the source term (no subset), so step 2 shows what will happen to each one. */
export default function CopyOfferingsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const summaryRef = useRef(null);
  const rowsRef = useRef(null);
  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [from, setFrom] = useState('');
  const [into, setInto] = useState(searchParams.get('term') || '');
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [preview, setPreview] = useState({ status: 'idle', source: [], target: [], seasons: new Map(), error: '' });
  const [submit, setSubmit] = useState({ status: 'idle', error: '', result: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setTerms({ status: 'loading', data: [], error: '' });
    termsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const sorted = sortTerms(data || []);
        setTerms({ status: 'ready', data: sorted, error: '' });
        setInto((prev) => (sorted.some((t) => t._id === prev) ? prev : defaultTerm(sorted)?._id || ''));
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTerms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const sorted = terms.data;
  const source = sorted.find((t) => t._id === from) || null;
  const target = sorted.find((t) => t._id === into) || null;

  useEffect(() => {
    if (!source || !target || source._id === target._id) {
      setPreview({ status: 'idle', source: [], target: [], seasons: new Map(), error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setPreview((prev) => ({ ...prev, status: 'loading', error: '' }));
    Promise.all([
      offeringsApi.list(source._id, { signal: controller.signal }),
      offeringsApi.list(target._id, { signal: controller.signal }),
      coursesApi.list({ signal: controller.signal })
    ])
      .then(([fromSource, inTarget, catalogue]) =>
        setPreview({
          status: 'ready',
          source: fromSource || [],
          target: inTarget || [],
          seasons: new Map((catalogue || []).map((c) => [String(c._id), c.offeringSeason || []])),
          error: ''
        })
      )
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setPreview({ status: 'error', source: [], target: [], seasons: new Map(), error: err.message });
      });
    return () => controller.abort();
  }, [source?._id, target?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const courseId = (offering) => String(offering.course?._id || offering.course);
  const rows = useMemo(() => {
    const inTarget = new Set(preview.target.map(courseId));
    return preview.source
      .map((offering) => {
        if (inTarget.has(courseId(offering))) return { offering, outcome: 'already' };
        const seasons = target ? wrongSeason(preview.seasons.get(courseId(offering)), target.season) : null;
        return seasons ? { offering, outcome: 'season', seasons } : { offering, outcome: 'copy' };
      })
      .sort((a, b) => String(a.offering.course?.courseCode).localeCompare(String(b.offering.course?.courseCode), 'en', { numeric: true }));
  }, [preview, target]);
  const toCopy = rows.filter((r) => r.outcome === 'copy').length;

  useFitRows(rowsRef, [rows.length, step]);

  /* step 1 problems, shown only after Next */
  const problems = [];
  if (!from) problems.push('Choose the term to copy from.');
  if (!into) problems.push('Choose the term to copy into.');
  if (source && target && source._id === target._id) problems.push('Copy into a different term from the one you copy from.');
  else if (source && target && termTime(source, sorted) >= termTime(target, sorted)) problems.push(`The term you copy into must come after ${termLabel(source)}.`);
  else if (source && target && preview.status === 'ready' && rows.length === 0) problems.push(`${termLabel(source)} has no offerings to copy.`);
  else if (source && target && preview.status === 'loading') problems.push('Checking the offerings… Try again in a moment.');
  else if (preview.status === 'error') problems.push(`The offerings could not load. ${preview.error}`);
  const shownProblems = tried ? problems : [];

  const next = () => {
    setTried(true);
    if (problems.length) {
      setTimeout(() => document.getElementById(!from ? 'cp-from' : 'cp-into')?.focus(), 0);
      return;
    }
    setTried(false);
    setStep(1);
  };

  const copy = async () => {
    if (submit.status === 'saving') return;
    if (toCopy === 0) {
      setTried(true);
      return;
    }
    setSubmit({ status: 'saving', error: '', result: null });
    try {
      const result = await offeringsApi.duplicate({ sourceYear: source.year, sourceSeason: source.season, targetTerm: target._id });
      setSubmit({ status: 'done', error: '', result });
      setStep(2);
    } catch (err) {
      setSubmit({ status: 'idle', error: err.message, result: null });
      setTimeout(() => summaryRef.current?.focus(), 0);
    }
  };

  const again = () => {
    setStep(0);
    setTried(false);
    setFrom('');
    setSubmit({ status: 'idle', error: '', result: null });
  };

  const result = submit.result;
  const intoPath = target ? `/admin/offerings?term=${target._id}` : '/admin/offerings';
  const step2Why = step === 1 && tried && toCopy === 0 ? 'Nothing can be copied: every offering is already there or belongs to another season.' : '';
  const reason = step === 0 ? (shownProblems.length === 1 ? shownProblems[0] : shownProblems.length ? `Fix the ${shownProblems.length} problems first.` : '') : step2Why;

  const termOptions = (
    <>
      <option value="">Choose a term</option>
      {sorted.map((t) => (
        <option key={t._id} value={t._id}>
          {termLabel(t)}
        </option>
      ))}
    </>
  );

  return (
    <Shell path={['ADMINISTRATOR', 'OFFERINGS', 'COPY_OFFERINGS']} backTo={intoPath} help="Copies arrive as unpublished drafts with no students. Check them, fix any clash, then publish them.">
      <div className="s3">
        <PageHead title="Copy offerings" subtitle="Copy a past term’s offerings into a later term as unpublished drafts." />

        {terms.status === 'error' && (
          <S3State
            mood="worried"
            action={
              <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            }
          >
            The terms could not load. {terms.error}
          </S3State>
        )}

        <ErrorSummary ref={summaryRef} title="Nothing was copied" fieldErrors={[]} messages={[submit.error]} />

        <div className="win wz">
          <div className="win-t wt">
            <span className="t">
              Step {step + 1} · {STEPS[step]}
            </span>
          </div>
          <Stepper steps={STEPS} current={step} done={step === 2} />

          {step === 0 && (
            <div className="tf-sec">
              <div>
                <h2>Choose the terms</h2>
                <p>Only terms that already exist can be chosen. Create a term under Academic terms first.</p>
              </div>
              <div>
                <div className="g2">
                  <div className={`field${tried && !from ? ' err' : ''}`}>
                    <label htmlFor="cp-from">Copy from</label>
                    <select id="cp-from" value={from} onChange={(e) => setFrom(e.target.value)}>
                      {termOptions}
                    </select>
                    <span className="help">Every offering of this term is copied.</span>
                  </div>
                  <div className={`field${tried && problems.length && from ? ' err' : ''}`}>
                    <label htmlFor="cp-into">Copy into</label>
                    <select id="cp-into" value={into} onChange={(e) => setInto(e.target.value)}>
                      {termOptions}
                    </select>
                    <span className="help">Must come after the term you copy from.</span>
                  </div>
                </div>
                {shownProblems.length > 0 && (
                  <div className="cp-errs">
                    {shownProblems.map((p) => (
                      <span className="msg-err" key={p}>
                        <i className="ic ic-warn" aria-hidden="true" />
                        {p}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 1 && (
            <>
              <div className="ci-sum">
                <span>
                  From <b>{termLabel(source)}</b> into <b>{termLabel(target)}</b>
                </span>
                <span className="chip green">{toCopy} to copy</span>
                {rows.length - toCopy > 0 && <span className="chip amber">{rows.length - toCopy} skipped</span>}
              </div>
              <p className="cp-note">
                Copies keep their slots and instructors, start unpublished, and have no students. An offering already in {termLabel(target)}, or one whose course belongs to another
                season, is skipped.
              </p>
              <div className="tbl tt cpt">
                <div className="tt-body" ref={rowsRef} tabIndex={0} role="region" aria-label="Offerings to copy, scrolls">
                  {rows.map((r) => (
                    <div className={`tr cp-r${r.outcome === 'copy' ? '' : ' off'}`} key={r.offering._id}>
                      <span className="tt-nm">
                        <b>{r.offering.course?.courseCode || '—'}</b>
                        <span>{r.offering.course?.courseName}</span>
                      </span>
                      <span className="tt-dl">
                        <span className="tt-k">Slots</span>
                        {slotSummary(r.offering.slots)}
                      </span>
                      <span className="tt-dl">
                        <span className="tt-k">Will be</span>
                        {r.outcome === 'copy' ? (
                          <span className="chip blue">Copied as a draft</span>
                        ) : r.outcome === 'already' ? (
                          <span className="chip amber">Skipped: already there</span>
                        ) : (
                          <span className="chip amber">Skipped: {r.seasons.join(' / ')} course</span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 2 && result && (
            <div className="tf-sec">
              <div>
                <h2>Done</h2>
                <p>The copies are unpublished drafts. Check them, fix any clash, then publish.</p>
              </div>
              <div className="col ci-done" role="status">
                <FloppyFace mood="happy" size={72} />
                <span className="chip green">{plural(result.created?.length || 0, 'offering', 'offerings')} copied</span>
                <p>
                  Into {termLabel(result.targetTerm || target)} from {termLabel(result.sourceTerm || source)}, as unpublished drafts.
                </p>
                {result.conflicts?.length > 0 && (
                  <div className="notice" role="status">
                    <i className="ic ic-warn" aria-hidden="true" />
                    <span>
                      <b>{plural(result.conflicts.length, 'clash to fix', 'clashes to fix')}: </b>
                      {result.conflicts.map((c) => `${c.type}: ${c.message}`).join(' ')}
                    </span>
                  </div>
                )}
                {result.skipped?.length > 0 && (
                  <p className="mut">
                    {plural(result.skipped.length, 'offering was', 'offerings were')} skipped: {result.skipped.map((s) => s.reason).join(' ')}
                  </p>
                )}
                {result.created?.length > 0 && (
                  <div className="cd-list">
                    {result.created.map((o) => (
                      <Link key={o._id} className="cd-link" to={`/admin/offerings/${o._id}`}>
                        <b>{o.course?.courseCode}</b>
                        <span>{o.course?.courseName}</span>
                        <span className="gobox" aria-hidden="true">
                          ›
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="formbar">
          {step === 0 && (
            <button type="button" className="btn" onClick={() => navigate(intoPath)}>
              <i className="ic ic-left" aria-hidden="true" />
              Back to offerings
            </button>
          )}
          {step === 1 && (
            <button type="button" className="btn" onClick={() => setStep(0)}>
              <i className="ic ic-left" aria-hidden="true" />
              Back
            </button>
          )}
          {step === 2 && (
            <button type="button" className="btn" onClick={again}>
              Copy another term
            </button>
          )}
          <span className="sp" />
          {reason && (
            <span className="why" id="cp-why">
              <i className="ic ic-warn" aria-hidden="true" />
              {reason}
            </span>
          )}
          {step === 0 && (
            <button type="button" className="btn pri" onClick={next} aria-describedby={reason ? 'cp-why' : undefined}>
              Next
              <i className="ic ic-fwd" aria-hidden="true" />
            </button>
          )}
          {step === 1 && (
            <button type="button" className="btn pri" onClick={copy} aria-describedby={reason ? 'cp-why' : undefined}>
              <i className="ic ic-check" aria-hidden="true" />
              {submit.status === 'saving' ? 'Copying…' : `Copy ${plural(toCopy, 'offering', 'offerings')}`}
            </button>
          )}
          {step === 2 && (
            <button type="button" className="btn pri" onClick={() => navigate(`/admin/offerings?term=${result?.targetTerm?._id || into}`)}>
              Go to offerings
            </button>
          )}
        </div>
      </div>
    </Shell>
  );
}
