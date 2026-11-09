import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { coursesApi } from '../../services/coursesApi.js';
import { SEASONS } from '../../utils/courses.js';
import { defaultTerm, slotSummary, sortTerms, termLabel } from '../../utils/offerings.js';
import './CopyOfferingsPage.css';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Which term comes first: by start date, like the server's termOrder (sortTerms already orders newest first).
const termTime = (term, sorted) => (term?.termStart ? new Date(term.termStart).getTime() : -sorted.indexOf(term));

// The server's season rule (same as req 22): a course whose catalogue seasons don't include a Winter or Spring
// target term is skipped. Summer takes any course. Returns the course's seasons when it would be skipped, else null.
const SEASON_BOUND_TERMS = ['Winter', 'Spring'];
function wrongSeason(seasons, targetSeason) {
  if (!SEASON_BOUND_TERMS.includes(targetSeason) || !seasons?.length || seasons.includes(targetSeason)) return null;
  return seasons;
}

// What the copy will do with one source offering: 'copy', 'already' (the target term has the course) or 'season'.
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

// Administrator "Copy offerings" (req 24): copy every course offering of a previous Winter, Spring or Summer term
// into a later term. The server (POST /api/courseOfferings/duplicate) copies the course, instructors, eligible groups
// and every lecture, tutorial and lab slot with its day, times, room and maximum capacity. Every copy is an
// unpublished draft with no students; a course already offered in the target term is skipped. Room and instructor
// clashes are listed so the Administrator can fix the drafts (req 25) before publishing them (req 27).
export default function CopyOfferingsPage() {
  const [searchParams] = useSearchParams();
  const summaryRef = useRef(null);
  const resultRef = useRef(null);
  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [form, setForm] = useState({ sourceYear: '', sourceSeason: '', targetTerm: searchParams.get('term') || '' });
  const [preview, setPreview] = useState({ status: 'idle', source: [], target: [], seasons: new Map(), error: '' });
  const [submit, setSubmit] = useState({ status: 'idle', error: '', result: null });
  const [submitted, setSubmitted] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // Bumped after every copy, so the preview reloads the target term (it now has the new drafts).
  const [previewKey, setPreviewKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setTerms({ status: 'loading', data: [], error: '' });
    termsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const sorted = sortTerms(data || []);
        setTerms({ status: 'ready', data: sorted, error: '' });
        // Default target: the term from the Offerings page, else the current term.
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

  // The same checks as the server, so the Administrator sees them before copying.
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

  // Preview: the source term's offerings, which of their courses the target term already has, and each course's
  // catalogue seasons (the offering list doesn't carry them) for the season rule.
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
  }, [valid, source?._id, target?._id, previewKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const courseId = (offering) => String(offering.course?._id || offering.course);
  const inTarget = new Set(preview.target.map(courseId));
  // The same order as the server: a course already in the target term first, then the season rule.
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

  const fieldErrors = submitted ? Object.entries(problems).map(([id, text]) => ({ id, text })) : [];

  const copy = async (event) => {
    event.preventDefault();
    setSubmitted(true);
    if (!valid || submit.status === 'saving') {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setSubmit({ status: 'saving', error: '', result: null });
    try {
      const result = await offeringsApi.duplicate({ sourceYear: source.year, sourceSeason: source.season, targetTerm: target._id });
      setSubmit({ status: 'done', error: '', result });
      setPreviewKey((k) => k + 1); // the target term now has the copies: "Copy another term" must see them
      requestAnimationFrame(() => resultRef.current?.focus());
    } catch (err) {
      setSubmit({ status: 'idle', error: err.message, result: null });
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  const result = submit.result;
  const targetLink = target ? `/admin/offerings?term=${target._id}` : '/admin/offerings';

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS', 'COPY_OFFERINGS']}
      backTo={targetLink}
      tip="Copies arrive as unpublished drafts with no students. Check them, fix any clash, then publish them."
      keybar={[
        { label: 'FROM', value: source ? termLabel(source) : '–' },
        { label: 'INTO', value: target ? termLabel(target) : '–' },
        { label: 'TO COPY', value: preview.status === 'ready' ? `${toCopy}` : '–' }
      ]}
    >
      <PageHead title="Copy offerings" subtitle="Copy every course offering of a previous term into a later term, as unpublished drafts." />

      {terms.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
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

      <ErrorSummary
        ref={summaryRef}
        title={submit.error ? 'Nothing was copied' : 'There is a problem'}
        fieldErrors={fieldErrors}
        messages={[submit.error]}
      />

      <form onSubmit={copy} noValidate className="col co-form">
        <Window
          title="1 · Choose the terms"
          icon="cal"
          footer={<span className="mut">Only terms that already exist can be chosen. Create a term under Academic terms first.</span>}
        >
          <div className="row wrap co-fields">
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
        </Window>

        {!result && (
          <Window
            title={source && target && valid ? `2 · Check · ${termLabel(source)} → ${termLabel(target)}` : '2 · Check'}
            icon="list"
            bodyClassName="win-b col co-preview"
            footer={
              <>
                <Link className="btn" to={targetLink}>
                  Cancel
                </Link>
                <span className="sp" />
                <button
                  type="submit"
                  className="btn pri"
                  disabled={submit.status === 'saving' || (valid && preview.status === 'ready' && toCopy === 0)}
                >
                  <i className="ic ic-file" aria-hidden="true" />
                  {submit.status === 'saving'
                    ? 'Copying…'
                    : valid && preview.status === 'ready'
                      ? `Copy ${plural(toCopy, 'offering', 'offerings')} as drafts`
                      : 'Copy offerings'}
                </button>
              </>
            }
          >
            {!valid && <p className="mut">Choose a previous term to copy from and a later term to copy into. Its offerings are listed here first.</p>}
            {valid && preview.status === 'loading' && (
              <p className="px" role="status">
                Loading
                <span className="cur" />
              </p>
            )}
            {valid && preview.status === 'error' && (
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <span>Could not load the offerings to check them: {preview.error} You can still copy; the server checks everything.</span>
              </div>
            )}
            {valid && preview.status === 'ready' && (
              <>
                <div className="row wrap co-counts" aria-label="What will happen">
                  <span className="chip">
                    {plural(rows.length, 'offering', 'offerings')} in {termLabel(source)}
                  </span>
                  <span className="chip blue">{toCopy} to copy</span>
                  <span className="chip amber">
                    {already} already in {termLabel(target)}
                  </span>
                  {offSeason > 0 && (
                    <span className="chip amber">
                      {offSeason} not offered in {target.season}
                    </span>
                  )}
                </div>
                {rows.length > 0 && (
                  <div className="alert info" role="note">
                    <i className="ic ic-file lg" aria-hidden="true" />
                    <span>
                      Copied: the course, instructors, eligible groups, and every lecture, tutorial and lab with its day, times, room and maximum
                      capacity. Not copied: students, seat counts, schedules, swap or change requests, publication status and history. A course that
                      is already in {termLabel(target)} is skipped, never overwritten, and so is a Winter-only or Spring-only course copied into
                      the other season.
                    </span>
                  </div>
                )}
                <DataTable
                  label={`Offerings of ${termLabel(source)}`}
                  className="co-table"
                  columns={PREVIEW_COLUMNS}
                  rows={rows}
                  getRowKey={(r) => r.offering._id}
                  emptyTitle="Nothing to copy"
                  emptyMessage={`${termLabel(source)} has no course offerings.`}
                />
              </>
            )}
          </Window>
        )}
      </form>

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
              <div className="col" style={{ gap: 6 }}>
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
              <div className="col" style={{ gap: 6 }}>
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
