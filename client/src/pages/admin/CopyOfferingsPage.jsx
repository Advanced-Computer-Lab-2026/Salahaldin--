import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { coursesApi } from '../../services/coursesApi.js';
import { SEASONS } from '../../utils/courses.js';
import { defaultTerm, slotSummary, sortTerms, termLabel } from '../../utils/offerings.js';
import './CopyOfferingsPage.css';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const termTime = (term, sorted) => (term?.termStart ? new Date(term.termStart).getTime() : -sorted.indexOf(term));

const SEASON_BOUND_TERMS = ['Winter', 'Spring'];
function wrongSeason(seasons, targetSeason) {
  if (!SEASON_BOUND_TERMS.includes(targetSeason) || !seasons?.length || seasons.includes(targetSeason)) return null;
  return seasons;
}

const SKIP_CHIP = {
  copy: () => <span className="chip blue">Copied as a draft</span>,
  already: () => <span className="chip amber">Skipped: already there</span>,
  season: (row) => <span className="chip amber">Skipped: {row.seasons.join(' / ')} course</span>
};

const PREVIEW_COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0,1.6fr)',
    render: (row) => (
      <>
        {row.offering.course?.courseCode || '—'}
        <span className="sub">{row.offering.course?.courseName}</span>
      </>
    )
  },
  {
    key: 'instructors',
    header: 'Instructors',
    width: 'minmax(0,1.2fr)',
    render: (row) => (row.offering.instructors?.length ? row.offering.instructors.join(', ') : '—')
  },
  { key: 'slots', header: 'Slots', width: 'minmax(0,1fr)', render: (row) => slotSummary(row.offering.slots) },
  {
    key: 'result',
    header: 'Will be',
    width: '200px',
    render: (row) => SKIP_CHIP[row.outcome](row)
  }
];

