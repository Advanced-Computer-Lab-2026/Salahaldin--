import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { DATE_FIELDS, SEASONS, todayInput, toApiDate, validateTerm } from '../../utils/academicTerms.js';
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

// Admin term form. req 16: create an academic term with its registration and advising-season dates.
export default function TermFormPage() {
  const navigate = useNavigate();
  const summaryRef = useRef(null);

  // Existing terms, so a duplicate season + year is caught before saving. The server checks it again (409).
  const [terms, setTerms] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    academicTermsApi
      .list({ signal: controller.signal })
      .then((data) => setTerms(Array.isArray(data) ? data : []))
      .catch(() => setTerms([]));
    return () => controller.abort();
  }, []);

  const context = useMemo(() => ({ terms }), [terms]);

  // After the first submit, errors update as the admin fixes them.
  useEffect(() => {
    if (submitted) setErrors(validateTerm(form, context));
  }, [form, context, submitted]);

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));
  const showSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    const found = validateTerm(form, context);
    setSubmitted(true);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length > 0) {
      showSummary();
      return;
    }

    const body = { year: Number(form.year), season: form.season };
    DATE_FIELDS.forEach(({ key }) => {
      body[key] = toApiDate(form[key]);
    });

    setSubmitting(true);
    try {
      const created = await academicTermsApi.create(body);
      navigate('/admin/terms', {
        replace: true,
        state: { toast: `${form.season} ${form.year} was created.`, termId: created?._id }
      });
    } catch (err) {
      // 409 = this season and year already has a term (added after this page loaded).
      if (err.status === 409) setErrors((prev) => ({ ...prev, 'tf-season': err.message }));
      else setServerError(`The term was not created. ${err.message}`);
      setSubmitting(false);
      showSummary();
    }
  };

  const summaryItems = ERROR_ORDER.filter((id) => errors[id]).map((id) => ({ id, text: errors[id] }));
  const today = todayInput();
  const name = form.season && /^\d{4}$/.test(form.year.trim()) ? `${form.season} ${form.year.trim()}` : 'New term';

  const dateHelp = (key) => {
    const { blocks } = FIELD[key];
    // Prevent a surprise: a deadline already in the past blocks its actions as soon as the term is saved.
    if (blocks && form[key] && form[key] < today) return `${blocks} This date has already passed, so they will be blocked right away.`;
    return blocks;
  };

  return (
    <Shell
      path={['ADMINISTRATOR', 'ACADEMIC_TERMS', 'NEW_TERM']}
      backTo="/admin/terms"
      tip="Pick the season and year, then the six dates. Deadlines must fall inside the term."
      keybar={[
        { label: 'TERM', value: name },
        { label: 'HELP', value: 'Each season and year can only have one term' }
      ]}
    >
      <PageHead title="New term" subtitle="Create an academic term with its registration and advising-season dates." />

      <form className="col tf-form" onSubmit={handleSubmit} noValidate aria-label="New term">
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
          <Link className="btn" to="/admin/terms">
            Cancel
          </Link>
          <span className="sp" />
          <button type="submit" className="btn pri" disabled={submitting}>
            <i className="ic ic-check" aria-hidden="true" />
            {submitting ? 'Creating…' : 'Create term'}
          </button>
        </div>
      </form>
    </Shell>
  );
}
