import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import DateField from '../../components/s3/DateField.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './ExamPeriodsPage.css';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { examPeriodsApi } from '../../services/examPeriodsApi.js';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import {
  EMPTY_FORM,
  MAX_EXAMS_PER_DAY,
  MAX_HOLIDAYS,
  MAX_SESSIONS,
  SESSION_KIND_LABEL,
  STATUS_CHIP,
  changedPeriodFields,
  errorList,
  examDays,
  formToBody,
  hasSecondChance,
  periodName,
  periodToForm,
  validatePeriod,
  weekdayOf
} from '../../utils/examPeriods.js';

// Exam timetabling, screen 2 (Administrator): create a term's Midterm or Final exam period, or change one
// (/admin/exams/periods/:periodId/edit). Picking the term and kind fills in that season's default sessions
// (GET /examPeriods/defaults). The same rules as the server are checked as you type. Changing a Published period,
// or a change that takes scheduled exams off the timetable, asks first and is then sent with confirm: true.
// A Draft period can be deleted here.

const LIST = '/admin/exams/periods';
const termLabel = (t) => `${t.season} ${t.year}`;
const SESSION_DEFAULT_LABEL = { Midterm: 'Midterm Exam', Final: 'Final Exam' };
const defaultLabel = (periodKind, sessionKind) => (sessionKind === 'SecondChance' ? 'Second chance MT' : SESSION_DEFAULT_LABEL[periodKind] || 'Exam');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const prettyDay = (day) => `${weekdayOf(day)} ${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`;

