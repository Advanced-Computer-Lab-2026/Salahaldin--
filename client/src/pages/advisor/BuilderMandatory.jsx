import { useEffect, useMemo, useState } from 'react';
import Modal from '../../components/ui/Modal.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import { mandatoryCoursesApi } from '../../services/mandatoryCoursesApi.js';
import { offeringsApi } from '../../services/offeringsApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { normalizeMandatoryCourses } from '../../utils/mandatoryCourses.js';
import { keepTerm, normalizeDraft } from '../../utils/draftSchedule.js';
import EmptyState from '../../components/ui/EmptyState.jsx';

const sameSet = (a, b) => a.size === b.size && [...a].every((id) => b.has(id));
const EMPTY = { status: 'loading', candidates: [], offered: new Set(), pending: {}, decided: [], failedCount: 0, error: '' };

export function useMandatory(studentId, termId, refreshKey, enabled = true) {
  const [view, setView] = useState(EMPTY);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.candidates.length ? 'refreshing' : 'loading', error: '' }));
    Promise.all([
      mandatoryCoursesApi.get(studentId, { signal: controller.signal }),
      termId ? offeringsApi.list(termId, { signal: controller.signal }) : Promise.resolve([])
    ])
      .then(([mandatory, offerings]) => {
        const offered = new Set(
          (Array.isArray(offerings) ? offerings : [])
            .filter((offering) => offering.publicationStatus === 'Published')
            .map((offering) => String(offering.course?._id ?? offering.course ?? ''))
        );
        const data = normalizeMandatoryCourses(mandatory);
        const candidates = data.candidates.sort((a, b) => Number(offered.has(b.id)) - Number(offered.has(a.id)) || a.code.localeCompare(b.code));
        setView({ status: 'ready', candidates, offered, pending: data.pending, decided: data.decided, failedCount: data.failedCount, error: '' });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ ...EMPTY, status: 'error', error: err.message });
      });
    return () => controller.abort();
  }, [studentId, termId, refreshKey, retryKey, enabled]);

  return { ...view, ready: view.status === 'ready' || view.status === 'refreshing', retry: () => setRetryKey((key) => key + 1) };
}

export default function MandatoryWindow({ studentId, draft, mandatory, allowed, name, canChange, onClose, onChanged }) {
  const inDraft = useMemo(() => new Set(draft.courses.filter((course) => course.mandatory).map((course) => course.id)), [draft.courses]);
  const offeredCandidates = mandatory.candidates.filter((course) => mandatory.offered.has(course.id));
  const [ticks, setTicks] = useState(() => (inDraft.size > 0 ? new Set(inDraft) : new Set(offeredCandidates.map((course) => course.id))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dirty = !sameSet(ticks, inDraft);
  const pickedHours = mandatory.candidates.filter((course) => ticks.has(course.id)).reduce((sum, course) => sum + (course.hours || 0), 0);
  const leftOut = offeredCandidates.filter((course) => !ticks.has(course.id));

  const toggle = (course) =>
    setTicks((current) => {
      const next = new Set(current);
      if (next.has(course.id)) next.delete(course.id);
      else next.add(course.id);
      return next;
    });

  const save = async () => {
    if (!canChange || busy || !dirty) return;
    setBusy(true);
    setError('');
    try {
      const next = normalizeDraft(await draftSchedulesApi.selectMandatory(studentId, draft.termId || undefined, [...ticks]));
      const codes = mandatory.candidates.filter((course) => ticks.has(course.id)).map((course) => course.code);
      onChanged(
        keepTerm(draft, next),
        codes.length
          ? `Mandatory courses saved: ${codes.join(', ')} ${codes.length === 1 ? 'is' : 'are'} in the draft.`
          : 'Mandatory courses saved: none are in the draft.'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const why = !canChange ? `Only ${name}'s assigned advisor can change the draft.` : !dirty ? 'Tick or untick a course first.' : '';

  return (
    <Modal title="Choose mandatory courses" icon="book" onClose={onClose} busy={busy}>
      <p className="sbx-m0">
        Failed and unattended courses {name} can take this term. Ticked courses go into the draft first and use {name}'s hours before anything else.
      </p>
      {mandatory.candidates.length === 0 ? (
        <EmptyState title="Nothing mandatory">
          {name} has no failed or unattended course to take, so other eligible courses can be added straight away.
        </EmptyState>
      ) : (
        <div className="sbx-mcl" role="group" aria-label="Mandatory courses">
          {mandatory.candidates.map((course) => {
            const offered = mandatory.offered.has(course.id);
            const on = offered && ticks.has(course.id);
            return (
              <label key={course.key} className={['sbx-mcr', on && 'on', !offered && 'off'].filter(Boolean).join(' ')}>
                <span className="cb" aria-hidden="true">
                  {on ? '✓' : ''}
                </span>
                <input
                  type="checkbox"
                  className="sr"
                  checked={on}
                  disabled={!offered || !canChange || busy}
                  onChange={() => toggle(course)}
                  aria-label={`${course.code} ${course.name}`}
                />
                <span className="sbx-mcn">
                  <b>{course.code}</b> {course.name}
                  {!offered && <span className="sub mut">Not offered this term: stays mandatory for a later term</span>}
                </span>
                <span className="row sbx-why">
                  {course.reasons.map((reason) => (
                    <span key={reason.text} className={`chip ${reason.tone}`}>
                      {reason.text}
                    </span>
                  ))}
                </span>
                <span className="sbx-mch">{course.hours ?? '—'} h</span>
              </label>
            );
          })}
        </div>
      )}
      {mandatory.candidates.length > 0 && (
        <div className="sbx-mct">
          <span>Mandatory hours</span>
          <b>
            {pickedHours} of {allowed ?? '—'} h
          </b>
          {allowed != null && <span>· {Math.max(0, allowed - pickedHours)} h left for other courses</span>}
        </div>
      )}
      {leftOut.length > 0 && (
        <div className="alert warn">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <span>
            {leftOut.map((course) => course.code).join(', ')} {leftOut.length === 1 ? 'is' : 'are'} offered this term but not ticked. Other courses can't be
            added while an offered mandatory course is left out.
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
      <div className="row sb-g12 sbx-end">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          Cancel
        </button>
        {why && <ReasonBox id="mandatory-why">{why}</ReasonBox>}
        <button type="button" className="btn pri" onClick={save} disabled={Boolean(why) || busy} aria-describedby={why ? 'mandatory-why' : undefined}>
          {busy ? 'Saving…' : 'Save choice'}
        </button>
      </div>
    </Modal>
  );
}
