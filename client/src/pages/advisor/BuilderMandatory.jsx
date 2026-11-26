import { useEffect, useMemo, useState } from 'react';
import BuilderBlock from './BuilderBlock.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import { mandatoryCoursesApi } from '../../services/mandatoryCoursesApi.js';
import { offeringsApi } from '../../services/offeringsApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { normalizeMandatoryCourses } from '../../utils/mandatoryCourses.js';
import { keepTerm, normalizeDraft } from '../../utils/draftSchedule.js';

const sameSet = (a, b) => a.size === b.size && [...a].every((id) => b.has(id));

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export default function BuilderMandatory({ studentId, draft, termLabel, canChange, name, refreshKey, onChanged, onStatus }) {
  const [view, setView] = useState({ status: 'loading', candidates: [], offered: new Set(), error: '' });
  const [retryKey, setRetryKey] = useState(0);
  const [ticks, setTicks] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.candidates.length ? 'refreshing' : 'loading', error: '' }));
    Promise.all([
      mandatoryCoursesApi.get(studentId, { signal: controller.signal }),
      draft.termId ? offeringsApi.list(draft.termId, { signal: controller.signal }) : Promise.resolve([])
    ])
      .then(([mandatory, offerings]) => {
        const offered = new Set(
          (Array.isArray(offerings) ? offerings : [])
            .filter((offering) => offering.publicationStatus === 'Published')
            .map((offering) => String(offering.course?._id ?? offering.course ?? ''))
        );
        const candidates = normalizeMandatoryCourses(mandatory).candidates.sort(
          (a, b) => Number(offered.has(b.id)) - Number(offered.has(a.id)) || a.code.localeCompare(b.code)
        );
        setView({ status: 'ready', candidates, offered, error: '' });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', candidates: [], offered: new Set(), error: err.message });
      });
    return () => controller.abort();
  }, [studentId, draft.termId, refreshKey, retryKey]);

  const inDraft = useMemo(() => new Set(draft.courses.filter((course) => course.mandatory).map((course) => course.id)), [draft.courses]);
  const offeredCandidates = view.candidates.filter((course) => view.offered.has(course.id));
  const ready = view.status === 'ready' || view.status === 'refreshing';

  useEffect(() => {
    if (!ready) return;
    setTicks(inDraft.size > 0 ? new Set(inDraft) : new Set(offeredCandidates.map((course) => course.id)));
  }, [ready, inDraft, view.candidates]);

  const allOfferedInDraft = offeredCandidates.every((course) => inDraft.has(course.id));
  useEffect(() => {
    if (ready) onStatus?.(allOfferedInDraft);
  }, [ready, allOfferedInDraft]);

  const picked = ticks || new Set();
  const dirty = ticks !== null && !sameSet(picked, inDraft);
  const pickedHours = view.candidates.filter((course) => picked.has(course.id)).reduce((sum, course) => sum + (course.hours || 0), 0);
  const leftOut = offeredCandidates.filter((course) => !picked.has(course.id));

  const toggle = (course) =>
    setTicks((current) => {
      const next = new Set(current || []);
      if (next.has(course.id)) next.delete(course.id);
      else next.add(course.id);
      return next;
    });

  const save = async () => {
    if (!canChange || busy || !dirty) return;
    setBusy(true);
    setError('');
    try {
      const next = normalizeDraft(await draftSchedulesApi.selectMandatory(studentId, draft.termId || undefined, [...picked]));
      const codes = view.candidates.filter((course) => picked.has(course.id)).map((course) => course.code);
      onChanged(
        keepTerm(draft, next),
        codes.length ? `Mandatory courses saved: ${codes.join(', ')} ${codes.length === 1 ? 'is' : 'are'} in the draft.` : 'Mandatory courses saved: none are in the draft.'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    {
      key: 'pick',
      header: '',
      width: '48px',
      render: (course) => {
        const offered = view.offered.has(course.id);
        return (
          <Checkbox
            checked={offered && picked.has(course.id)}
            disabled={!offered || !canChange || busy}
            onChange={() => toggle(course)}
            aria-label={`Select ${course.code}`}
          />
        );
      }
    },
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(150px, 1.2fr)',
      render: (course) => (
        <>
          <span className="nm">{course.code}</span>
          <span className="sub">{course.name}</span>
        </>
      )
    },
    { key: 'hours', header: 'Hours', width: '70px', render: (course) => course.hours ?? '—' },
    {
      key: 'reasons',
      header: 'Why it is mandatory',
      width: 'minmax(130px, 1fr)',
      render: (course) => (
        <span className="row sb-tags">
          {course.reasons.map((reason) => (
            <span key={reason.text} className={`chip ${reason.tone}`}>
              {reason.text}
            </span>
          ))}
        </span>
      )
    },
    {
      key: 'term',
      header: 'This term',
      width: 'minmax(0, 1fr)',
      render: (course) =>
        view.offered.has(course.id) ? (
          <span>Offered in {termLabel || 'this term'}</span>
        ) : (
          <span className="mut">Not offered in {termLabel || 'this term'}: stays mandatory for a later term</span>
        )
    }
  ];

  return (
    <BuilderBlock
      id="builder.mandatory"
      title="Mandatory: failed and unattended courses"
      summary={
        !ready
          ? view.status === 'error'
            ? 'Not loaded'
            : 'Loading…'
          : view.candidates.length === 0
            ? 'None'
            : `${plural(view.candidates.length, 'course', 'courses')} · ${inDraft.size} in the draft`
      }
    >
      <div className="alert info">
        <i className="ic ic-book lg" aria-hidden="true" />
        <span>
          Failed and unattended courses come first and use {name}'s hours before anything else. Every one offered this term must be in the
          draft before another course can be added.
        </span>
      </div>

      {view.status === 'loading' && (
        <p className="px sb-wait" role="status">
          Loading the mandatory courses
          <span className="cur" />
        </p>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col sb-g8">
            <b className="px">Could not load the mandatory courses</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setRetryKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {ready && (
        <>
          <DataTable
            label="Mandatory-course candidates"
            className="sb-table sb-mandatory"
            columns={columns}
            rows={view.candidates}
            getRowKey={(course) => course.key}
            loading={view.status === 'refreshing'}
            emptyTitle="No mandatory courses"
            emptyMessage={`${name} has no failed or unattended course to take, so other eligible courses can be added straight away.`}
          />

          {leftOut.length > 0 && (
            <div className="alert warn">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>
                {leftOut.map((course) => course.code).join(', ')} {leftOut.length === 1 ? 'is' : 'are'} offered this term but not ticked. Other courses
                can't be added while an offered mandatory course is left out.
              </span>
            </div>
          )}

          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col sb-g6">
                <b className="px">Could not save the mandatory courses</b>
                <span>{error}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}

          {view.candidates.length > 0 && (
            <div className="row sb-create">
              <span className="help sb-grow">
                {dirty
                  ? `Ticked: ${picked.size} of ${offeredCandidates.length} offered this term · ${pickedHours} credit hours. Not saved yet.`
                  : `Saved: ${inDraft.size} of ${offeredCandidates.length} offered this term ${inDraft.size === 1 ? 'is' : 'are'} in the draft.`}
              </span>
              <button type="button" className="btn" onClick={save} disabled={!canChange || busy || !dirty}>
                <i className="ic ic-check" aria-hidden="true" />
                {busy ? 'Saving…' : dirty ? 'Save mandatory courses' : 'Saved'}
              </button>
            </div>
          )}
        </>
      )}
    </BuilderBlock>
  );
}
