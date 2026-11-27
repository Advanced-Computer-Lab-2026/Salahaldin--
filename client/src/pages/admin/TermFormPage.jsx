import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import DateField from '../../components/s3/DateField.jsx';
import Stepper from '../../components/s3/Stepper.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { formatDate } from '../../utils/formatDate.js';
import {
  DATE_FIELDS,
  SEASONS,
  changedTermFields,
  deadlineOpen,
  termName,
  termStatus,
  termToForm,
  todayInput,
  toApiDate,
  toInputDate,
  validateTerm
} from '../../utils/academicTerms.js';

const EMPTY_FORM = {
  year: '',
  season: '',
  termStart: '',
  termEnd: '',
  teachingStart: '',
  teachingEnd: '',
  advisingDeadline: '',
  normalSwapDeadline: ''
};

const LABEL = {
  year: 'Year',
  season: 'Season',
  termStart: 'Term starts',
  termEnd: 'Term ends',
  teachingStart: 'Teaching starts',
  teachingEnd: 'Teaching ends',
  advisingDeadline: 'Advising deadline',
  normalSwapDeadline: 'Swap deadline'
};

const HELP = {
  year: 'The year the term starts in, e.g. Winter 2026 starts in September 2026.',
  advisingDeadline: 'After this date, advising students can no longer change drafts, preferences or advising requests.',
  normalSwapDeadline: 'After this date, normal students can no longer swap their whole schedule.'
};

const SECTIONS = [
  { title: 'Term', help: 'Which term this is.', wizardHelp: 'Which term is this? Pick the year it starts in and its season.', keys: ['year', 'season'] },
  { title: 'Term dates', help: 'The whole term, from registration to the last exam.', keys: ['termStart', 'termEnd'] },
  {
    title: 'Teaching',
    help: 'Must fall inside the term dates.',
    wizardHelp: 'When lectures, tutorials and labs run. Must fall inside the term dates.',
    keys: ['teachingStart', 'teachingEnd']
  },
  {
    title: 'Deadlines',
    help: 'Each deadline must fall inside the term dates.',
    wizardHelp: 'When students and advisors must finish their changes. Each deadline must fall inside the term dates.',
    keys: ['advisingDeadline', 'normalSwapDeadline']
  }
];

const ORDER = SECTIONS.flatMap((s) => s.keys);
const errKey = (k) => `tf-${k}`;
const shortDate = (v) => formatDate(toApiDate(v)).split(' ').slice(0, 2).join(' ');
const dayMs = (v) => new Date(`${v}T00:00:00Z`).getTime();

/* How the dates line up: the term as a track, teaching as a bar, deadlines and today as pins. */
function Timeline({ form }) {
  const { termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, normalSwapDeadline } = form;
  if (!(termStart && termEnd && termEnd > termStart)) {
    return <p className="tln-empty">Fill in the term dates to see how the dates line up.</p>;
  }
  const a = dayMs(termStart);
  const span = dayMs(termEnd) - a;
  const pct = (v) => Math.max(0, Math.min(100, ((dayMs(v) - a) / span) * 100));
  const today = todayInput();
  const same = advisingDeadline && advisingDeadline === normalSwapDeadline;
  return (
    <>
      <div className="tln-track">
        {teachingStart && teachingEnd && teachingEnd > teachingStart && (
          <span className="tln-teach" style={{ left: `${pct(teachingStart)}%`, width: `${pct(teachingEnd) - pct(teachingStart)}%` }} />
        )}
        {advisingDeadline && (
          <span className="tln-pin" style={{ left: `${pct(advisingDeadline)}%` }}>
            {same ? 'Advising + swap ' : 'Advising '}
            {shortDate(advisingDeadline)}
          </span>
        )}
        {normalSwapDeadline && !same && (
          <span className="tln-pin lo" style={{ left: `${pct(normalSwapDeadline)}%` }}>
            Swap {shortDate(normalSwapDeadline)}
          </span>
        )}
        {today >= termStart && today <= termEnd && (
          <span className="tln-pin lo today" style={{ left: `${pct(today)}%` }}>
            Today
          </span>
        )}
      </div>
      <div className="tln-ends">
        <span>Starts {formatDate(toApiDate(termStart))}</span>
        <span>Ends {formatDate(toApiDate(termEnd))}</span>
      </div>
      <div className="tln-key">
        <span>
          <i style={{ background: 'var(--paper-3)' }} />
          Term
        </span>
        <span>
          <i style={{ background: 'var(--lec)' }} />
          Teaching
        </span>
      </div>
    </>
  );
}