export default function ExamPeriodFormPage() {
  const { periodId } = useParams();
  const isEdit = Boolean(periodId);
  const navigate = useNavigate();
  const location = useLocation();
  const backTo = typeof location.state?.back === 'string' && location.state.back.startsWith(LIST) ? location.state.back : LIST;

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [periods, setPeriods] = useState({ status: 'loading', data: [], error: '' });
  const [saved, setSaved] = useState({ status: isEdit ? 'loading' : 'idle', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [kinds, setKinds] = useState(null); // { allowed, existing } for the chosen term (create only)
  const [form, setForm] = useState(EMPTY_FORM);
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmSave, setConfirmSave] = useState(''); // the server's 409 reason, while asking to confirm
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [defaultsError, setDefaultsError] = useState('');
  const summaryRef = useRef(null);

  // Terms (for each term's dates and season), every period (for the other period of the term), and the period edited.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    academicTermsApi
      .list({ signal })
      .then((data) => setTerms({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => err.name !== 'AbortError' && setTerms({ status: 'error', data: [], error: err.message }));
    examPeriodsApi
      .list(undefined, { signal })
      .then((data) => setPeriods({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => err.name !== 'AbortError' && setPeriods({ status: 'error', data: [], error: err.message }));
    if (isEdit) {
      examPeriodsApi
        .get(periodId, { signal })
        .then((data) => {
          setSaved({ status: 'ready', data, error: null });
          setForm(periodToForm(data));
        })
        .catch((err) => err.name !== 'AbortError' && setSaved({ status: 'error', data: null, error: err }));
    }
    return () => controller.abort();
  }, [isEdit, periodId, reloadKey]);

  const period = saved.data;
  const term = useMemo(() => {
    const found = terms.data.find((t) => t._id === form.termId);
    return found ? { ...found, label: termLabel(found) } : period ? { ...period.academicTerm } : null;
  }, [terms.data, form.termId, period]);
  // The term's other period, so a Midterm that runs into the Final (or the other way) shows before saving.
  const other = periods.data.find((p) => p.academicTerm?._id === form.termId && p.kind !== form.kind && p._id !== periodId) || null;

  // Create: picking a term asks which kinds it allows and already has; picking the kind fills in its default sessions.
  const chooseTerm = async (termId) => {
    setForm((prev) => ({ ...prev, termId, kind: '', sessions: [] }));
    setKinds(null);
    setDefaultsError('');
    if (!termId) return;
    try {
      const d = await examPeriodsApi.defaults(termId);
      setKinds({ allowed: d.allowedKinds, existing: d.existingKinds });
    } catch (err) {
      setDefaultsError(err.message);
    }
  };
  const loadDefaultSessions = async (termId, kind) => {
    setDefaultsError('');
    try {
      const d = await examPeriodsApi.defaults(termId, kind);
      setForm((prev) => ({
        ...prev,
        sessions: (d.sessions || []).map((s) => ({ label: s.label || '', kind: s.kind, startTime: s.startTime, endTime: s.endTime })),
        maxExamsPerDay: String(d.maxExamsPerDay ?? 2)
      }));
    } catch (err) {
      setDefaultsError(err.message);
    }
  };
  const chooseKind = (kind) => {
    setForm((prev) => ({ ...prev, kind, sessions: [] }));
    if (kind && form.termId) loadDefaultSessions(form.termId, kind);
  };

  const errors = useMemo(
    () => validatePeriod(form, { term, other, kinds, isEdit }),
    [form, term, other, kinds, isEdit]
  );
  const problems = errorList(errors);
  const changes = period ? changedPeriodFields(form, period) : null;
  const changeCount = changes ? Object.keys(changes).length : 0;
  const unsaved = useUnsavedChanges(form, 'this exam period');
  const days = examDays(form.startDate, form.endDate, form.holidays);
  const secondChanceAllowed = hasSecondChance(term?.season, form.kind);
  const show = (text) => (tried ? text : undefined);

  const set = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setServerError('');
  };
  const setRow = (list, i, changesForRow) => {
    setForm((prev) => ({ ...prev, [list]: prev[list].map((row, j) => (j === i ? { ...row, ...changesForRow } : row)) }));
    setServerError('');
  };
  const removeRow = (list, i) => setForm((prev) => ({ ...prev, [list]: prev[list].filter((_, j) => j !== i) }));
  const setSessionKind = (i, kind) => {
    const s = form.sessions[i];
    // A label still at the old kind's default follows the new kind; a label the admin typed stays.
    const label = !s.label || s.label === defaultLabel(form.kind, s.kind) ? defaultLabel(form.kind, kind) : s.label;
    setRow('sessions', i, { kind, label });
  };
  const addSession = () => {
    const last = form.sessions[form.sessions.length - 1];
    setForm((prev) => ({ ...prev, sessions: [...prev.sessions, { label: defaultLabel(prev.kind, 'Exam'), kind: 'Exam', startTime: last?.endTime || '', endTime: '' }] }));
    setTimeout(() => document.getElementById(`pf-ses-${form.sessions.length}-start`)?.focus(), 0);
  };
  const addHoliday = () => {
    setForm((prev) => ({ ...prev, holidays: [...prev.holidays, { date: '', label: '' }] }));
    setTimeout(() => document.getElementById(`pf-hol-${form.holidays.length}-date`)?.focus(), 0);
  };

  const save = async (confirm = false) => {
    setSubmitting(true);
    setServerError('');
    try {
      if (isEdit) {
        const updated = await examPeriodsApi.update(periodId, confirm ? { ...changes, confirm: true } : changes);
        const unplaced = (updated?.examCounts?.unplaced ?? 0) - (period.examCounts?.unplaced ?? 0);
        navigate(backTo, {
          replace: true,
          state: {
            toast: `${periodName(updated || period)} was updated.${unplaced > 0 ? ` ${plural(unplaced, 'exam was', 'exams were')} taken off the timetable.` : ''}${
              period.status === 'Published' && updated?.status !== 'Published' ? ' Publish it again so students see the change.' : ''
            }`
          }
        });
      } else {
        const created = await examPeriodsApi.create(formToBody(form));
        const total = created?.examCounts?.total ?? 0;
        navigate(LIST, {
          replace: true,
          state: {
            toast:
              total > 0
                ? `${periodName(created)} was created with ${plural(total, 'exam', 'exams')} to place, one per published offering.`
                : `${periodName(created)} was created. It has no exams yet: ${created?.academicTerm?.label || 'the term'} has no published offerings. Saving or generating the period later adds them.`
          }
        });
      }
    } catch (err) {
      setSubmitting(false);
      if (isEdit && err.status === 409 && !confirm) {
        // Published, or the change takes scheduled exams off the timetable: ask, then send again with confirm.
        setConfirmSave(err.message);
        return;
      }
      setConfirmSave('');
      setServerError(`${isEdit ? 'The changes were not saved.' : 'The exam period was not created.'} ${err.message}`);
      setTimeout(() => summaryRef.current?.focus(), 0);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    if (submitting) return;
    setTried(true);
    setServerError('');
    if (isEdit && changeCount === 0) return;
    if (problems.length) {
      setTimeout(() => summaryRef.current?.focus(), 0);
      return;
    }
    save(false);
  };

  const deletePeriod = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await examPeriodsApi.remove(periodId);
      navigate(LIST, { replace: true, state: { toast: `${periodName(period)} was deleted, with its exams.` } });
    } catch (err) {
      setDeleting(false);
      setDeleteError(err.message);
    }
  };

  const reason = !tried ? '' : isEdit && changeCount === 0 ? 'No changes to save yet.' : problems.length ? 'Fix the problems above first.' : '';
  const loadFailed = (isEdit && saved.status === 'error') || terms.status === 'error';
  const notFound = isEdit && saved.status === 'error' && (saved.error?.status === 404 || saved.error?.status === 400);
  const loading = (isEdit && saved.status === 'loading') || terms.status === 'loading';

  let body;
  if (notFound) {
    body = (
      <S3State
        title="Exam period not found"
        action={
          <button type="button" className="btn" onClick={() => navigate(LIST)}>
            Back to exam periods
          </button>
        }
      >
        This exam period does not exist, or the link is wrong. It may have been deleted.
      </S3State>
    );
  } else if (loadFailed) {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        }
      >
        The exam period could not load. {saved.error?.message || terms.error}
      </S3State>
    );
  } else if (loading) {
    body = (
      <p className="px" role="status">
        Loading…
      </p>
    );
  } else {
    const termOptions = [...terms.data].sort((a, b) => String(b.termStart).localeCompare(String(a.termStart)));
    const ready = isEdit || (form.termId && form.kind && !errors.kind);
    body = (
      <>
        {isEdit && period.status === 'Published' && (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            This period is published: students already see its timetable. Saving a change sends it back to Generated, to publish again.
          </div>
        )}
        <ErrorSummary ref={summaryRef} fieldErrors={tried ? problems : []} messages={[serverError]} />
        <form className="win" id="pform" onSubmit={submit} {...unsaved.formProps} noValidate aria-label={isEdit ? `Edit ${periodName(period)}` : 'New exam period'}>
          <div className="win-t wt">
            <span className="t">Exam period</span>
          </div>

          <div className="tf-sec">
            <div>
              <h2>Term and kind</h2>
              <p>{isEdit ? 'These cannot change. To use another term or kind, delete this Draft period and create a new one.' : 'Summer terms have a Final only: it carries the midterm too.'}</p>
            </div>
            {isEdit ? (
              <dl className="dl">
                <dt>Term</dt>
                <dd>{period.academicTerm?.label}</dd>
                <dt>Kind</dt>
                <dd>{period.kind}</dd>
              </dl>
            ) : (
              <div className="g2">
                <Field id="pf-term" label="Term" as="select" value={form.termId} onChange={(e) => chooseTerm(e.target.value)} error={show(errors.termId)}>
                  <option value="">Choose a term</option>
                  {termOptions.map((t) => (
                    <option key={t._id} value={t._id}>
                      {termLabel(t)}
                    </option>
                  ))}
                </Field>
                <Field
                  id="pf-kind"
                  label="Kind"
                  as="select"
                  value={form.kind}
                  onChange={(e) => chooseKind(e.target.value)}
                  disabled={!kinds}
                  help={!form.termId ? 'Choose the term first.' : kinds?.existing.length ? `${term?.label} already has: ${kinds.existing.join(' and ')}.` : undefined}
                  error={show(errors.kind)}
                >
                  <option value="">Choose Midterm or Final</option>
                  {(kinds?.allowed || []).map((k) => (
                    <option key={k} value={k} disabled={kinds.existing.includes(k)}>
                      {k}
                      {kinds.existing.includes(k) ? ' (already exists)' : ''}
                    </option>
                  ))}
                </Field>
              </div>
            )}
          </div>

          {defaultsError && (
            <div className="alert" role="alert" style={{ margin: '0 20px' }}>
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{defaultsError}</span>
            </div>
          )}

          {ready && (
            <>
              <div className="tf-sec">
                <div>
                  <h2>Dates</h2>
                  <p>Inside the {term?.label} term{term?.termStart ? ` (${String(term.termStart).slice(0, 10)} to ${String(term.termEnd).slice(0, 10)})` : ''}. Fridays are never exam days.</p>
                </div>
                <div className="col" style={{ gap: 10 }}>
                  <div className="g2">
                    <DateField id="pf-start" label="First day" value={form.startDate} onChange={(v) => set('startDate', v)} error={show(errors.startDate || errors.period)} />
                    <DateField id="pf-end" label="Last day" value={form.endDate} onChange={(v) => set('endDate', v)} error={show(errors.endDate)} />
                  </div>
                  {days.length > 0 && (
                    <p className="pf-days" aria-live="polite">
                      {plural(days.length, 'exam day', 'exam days')}: {prettyDay(days[0])} to {prettyDay(days[days.length - 1])}, without Fridays
                      {form.holidays.length ? ' and holidays' : ''}.
                    </p>
                  )}
                </div>
              </div>

              <div className="tf-sec">
                <div>
                  <h2>Holidays</h2>
                  <p>Days inside the period with no exams, like Arafat Day. The timetable shows them as labelled empty days.</p>
                </div>
                <div className="pf-rows">
                  {form.holidays.map((h, i) => (
                    <div className="pf-row hol" key={i}>
                      <DateField id={`pf-hol-${i}-date`} label={`Holiday ${i + 1}`} value={h.date} onChange={(v) => setRow('holidays', i, { date: v })} error={show(errors.holidays[i]?.date)} />
                      <Field
                        id={`pf-hol-${i}-label`}
                        label="Name"
                        value={h.label}
                        onChange={(e) => setRow('holidays', i, { label: e.target.value })}
                        placeholder="Arafat Day"
                        autoComplete="off"
                        error={show(errors.holidays[i]?.label)}
                      />
                      <button type="button" className="btn" onClick={() => removeRow('holidays', i)} aria-label={`Remove holiday ${i + 1}`}>
                        <i className="ic ic-x" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  ))}
                  <div>
                    <button type="button" id="pf-hol-add" className="btn" onClick={addHoliday} disabled={form.holidays.length >= MAX_HOLIDAYS}>
                      <i className="ic ic-plus" aria-hidden="true" />
                      Add holiday
                    </button>
                    {show(errors.holidaysList) && <p className="msg-err">{errors.holidaysList}</p>}
                  </div>
                </div>
              </div>

              <div className="tf-sec">
                <div>
                  <h2>Daily sessions</h2>
                  <p>
                    The same every exam day, in time order.
                    {secondChanceAllowed
                      ? ' Second-chance sessions hold the midterms of students who missed one, on the same day as that course’s final.'
                      : ' Exams are placed in Exam sessions.'}
                  </p>
                </div>
                <div className="pf-rows">
                  {form.sessions.map((s, i) => {
                    const e = tried ? errors.sessions[i] || {} : {};
                    return (
                      <div className="pf-row ses" key={i}>
                        <Field id={`pf-ses-${i}-start`} label={`Session ${i + 1} starts`} type="time" value={s.startTime} onChange={(ev) => setRow('sessions', i, { startTime: ev.target.value })} error={e.startTime} />
                        <Field id={`pf-ses-${i}-end`} label="Ends" type="time" value={s.endTime} onChange={(ev) => setRow('sessions', i, { endTime: ev.target.value })} error={e.endTime} />
                        <Field id={`pf-ses-${i}-kind`} label="Kind" as="select" value={s.kind} onChange={(ev) => setSessionKind(i, ev.target.value)} error={e.kind}>
                          <option value="Exam">{SESSION_KIND_LABEL.Exam}</option>
                          {(secondChanceAllowed || s.kind === 'SecondChance') && <option value="SecondChance">{SESSION_KIND_LABEL.SecondChance}</option>}
                        </Field>
                        <Field
                          id={`pf-ses-${i}-label`}
                          label="Label (optional)"
                          value={s.label}
                          onChange={(ev) => setRow('sessions', i, { label: ev.target.value })}
                          placeholder={defaultLabel(form.kind, s.kind)}
                          autoComplete="off"
                          error={e.label}
                        />
                        <button type="button" className="btn" onClick={() => removeRow('sessions', i)} aria-label={`Remove session ${i + 1}`}>
                          <i className="ic ic-x" aria-hidden="true" />
                          Remove
                        </button>
                        {e.row && <p className="msg-err pf-row-err">{e.row}</p>}
                      </div>
                    );
                  })}
                  <div className="row wrap" style={{ gap: 10 }}>
                    <button type="button" id="pf-ses-add" className="btn" onClick={addSession} disabled={form.sessions.length >= MAX_SESSIONS}>
                      <i className="ic ic-plus" aria-hidden="true" />
                      Add session
                    </button>
                    <button type="button" className="btn" onClick={() => loadDefaultSessions(form.termId || period?.academicTerm?._id, form.kind)}>
                      <i className="ic ic-clock" aria-hidden="true" />
                      Use the {term?.season} {form.kind} defaults
                    </button>
                  </div>
                  {show(errors.sessionsList) && <p className="msg-err">{errors.sessionsList}</p>}
                </div>
              </div>

              <div className="tf-sec">
                <div>
                  <h2>Limit</h2>
                  <p>The most {form.kind === 'Final' ? 'finals' : 'midterms'} one student may sit in a day. Second-chance sittings do not count towards it.</p>
                </div>
                <div className="g2">
                  <Field
                    id="pf-max"
                    label="Exams per student per day"
                    inputMode="numeric"
                    value={form.maxExamsPerDay}
                    onChange={(e) => set('maxExamsPerDay', e.target.value.replace(/\D/g, '').slice(0, 1))}
                    help={`From 1 to ${MAX_EXAMS_PER_DAY}. The usual rule is 2.`}
                    error={show(errors.maxExamsPerDay)}
                  />
                </div>
              </div>
            </>
          )}
        </form>

        <div className="formbar">
          {isEdit && changeCount > 0 && (
            <span className="dirty">
              <b>{changeCount}</b>
              {changeCount === 1 ? 'change' : 'changes'} not saved
            </span>
          )}
          <span className="sp" />
          <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate(backTo))}>
            Cancel
          </button>
          {reason && (
            <span className="why" id="pf-why">
              <i className="ic ic-warn" aria-hidden="true" />
              {reason}
            </span>
          )}
          <button type="submit" form="pform" className="btn pri" disabled={submitting || !ready} aria-describedby={reason ? 'pf-why' : undefined}>
            <i className="ic ic-check" aria-hidden="true" />
            {submitting ? 'Saving…' : isEdit ? 'Save period' : 'Create period'}
          </button>
        </div>

        {isEdit && (
          <section className="win" aria-labelledby="pf-del-title">
            <div className="win-t wt">
              <span className="t" id="pf-del-title">
                Delete
              </span>
            </div>
            <div className="tf-sec">
              <div>
                <h2>Delete this period</h2>
                <p>Only while it is a Draft: once a timetable is generated, the period stays.</p>
              </div>
              <div className="col" style={{ gap: 10, alignItems: 'flex-start' }}>
                {period.status === 'Draft' ? (
                  <>
                    <span>Deleting removes the period and its {plural(period.examCounts?.total ?? 0, 'exam', 'exams')}. This cannot be undone.</span>
                    <button
                      type="button"
                      className="btn dan"
                      onClick={() => {
                        setDeleteError('');
                        setConfirmDelete(true);
                      }}
                    >
                      <i className="ic ic-x" aria-hidden="true" />
                      Delete period
                    </button>
                  </>
                ) : (
                  <span className="mut">This period is {period.status}, so it cannot be deleted.</span>
                )}
              </div>
            </div>
          </section>
        )}
      </>
    );
  }

  const status = period?.status;
  return (
    <Shell
      onBack={unsaved.guard}
      path={['ADMINISTRATOR', 'EXAMS', 'EXAM_PERIODS', isEdit ? 'EDIT_PERIOD' : 'NEW_PERIOD']}
      backTo={backTo}
      help={
        isEdit
          ? 'Change the dates, holidays, sessions or limit and save. Only what you change is sent.'
          : 'Pick the term and the kind, then the dates. The sessions start from the season’s usual ones.'
      }
    >
      <div className="s3">
        <PageHead
          title={isEdit ? (period ? `${periodName(period)} exams` : 'Edit exam period') : 'New exam period'}
          chip={status ? <span className={`chip ${STATUS_CHIP[status] || ''}`.trim()}>{status}</span> : undefined}
          subtitle={
            isEdit
              ? period
                ? `${plural(period.examCounts?.total ?? 0, 'exam', 'exams')}: ${period.examCounts?.scheduled ?? 0} placed, ${period.examCounts?.unplaced ?? 0} unplaced${
                    period.examCounts?.noExam ? `, ${period.examCounts.noExam} with no exam` : ''
                  }.`
                : 'Change an exam period.'
              : 'Create a term’s Midterm or Final exam period. Its exams are added from the term’s published offerings.'
          }
        />
        {body}
      </div>

      {confirmSave && (
        <Modal title="Save this change?" icon="warn" onClose={() => !submitting && setConfirmSave('')} busy={submitting}>
          <p className="u-m-0">{confirmSave.replace(/ Send confirm: true[^.]*\./, '')}</p>
          <ul style={{ margin: 0, paddingLeft: 22 }}>
            {period?.status === 'Published' && <li>The period goes back to Generated, and needs publishing again before students see the change.</li>}
            <li>If the change removes a day or a session, the exams placed there are taken off the timetable, to place again.</li>
          </ul>
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirmSave('')} disabled={submitting} data-autofocus>
              Keep editing
            </button>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={() => save(true)} disabled={submitting}>
              <i className="ic ic-check" aria-hidden="true" />
              {submitting ? 'Saving…' : 'Save anyway'}
            </button>
          </div>
        </Modal>
      )}

      {confirmDelete && period && (
        <Modal title={`Delete ${periodName(period)}?`} icon="warn" onClose={() => !deleting && setConfirmDelete(false)} busy={deleting}>
          <p className="u-m-0">
            The {period.kind} period of {period.academicTerm?.label} and its {plural(period.examCounts?.total ?? 0, 'exam', 'exams')} are removed. This cannot be undone. You can create it again
            afterwards.
          </p>
          {deleteError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 4 }}>
                <b className="px">Not deleted</b>
                <span>{deleteError}</span>
              </div>
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirmDelete(false)} disabled={deleting} data-autofocus>
              Keep it
            </button>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={deletePeriod} disabled={deleting}>
              <i className="ic ic-x" aria-hidden="true" />
              {deleting ? 'Deleting…' : 'Delete period'}
            </button>
          </div>
        </Modal>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
