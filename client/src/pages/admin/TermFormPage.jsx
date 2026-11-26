import { useEffect, useMemo, useState } from 'react';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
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
import './TermFormPage.css';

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

const ERROR_ORDER = ['tf-year', 'tf-season', ...DATE_FIELDS.map((f) => `tf-${f.key}`)];

const FIELD = Object.fromEntries(DATE_FIELDS.map((f) => [f.key, f]));

const GROUPS = [
  { title: 'Teaching', keys: ['teachingStart', 'teachingEnd'] },
  { title: 'Deadlines', keys: ['advisingDeadline', 'normalSwapDeadline'] }
];

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-8">
        <b className="px">{title}</b>
        <span>{message}</span>
        <div>
          <button type="button" className="btn sm" onClick={onRetry}>
            <i className="ic ic-clock" aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TermFormPage() {
  const { termId } = useParams();
  const isEdit = Boolean(termId);
  const navigate = useNavigate();

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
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
    setSubmitted(false);
    setErrors({});
    setServerError('');
    if (!termId) setForm(EMPTY_FORM);
  }, [termId]);

  useEffect(() => {
    if (saved) setForm(termToForm(saved));
  }, [saved]);

  const context = useMemo(() => ({ terms: terms.data, termId }), [terms.data, termId]);

  useEffect(() => {
    if (submitted) setErrors(validateTerm(form, context));
  }, [form, context, submitted]);

  const changes = saved ? changedTermFields(form, saved) : null;
  const unchanged = isEdit && changes && Object.keys(changes).length === 0;

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));
  const showSummary = () => requestAnimationFrame(() => document.querySelector('.tf-win [aria-invalid="true"]')?.focus());

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || unchanged) return;
    const found = validateTerm(form, context);
    setSubmitted(true);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length > 0) {
      showSummary();
      return;
    }

    const name = `${form.season} ${form.year.trim()}`;
    setSubmitting(true);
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
      if (err.status === 409) setErrors((prev) => ({ ...prev, 'tf-season': err.message }));
      else setServerError(`${isEdit ? 'The changes were not saved.' : 'The term was not created.'} ${err.message}`);
      setSubmitting(false);
      showSummary();
    }
  };

  const today = todayInput();
  const name = form.season && /^\d{4}$/.test(form.year.trim()) ? `${form.season} ${form.year.trim()}` : isEdit ? 'Term' : 'New term';

  const dateHelp = (key) => {
    const { blocks } = FIELD[key];
    const notes = [];
    const was = saved && toInputDate(saved[key]);
    if (was && form[key] && form[key] !== was) notes.push(`Was ${formatDate(saved[key])}.`);
    if (blocks) {
      notes.push(blocks);
      if (form[key] && form[key] < today && (!saved || deadlineOpen(saved[key]))) {
        notes.push('This date has already passed, so they will be blocked right away.');
      } else if (saved && form[key] >= today && !deadlineOpen(saved[key])) {
        notes.push('This deadline has passed now; saving this date reopens them.');
      }
    }
    return notes.join(' ') || undefined;
  };

  const dateField = (key) => (
    <Field
      key={key}
      id={`tf-${key}`}
      label={FIELD[key].label}
      type="date"
      value={form[key]}
      onChange={(event) => setField(key, event.target.value)}
      help={dateHelp(key)}
      error={errors[`tf-${key}`]}
    />
  );

  const notFound = isEdit && terms.status === 'ready' && !saved;
  const loading = isEdit && terms.status === 'loading';
  const loadFailed = isEdit && terms.status === 'error';
  const unsaved = useUnsavedChanges(form, 'this term');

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
      <PageHead
        title={isEdit ? (saved ? termName(saved) : 'Edit term') : 'New term'}
        chip={
          isEdit &&
          saved && <span className={`chip ${termStatus(saved).chip}`.trim()}>{termStatus(saved).label === 'Ended' ? 'Past' : termStatus(saved).label}</span>
        }
        subtitle="Changing a deadline changes what students and advisors can still do from now on."
      />

      {terms.status === 'error' && <ErrorAlert title="Could not load the terms" message={terms.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {notFound ? (
        <div className="col u-gap-16">
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col u-gap-8">
              <b className="px">Term not found</b>
              <span>This term does not exist anymore. Go back to the list and pick another one.</span>
            </div>
          </div>
          <div>
            <Link className="btn" to="/admin/terms">
              <i className="ic ic-left" aria-hidden="true" />
              Back to the terms
            </Link>
          </div>
        </div>
      ) : loading ? (
        <p className="px" role="status">
          Loading
          <span className="cur" />
        </p>
      ) : loadFailed ? (
        <div>
          <Link className="btn" to="/admin/terms">
            <i className="ic ic-left" aria-hidden="true" />
            Back to the terms
          </Link>
        </div>
      ) : (
        <form className="win tf-win" onSubmit={handleSubmit} {...unsaved.formProps} noValidate aria-label={isEdit ? 'Edit term' : 'New term'}>
          <div className="tf-sect">
            <div className="tf-blk">
              <div className="shd">
                <h2>Term</h2>
              </div>
              <div className="tf-grid">
                <Field
                  id="tf-year"
                  label="Year"
                  inputMode="numeric"
                  value={form.year}
                  onChange={(event) => setField('year', event.target.value)}
                  placeholder="2027"
                  autoComplete="off"
                  maxLength={4}
                  help="The year the term starts in"
                  error={errors['tf-year']}
                />
                <Field
                  id="tf-season"
                  label="Season"
                  as="select"
                  value={form.season}
                  onChange={(event) => setField('season', event.target.value)}
                  error={errors['tf-season']}
                >
                  <option value="">Choose…</option>
                  {SEASONS.map((season) => (
                    <option key={season} value={season}>
                      {season}
                    </option>
                  ))}
                </Field>
                {['termStart', 'termEnd'].map((key) => dateField(key))}
              </div>
            </div>
            {GROUPS.map((group) => (
              <div key={group.title} className="tf-blk">
                <div className="shd">
                  <h2>{group.title}</h2>
                </div>
                <div className="tf-grid">{group.keys.map((key) => dateField(key))}</div>
              </div>
            ))}
          </div>
          {serverError && (
            <div className="alert tf-err" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{cleanMessage(serverError)}</span>
            </div>
          )}
          <div className="tf-foot">
            {isEdit && !unchanged && changes && (
              <span className="mut">{`${changes ? Object.keys(changes).length : 0} ${(changes ? Object.keys(changes).length : 0) === 1 ? 'change' : 'changes'} not saved`}</span>
            )}
            <span className="sp" />
            <Link className="btn" to="/admin/terms" onClick={unsaved.guardLink(() => navigate('/admin/terms'))}>
              Cancel
            </Link>
            {unchanged && (
              <span className="why">
                <i className="ic ic-warn" aria-hidden="true" />
                No changes to save yet
              </span>
            )}
            <button type="submit" className="btn pri" disabled={submitting || unchanged}>
              {isEdit ? (submitting ? 'Saving…' : 'Save term') : submitting ? 'Creating…' : 'Create term'}
            </button>
          </div>
        </form>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