function reasonFor(keys) {
  if (!keys.length) return '';
  return keys.length === 1 ? `Fix the ${LABEL[keys[0]].toLowerCase()} first.` : `Fix the ${keys.length} problems first.`;
}

function focusField(key) {
  setTimeout(() => document.getElementById(errKey(key))?.focus(), 0);
}

export default function TermFormPage() {
  const { termId } = useParams();
  const isEdit = Boolean(termId);
  const navigate = useNavigate();
  const summaryRef = useRef(null);

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [tried, setTried] = useState(false);
  const [step, setStep] = useState(0);
  const [triedStep, setTriedStep] = useState({});
  const [conflict, setConflict] = useState('');
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setTerms((prev) => ({ ...prev, status: 'loading', error: '' }));
    academicTermsApi
      .list({ signal: controller.signal })
      .then((data) => setTerms({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTerms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const saved = isEdit ? terms.data.find((t) => t._id === termId) : null;

  useEffect(() => {
    setTried(false);
    setStep(0);
    setTriedStep({});
    setServerError('');
    setConflict('');
    if (!termId) setForm(EMPTY_FORM);
  }, [termId]);

  useEffect(() => {
    if (saved) setForm(termToForm(saved));
  }, [saved]);

  const context = useMemo(() => ({ terms: terms.data, termId }), [terms.data, termId]);
  const rawErrors = useMemo(() => validateTerm(form, context), [form, context]);
  const errors = useMemo(() => {
    const out = {};
    ORDER.forEach((k) => {
      if (rawErrors[errKey(k)]) out[k] = rawErrors[errKey(k)];
    });
    if (conflict && !out.season) out.season = conflict;
    return out;
  }, [rawErrors, conflict]);

  const changes = saved ? changedTermFields(form, saved) : null;
  const changeCount = changes ? Object.keys(changes).length : 0;
  const unsaved = useUnsavedChanges(form, 'this term');

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === 'season' || name === 'year') setConflict('');
  };

  const save = async () => {
    const name = `${form.season} ${String(form.year).trim()}`;
    setSubmitting(true);
    setServerError('');
    try {
      if (isEdit) {
        await academicTermsApi.update(termId, changes);
        navigate('/admin/terms', { replace: true, state: { toast: `${name} was updated.`, termId } });
      } else {
        const body = { year: Number(form.year), season: form.season };
        DATE_FIELDS.forEach(({ key }) => {
          body[key] = toApiDate(form[key]);
        });
        const created = await academicTermsApi.create(body);
        navigate('/admin/terms', { replace: true, state: { toast: `${name} was created.`, termId: created?._id } });
      }
    } catch (err) {
      setSubmitting(false);
      if (err.status === 409) {
        setConflict(err.message);
        if (!isEdit) setStep(0);
        focusField('season');
      } else {
        setServerError(`${isEdit ? 'The changes were not saved.' : 'The term was not created.'} ${err.message}`);
        setTimeout(() => summaryRef.current?.focus(), 0);
      }
    }
  };

  /* ----- edit: one form ----- */
  const handleEditSubmit = (event) => {
    event.preventDefault();
    if (submitting) return;
    setTried(true);
    if (changeCount === 0) return;
    const bad = ORDER.filter((k) => errors[k]);
    if (bad.length) {
      focusField(bad[0]);
      return;
    }
    save();
  };

  /* ----- new: four steps ----- */
  const handleStepSubmit = (event) => {
    event.preventDefault();
    if (submitting) return;
    setTriedStep((prev) => ({ ...prev, [step]: true }));
    const bad = SECTIONS[step].keys.filter((k) => errors[k]);
    if (bad.length) {
      focusField(bad[0]);
      return;
    }
    if (step < SECTIONS.length - 1) {
      setStep(step + 1);
      focusField(SECTIONS[step + 1].keys[0]);
      return;
    }
    const firstBad = SECTIONS.findIndex((s) => s.keys.some((k) => errors[k]));
    if (firstBad >= 0) {
      setStep(firstBad);
      setTriedStep((prev) => ({ ...prev, [firstBad]: true }));
      focusField(SECTIONS[firstBad].keys.find((k) => errors[k]));
      return;
    }
    save();
  };

  const today = todayInput();
  const dateHelp = (key) => {
    const notes = [];
    const was = saved && toInputDate(saved[key]);
    if (was && form[key] && form[key] !== was) notes.push(`Was ${formatDate(saved[key])}.`);
    if (HELP[key]) {
      notes.push(HELP[key]);
      if (form[key] && form[key] < today && (!saved || deadlineOpen(saved[key]))) {
        notes.push('This date has already passed, so they will be blocked right away.');
      } else if (saved && form[key] >= today && !deadlineOpen(saved[key])) {
        notes.push('This deadline has passed now; saving this date reopens them.');
      }
    }
    return notes.join(' ') || undefined;
  };

  const renderField = (key, showErr) => {
    const error = showErr ? errors[key] : undefined;
    if (key === 'year') {
      return (
        <Field
          key={key}
          id="tf-year"
          label="Year"
          inputMode="numeric"
          value={form.year}
          onChange={(e) => setField('year', e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="2027"
          autoComplete="off"
          maxLength={4}
          help={HELP.year}
          error={error}
        />
      );
    }
    if (key === 'season') {
      return (
        <Field key={key} id="tf-season" label="Season" as="select" value={form.season} onChange={(e) => setField('season', e.target.value)} error={error}>
          <option value="">Choose a season</option>
          {SEASONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Field>
      );
    }
    return <DateField key={key} id={errKey(key)} label={LABEL[key]} value={form[key]} onChange={(v) => setField(key, v)} help={dateHelp(key)} error={error} />;
  };

  const notFound = isEdit && terms.status === 'ready' && !saved;
  const loading = isEdit && terms.status === 'loading';
  const loadFailed = isEdit && terms.status === 'error';
  const status = saved ? termStatus(saved) : null;

  let body;
  if (loadFailed) {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        }
      >
        The term could not load. {terms.error}
      </S3State>
    );
  } else if (notFound) {
    body = (
      <S3State
        mood="asleep"
        action={
          <button type="button" className="btn" onClick={() => navigate('/admin/terms')}>
            Back to terms
          </button>
        }
      >
        This term does not exist anymore. Go back to the list and pick another one.
      </S3State>
    );
  } else if (loading) {
    body = (
      <p className="px" role="status">
        Loading…
      </p>
    );
  } else if (isEdit) {
    const visibleBad = tried ? ORDER.filter((k) => errors[k]) : [];
    const reason = !tried ? '' : changeCount === 0 ? 'No changes to save yet.' : reasonFor(visibleBad);
    body = (
      <>
        {status.label !== 'Ended' && (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            Changing a deadline changes what students and advisors can still do from now on.
          </div>
        )}
        <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[serverError]} />
        <form className="win" id="tform" onSubmit={handleEditSubmit} {...unsaved.formProps} noValidate aria-label={`Edit ${termName(saved)}`}>
          <div className="win-t wt">
            <span className="t">Term details</span>
          </div>
          <div className="tln">
            <h2>How the dates line up</h2>
            <div>
              <Timeline form={form} />
            </div>
          </div>
          {SECTIONS.map((s) => (
            <div className="tf-sec" key={s.title}>
              <div>
                <h2>{s.title}</h2>
                <p>{s.help}</p>
              </div>
              <div className="g2">{s.keys.map((k) => renderField(k, tried))}</div>
            </div>
          ))}
        </form>
        <div className="formbar">
          {changeCount > 0 && (
            <span className="dirty">
              <b>{changeCount}</b>
              {changeCount === 1 ? 'change' : 'changes'} not saved
            </span>
          )}
          <span className="sp" />
          <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate('/admin/terms'))}>
            Cancel
          </button>
          {reason && (
            <span className="why" id="tf-why">
              <i className="ic ic-warn" aria-hidden="true" />
              {reason}
            </span>
          )}
          <button type="submit" form="tform" className="btn pri" aria-describedby={reason ? 'tf-why' : undefined}>
            <i className="ic ic-check" aria-hidden="true" />
            {submitting ? 'Saving…' : 'Save term'}
          </button>
        </div>
      </>
    );
  } else {
    const sec = SECTIONS[step];
    const last = step === SECTIONS.length - 1;
    const shown = Boolean(triedStep[step]);
    const missing = sec.keys.filter((k) => !form[k]);
    const bad = sec.keys.filter((k) => errors[k]);
    let reason = '';
    if (shown && missing.length) reason = `Fill in ${missing.map((k) => LABEL[k].toLowerCase()).join(' and ')} first.`;
    else if (shown) reason = reasonFor(bad);
    body = (
      <>
        <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[serverError]} />
        <div className="win wz">
          <div className="win-t wt">
            <span className="t">
              Step {step + 1} · {sec.title}
            </span>
          </div>
          <Stepper steps={SECTIONS.map((s) => s.title)} current={step} onJump={(n) => setStep(n)} />
          <form id="tform" onSubmit={handleStepSubmit} {...unsaved.formProps} noValidate aria-label="New term">
            <div className="wz-body">
              <div className="tf-sec">
                <div>
                  <span className="wz-n">
                    Step {step + 1} of {SECTIONS.length}
                  </span>
                  <h2>{sec.title}</h2>
                  <p>{sec.wizardHelp || sec.help}</p>
                </div>
                <div className="g2">{sec.keys.map((k) => renderField(k, shown))}</div>
              </div>
            </div>
          </form>
          {step > 0 && (
            <div className="tln">
              <h2>How the dates line up</h2>
              <div>
                <Timeline form={form} />
              </div>
            </div>
          )}
        </div>
        <div className="formbar">
          {step === 0 ? (
            <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate('/admin/terms'))}>
              <i className="ic ic-left" aria-hidden="true" />
              Back to terms
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => setStep(step - 1)}>
              <i className="ic ic-left" aria-hidden="true" />
              Back
            </button>
          )}
          <span className="sp" />
          {reason && (
            <span className="why" id="tf-why">
              <i className="ic ic-warn" aria-hidden="true" />
              {reason}
            </span>
          )}
          <button type="submit" form="tform" className="btn pri" aria-describedby={reason ? 'tf-why' : undefined}>
            {last ? (
              <>
                <i className="ic ic-check" aria-hidden="true" />
                {submitting ? 'Creating…' : 'Create term'}
              </>
            ) : (
              <>
                Next
                <i className="ic ic-fwd" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </>
    );
  }

  return (
    <Shell
      onBack={unsaved.guard}
      path={['ADMINISTRATOR', 'ACADEMIC_TERMS', isEdit ? 'EDIT_TERM' : 'NEW_TERM']}
      backTo="/admin/terms"
      help={
        isEdit
          ? 'Change the dates you need and save. Only the fields you change are sent.'
          : 'Pick the season and year, then the six dates. Deadlines must fall inside the term.'
      }
    >
      <div className="s3">
        <PageHead
          title={isEdit ? (saved ? termName(saved) : 'Edit term') : 'New term'}
          chip={status ? <span className={`chip ${status.chip}`.trim()}>{status.label}</span> : undefined}
          subtitle={isEdit ? "Edit the term's dates and deadlines." : 'Create a term before adding its course offerings. Four short steps.'}
        />
        {body}
      </div>
      {unsaved.dialog}
    </Shell>
  );
}