export default function CopyOfferingsPage() {
  const [searchParams] = useSearchParams();
  const resultRef = useRef(null);
  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [form, setForm] = useState({ sourceYear: '', sourceSeason: '', targetTerm: searchParams.get('term') || '' });
  const [preview, setPreview] = useState({ status: 'idle', source: [], target: [], seasons: new Map(), error: '' });
  const [submit, setSubmit] = useState({ status: 'idle', error: '', result: null });
  const [submitted, setSubmitted] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [previewKey, setPreviewKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setTerms({ status: 'loading', data: [], error: '' });
    termsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const sorted = sortTerms(data || []);
        setTerms({ status: 'ready', data: sorted, error: '' });
        setForm((prev) => (sorted.some((t) => t._id === prev.targetTerm) ? prev : { ...prev, targetTerm: defaultTerm(sorted)?._id || '' }));
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTerms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const sorted = terms.data;
  const years = useMemo(() => [...new Set(sorted.map((t) => t.year))].sort((a, b) => b - a), [sorted]);
  const target = sorted.find((t) => t._id === form.targetTerm) || null;
  const source = sorted.find((t) => String(t.year) === form.sourceYear && t.season === form.sourceSeason) || null;

  const problems = {};
  if (!form.sourceYear) problems['co-year'] = 'Choose the year to copy from.';
  if (!form.sourceSeason) problems['co-season'] = 'Choose the season to copy from.';
  if (!form.targetTerm) problems['co-target'] = 'Choose the term to copy into.';
  if (form.sourceYear && form.sourceSeason && !source) problems['co-season'] = `There is no ${form.sourceSeason} ${form.sourceYear} term.`;
  if (source && target && source._id === target._id) problems['co-target'] = 'The target must be a different term from the source.';
  else if (source && target && termTime(source, sorted) >= termTime(target, sorted)) {
    problems['co-target'] = `${termLabel(source)} is not before ${termLabel(target)}. Copy from a previous term into a later one.`;
  }
  const valid = Object.keys(problems).length === 0;

  useEffect(() => {
    if (!valid || !source || !target) {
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
  }, [valid, source?._id, target?._id, previewKey]);

  const courseId = (offering) => String(offering.course?._id || offering.course);
  const inTarget = new Set(preview.target.map(courseId));
  const rows = preview.source
    .map((offering) => {
      if (inTarget.has(courseId(offering))) return { offering, outcome: 'already' };
      const seasons = target ? wrongSeason(preview.seasons.get(courseId(offering)), target.season) : null;
      return seasons ? { offering, outcome: 'season', seasons } : { offering, outcome: 'copy' };
    })
    .sort((a, b) => String(a.offering.course?.courseCode).localeCompare(String(b.offering.course?.courseCode)));
  const toCopy = rows.filter((r) => r.outcome === 'copy').length;
  const already = rows.filter((r) => r.outcome === 'already').length;
  const offSeason = rows.filter((r) => r.outcome === 'season').length;

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setSubmit({ status: 'idle', error: '', result: null });
  };

  const copy = async (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (!valid || submit.status === 'saving') {
      requestAnimationFrame(() => document.querySelector('.co-win [aria-invalid="true"]')?.focus());
      return;
    }
    setSubmit({ status: 'saving', error: '', result: null });
    try {
      const result = await offeringsApi.duplicate({ sourceYear: source.year, sourceSeason: source.season, targetTerm: target._id });
      setSubmit({ status: 'done', error: '', result });
      setPreviewKey((k) => k + 1);
      requestAnimationFrame(() => resultRef.current?.focus());
    } catch (err) {
      setSubmit({ status: 'idle', error: err.message, result: null });
      requestAnimationFrame(() => document.querySelector('.co-win [aria-invalid="true"]')?.focus());
    }
  };

  const result = submit.result;
  const targetLink = target ? `/admin/offerings?term=${target._id}` : '/admin/offerings';

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS', 'COPY_OFFERINGS']}
      backTo={targetLink}
      help="Copies arrive as unpublished drafts with no students. Check them, fix any clash, then publish them."
    >
      <PageHead title="Copy offerings" subtitle="Copies arrive as unpublished drafts with no students. Check them, fix any clash, then publish." />

      {terms.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load the academic terms</b>
            <span>{terms.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {!result && (
        <form onSubmit={copy} noValidate className="win co-win">
          <div className="co-sect">
            <div className="shd">
              <h2>Choose the terms</h2>
            </div>
            <div className="co-grid">
              <Field
                id="co-year"
                label="Copy from year"
                as="select"
                value={form.sourceYear}
                onChange={(e) => setField('sourceYear', e.target.value)}
                error={submitted ? problems['co-year'] : undefined}
                disabled={terms.status !== 'ready'}
              >
                <option value="">Choose a year</option>
                {years.map((year) => (
                  <option key={year} value={String(year)}>
                    {year}
                  </option>
                ))}
              </Field>
              <Field
                id="co-season"
                label="Copy from season"
                as="select"
                value={form.sourceSeason}
                onChange={(e) => setField('sourceSeason', e.target.value)}
                error={submitted || (form.sourceYear && form.sourceSeason) ? problems['co-season'] : undefined}
                disabled={terms.status !== 'ready'}
              >
                <option value="">Choose a season</option>
                {SEASONS.map((season) => (
                  <option key={season} value={season}>
                    {season}
                  </option>
                ))}
              </Field>
              <Field
                id="co-target"
                label="Copy into term"
                as="select"
                value={form.targetTerm}
                onChange={(e) => setField('targetTerm', e.target.value)}
                error={submitted || (source && target) ? problems['co-target'] : undefined}
                disabled={terms.status !== 'ready'}
              >
                <option value="">Choose a term</option>
                {sorted.map((t) => (
                  <option key={t._id} value={t._id}>
                    {termLabel(t)}
                  </option>
                ))}
              </Field>
            </div>
            <span className="help">Only terms that exist can be chosen</span>
          </div>
          {submit.error && (
            <div className="alert co-in" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>Nothing was copied. {cleanMessage(submit.error)}</span>
            </div>
          )}
          {!valid && <p className="mut co-in">Choose a previous term to copy from and a later term to copy into. Its offerings are listed here first.</p>}
          {valid && preview.status === 'loading' && (
            <p className="px co-in" role="status">
              Loading
              <span className="cur" />
            </p>
          )}
          {valid && preview.status === 'error' && (
            <div className="alert co-in" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>Could not load the offerings to check them: {cleanMessage(preview.error)} You can still copy; the server checks everything.</span>
            </div>
          )}
          {valid && preview.status === 'ready' && (
            <>
              <div className="rescap co-cap">
                <b>
                  {termLabel(source)} · {plural(rows.length, 'offering', 'offerings')}
                </b>
                <span className="mut">
                  {[
                    `${toCopy} will be copied`,
                    already ? `${already} ${already === 1 ? 'is' : 'are'} already in ${termLabel(target)}` : null,
                    offSeason ? `${offSeason} not offered in ${target.season}` : null
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              <DataTable
                label={`Offerings of ${termLabel(source)}`}
                className="co-table"
                columns={PREVIEW_COLUMNS}
                rows={rows}
                getRowKey={(r) => r.offering._id}
                emptyTitle="Nothing to copy"
                emptyMessage={`${termLabel(source)} has no course offerings.`}
              />
              {rows.length > 0 && (
                <p className="mut co-in">
                  The course, instructors, eligible groups and every slot with its day, time, room and capacity are copied. Students, seat counts, schedules,
                  requests, publication status and history are not. A course already in {termLabel(target)} is skipped, never overwritten.
                </p>
              )}
            </>
          )}
          <div className="co-foot">
            <span className="sp" />
            <Link className="btn" to={targetLink}>
              Cancel
            </Link>
            <button type="submit" className="btn pri" disabled={submit.status === 'saving' || (valid && preview.status === 'ready' && toCopy === 0)}>
              {submit.status === 'saving'
                ? 'Copying…'
                : valid && preview.status === 'ready'
                  ? `Copy ${plural(toCopy, 'offering', 'offerings')}`
                  : 'Copy offerings'}
            </button>
          </div>
        </form>
      )}

      {result && (
        <Window
          title={`Copied into ${termLabel(result.targetTerm)}`}
          icon="check"
          bodyClassName="win-b col co-result"
          footer={
            <>
              <button type="button" className="btn" onClick={() => setSubmit({ status: 'idle', error: '', result: null })}>
                Copy another term
              </button>
              <span className="sp" />
              <Link className="btn pri" to={`/admin/offerings?term=${result.targetTerm?._id || form.targetTerm}`}>
                <i className="ic ic-list" aria-hidden="true" />
                Review and publish the drafts
              </Link>
            </>
          }
        >
          <h2 className="h2" tabIndex={-1} ref={resultRef}>
            {plural(result.created?.length || 0, 'offering', 'offerings')} copied from {termLabel(result.sourceTerm)}
          </h2>
          <p>Every copy is an unpublished draft. Check them, fix any clash below, then publish them so they can be scheduled.</p>

          {result.conflicts?.length > 0 && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">{plural(result.conflicts.length, 'clash to fix', 'clashes to fix')}</b>
                {result.conflicts.map((c) => (
                  <span key={c.message}>
                    <b>{c.type}:</b> {c.message}
                  </span>
                ))}
              </div>
            </div>
          )}

          {result.skipped?.length > 0 && (
            <div className="alert info" role="status">
              <i className="ic ic-file lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">{plural(result.skipped.length, 'offering skipped', 'offerings skipped')}</b>
                {result.skipped.map((s, i) => (
                  <span key={`${s.courseCode}-${i}`}>{s.reason}</span>
                ))}
              </div>
            </div>
          )}

          {result.created?.length > 0 && (
            <ul className="co-created">
              {result.created.map((o) => (
                <li key={o._id}>
                  <Link to={`/admin/offerings/${o._id}`}>
                    {o.course?.courseCode} · {o.course?.courseName}
                  </Link>{' '}
                  <span className="mut">{slotSummary(o.slots)}</span>
                </li>
              ))}
            </ul>
          )}
        </Window>
      )}
    </Shell>
  );
}
