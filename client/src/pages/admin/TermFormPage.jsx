import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { formatDate } from '../../utils/formatDate.js';
import {
  DATE_FIELDS,
  SEASONS,
  changedTermFields,
  deadlineOpen,
  termName,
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

// Summary links follow the page order.
const ERROR_ORDER = ['tf-year', 'tf-season', ...DATE_FIELDS.map((f) => `tf-${f.key}`)];

const FIELD = Object.fromEntries(DATE_FIELDS.map((f) => [f.key, f]));

const GROUPS = [
  { title: 'Term dates', icon: 'cal', keys: ['termStart', 'termEnd'], help: 'The whole term, from registration to the last exam.' },
  { title: 'Teaching', icon: 'book', keys: ['teachingStart', 'teachingEnd'], help: 'Must fall inside the term dates.' },
  { title: 'Deadlines', icon: 'clock', keys: ['advisingDeadline', 'normalSwapDeadline'], help: 'Each deadline must fall inside the term dates.' }
];

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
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

// Admin term form. req 16: create an academic term with its registration and advising-season dates
// (/admin/terms/new). req 17: update one (/admin/terms/:termId/edit), sending only the fields that changed.
export default function TermFormPage() {
  const { termId } = useParams();
  const isEdit = Boolean(termId);
  const navigate = useNavigate();
  const summaryRef = useRef(null);

  // All terms: the duplicate season + year check needs them, and edit mode finds its term here
  // (there is no GET /academicTerms/:id). The server checks duplicates again (409).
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

  // The same page serves New and Edit, so start clean when the route switches between them.
  useEffect(() => {
    setSubmitted(false);
    setErrors({});
    setServerError('');
    if (!termId) setForm(EMPTY_FORM);
  }, [termId]);

  // Edit mode: fill the form once the term is loaded.
  useEffect(() => {
    if (saved) setForm(termToForm(saved));
  }, [saved]);

  const context = useMemo(() => ({ terms: terms.data, termId }), [terms.data, termId]);

  // After the first submit, errors update as the admin fixes them.
  useEffect(() => {
    if (submitted) setErrors(validateTerm(form, context));
  }, [form, context, submitted]);

  const changes = saved ? changedTermFields(form, saved) : null;
  const unchanged = isEdit && changes && Object.keys(changes).length === 0;

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));
  const showSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());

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
      // 409 = this season and year already has a term (added after this page loaded).
      if (err.status === 409) setErrors((prev) => ({ ...prev, 'tf-season': err.message }));
      else setServerError(`${isEdit ? 'The changes were not saved.' : 'The term was not created.'} ${err.message}`);
      setSubmitting(false);
      showSummary();
    }
  };

  const summaryItems = ERROR_ORDER.filter((id) => errors[id]).map((id) => ({ id, text: errors[id] }));
  const today = todayInput();
  const name = form.season && /^\d{4}$/.test(form.year.trim()) ? `${form.season} ${form.year.trim()}` : isEdit ? 'Term' : 'New term';

  const dateHelp = (key) => {
    const { blocks } = FIELD[key];
    const notes = [];
    const was = saved && toInputDate(saved[key]);
    if (was && form[key] && form[key] !== was) notes.push(`Was ${formatDate(saved[key])}.`);
    if (blocks) {
      notes.push(blocks);
      // Prevent surprises: say when this save closes or reopens the actions behind a deadline.
      if (form[key] && form[key] < today && (!saved || deadlineOpen(saved[key]))) {
        notes.push('This date has already passed, so they will be blocked right away.');
      } else if (saved && form[key] >= today && !deadlineOpen(saved[key])) {
        notes.push('This deadline has passed now; saving this date reopens them.');
      }
    }
    return notes.join(' ') || undefined;
  };

  const notFound = isEdit && terms.status === 'ready' && !saved;
  const loading = isEdit && terms.status === 'loading';
  const loadFailed = isEdit && terms.status === 'error';
  const unsaved = useUnsavedChanges(form, 'this term');

  return (
    <Shell
      onBack={unsaved.guard}
      path={['ADMINISTRATOR', 'ACADEMIC_TERMS', isEdit ? 'EDIT_TERM' : 'NEW_TERM']}
      backTo="/admin/terms"
      tip={
        isEdit
          ? 'Change the dates you need and save. Only the fields you change are sent.'
          : 'Pick the season and year, then the six dates. Deadlines must fall inside the term.'
      }
      keybar={[
        { label: 'TERM', value: name },
        isEdit
          ? { label: 'CHANGES', value: changes ? `${Object.keys(changes).length}` : '–' }
          : { label: 'HELP', value: 'Each season and year can only have one term' }
      ]}
    >
      <PageHead
        title={isEdit ? 'Edit term' : 'New term'}
        subtitle={
          isEdit
            ? `Update ${saved ? termName(saved) : 'this term'} and its registration and advising-season dates.`
            : 'Create an academic term with its registration and advising-season dates.'
        }
      />

      {terms.status === 'error' && <ErrorAlert title="Could not load the terms" message={terms.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {notFound ? (
        <div className="col" style={{ gap: 16 }}>
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 8 }}>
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
        <Window title="Term" icon="clock">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      ) : loadFailed ? (
        <div>
          <Link className="btn" to="/admin/terms">
            <i className="ic ic-left" aria-hidden="true" />
            Back to the terms
          </Link>
        </div>
      ) : (
        <form className="col tf-form" onSubmit={handleSubmit} {...unsaved.formProps} noValidate aria-label={isEdit ? 'Edit term' : 'New term'}>
          <ErrorSummary ref={summaryRef} fieldErrors={summaryItems} messages={[serverError]} />

          <Window title="Term" icon="clock">
            <div className="g2 tf-grid">
              <Field
                id="tf-year"
                label="Year"
                inputMode="numeric"
                value={form.year}
                onChange={(event) => setField('year', event.target.value)}
                placeholder="2027"
                autoComplete="off"
                maxLength={4}
                help="The year the term starts in, e.g. Winter 2026 starts in September 2026."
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
                <option value="">Choose a season</option>
                {SEASONS.map((season) => (
                  <option key={season} value={season}>
                    {season}
                  </option>
                ))}
              </Field>
            </div>
          </Window>

          {GROUPS.map((group) => (
            <Window key={group.title} title={group.title} icon={group.icon}>
              <div className="col" style={{ gap: 12 }}>
                <span className="help">{group.help}</span>
                <div className="g2 tf-grid">
                  {group.keys.map((key) => (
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
                  ))}
                </div>
              </div>
            </Window>
          ))}

          <div className="row wrap tf-actions">
            <Link className="btn" to="/admin/terms" onClick={unsaved.guardLink(() => navigate('/admin/terms'))}>
              Cancel
            </Link>
            <span className="sp" />
            {unchanged && <span className="help">No changes to save yet.</span>}
            <button type="submit" className="btn pri" disabled={submitting || unchanged}>
              <i className="ic ic-check" aria-hidden="true" />
              {isEdit ? (submitting ? 'Saving…' : 'Save changes') : submitting ? 'Creating…' : 'Create term'}
            </button>
          </div>
        </form>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
