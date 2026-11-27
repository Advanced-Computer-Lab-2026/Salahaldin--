import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../services/api.js';
import { passwordResetApi } from '../../services/passwordResetApi.js';
import { formatTime } from '../../utils/formatDate.js';
import AuthFrame from '../../components/s3/AuthFrame.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';

const GUC_EMAIL = /^[^\s@]+@(student\.)?guc\.edu\.eg$/i;
const CODE_MINUTES = 10;
const MIN_PASSWORD = 8;

const STEPS = ['GUC email', 'Code and new password', 'Done'];

const TIPS = [
  "Forgot your password? Enter your GUC email and I'll send you a one-time code.",
  'Check your GUC inbox for a 6-digit code, then choose a new password.',
  'All set! Sign in with your new password.'
];

const LOGS = [
  ['> Password reset opened', '> Waiting for your GUC email...'],
  ['> Password reset opened', '> Code sent to your GUC email', '> Waiting for the code...'],
  ['> Password reset opened', '> Code sent to your GUC email', '> Password changed. Old codes no longer work.']
];

function validateEmail(email) {
  if (!email.trim()) return 'Enter your GUC email.';
  if (!GUC_EMAIL.test(email.trim())) return 'Use your GUC email ending in @student.guc.edu.eg or @guc.edu.eg.';
  return '';
}

function validateReset({ code, password, confirm }) {
  const errors = {};
  if (!code.trim()) errors['rp-code'] = 'Enter the 6-digit code from the email.';
  else if (!/^\d{6}$/.test(code.trim())) errors['rp-code'] = 'The code is 6 digits, for example 482913.';
  if (!password) errors['rp-password'] = 'Enter a new password.';
  else if (password.length < MIN_PASSWORD) errors['rp-password'] = `Use at least ${MIN_PASSWORD} characters for your new password.`;
  if (!confirm) errors['rp-confirm'] = 'Type the new password again.';
  else if (password && confirm !== password) errors['rp-confirm'] = 'The two passwords do not match. Type the same password twice.';
  return errors;
}

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const summaryRef = useRef(null);

  const [step, setStep] = useState(0);
  const [email, setEmail] = useState('');
  const [form, setForm] = useState({ code: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [expiresAt, setExpiresAt] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const showSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());
  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const sendCode = async ({ resend = false } = {}) => {
    setBusy(true);
    setFormError('');
    try {
      await passwordResetApi.request(email.trim());
      setExpiresAt(new Date(Date.now() + CODE_MINUTES * 60 * 1000));
      setErrors({});
      setNotice(resend ? 'A new code is on its way. Only the newest code works.' : '');
      setStep(1);
      return true;
    } catch (err) {
      setFormError(`The code was not sent. ${err.message}`);
      showSummary();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const error = validateEmail(email);
    setErrors(error ? { 'rp-email': error } : {});
    setFormError('');
    if (error) {
      focusFirst({ 'rp-email': error });
      return;
    }
    await sendCode();
  };

  const handleResetSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const found = validateReset(form);
    setErrors(found);
    setFormError('');
    setNotice('');
    if (Object.keys(found).length > 0) {
      focusFirst(found);
      return;
    }

    setBusy(true);
    try {
      await passwordResetApi.verify({ email: email.trim(), code: form.code.trim(), newPassword: form.password });
      setForm({ code: '', password: '', confirm: '' });
      setStep(2);
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        setErrors({ 'rp-code': 'That code is wrong or has expired. Check the newest email, or send a new code.' });
        focusFirst({ 'rp-code': true });
        return;
      } else {
        setFormError(`Your password was not changed. ${err.message}`);
      }
      showSummary();
    } finally {
      setBusy(false);
    }
  };

  const changeEmail = () => {
    setStep(0);
    setErrors({});
    setFormError('');
    setNotice('');
    setForm({ code: '', password: '', confirm: '' });
  };

  const order = step === 0 ? ['rp-email'] : ['rp-code', 'rp-password', 'rp-confirm'];

  const stepper = (
    <div className="steps" role="list" aria-label="Reset steps">
      {STEPS.map((label, i) => (
        <div
          key={label}
          className={`st ${i < step || step === 2 ? 'done' : i === step ? 'cur' : ''}`.trim()}
          role="listitem"
          aria-current={i === step ? 'step' : undefined}
        >
          <span className="dot">{i < step || step === 2 ? <i className="ic ic-check" aria-hidden="true" /> : i + 1}</span>
          {label}
        </div>
      ))}
    </div>
  );

  return (
    <AuthFrame phrases={[TIPS[step]]} log={LOGS[step]} mood={formError ? 'worried' : 'happy'}>
      {step === 0 && (
        <form className="auth-form" onSubmit={handleEmailSubmit} noValidate aria-label="Send a reset code">
          <h2 className="h1">Reset password</h2>
          {stepper}
          <p className="lead">We will email a 6-digit code to your GUC email. It works for students and staff.</p>
          <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[formError]} />
          <Field
            id="rp-email"
            label="GUC email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            help="Students: @student.guc.edu.eg · Staff: @guc.edu.eg"
            error={errors['rp-email']}
          />
          <div className="auth-actions">
            <button type="button" className="btn" onClick={() => navigate('/login')}>
              <i className="ic ic-left" aria-hidden="true" />
              Back to sign in
            </button>
            <span className="sp" />
            <button type="submit" className="btn pri">
              {busy ? 'Sending' : 'Send code'}
            </button>
          </div>
        </form>
      )}

      {step === 1 && (
        <form className="auth-form" onSubmit={handleResetSubmit} noValidate aria-label="Choose a new password">
          <h2 className="h1">Reset password</h2>
          {stepper}
          <p className="lead" role="status">
            If an active account uses <b>{email.trim()}</b>, a code is on its way.
            {expiresAt ? ` It works until ${formatTime(expiresAt)}.` : ` It expires after ${CODE_MINUTES} minutes.`}
            {notice && <span className="reset-notice"> {notice}</span>}
          </p>
          <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[formError]} />

          <Field
            id="rp-code"
            label="6-digit code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={form.code}
            onChange={update('code')}
            help="Not in your inbox? Check the spam folder, or send a new code."
            error={errors['rp-code']}
          />

          <Field
            id="rp-password"
            label="New password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={form.password}
            onChange={update('password')}
            help={`At least ${MIN_PASSWORD} characters`}
            error={errors['rp-password']}
            addon={
              <button
                type="button"
                className="btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-controls="rp-password rp-confirm"
                aria-pressed={showPassword}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            }
          />

          <Field
            id="rp-confirm"
            label="Confirm new password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={form.confirm}
            onChange={update('confirm')}
            error={errors['rp-confirm']}
          />

          <div className="auth-actions">
            <button type="button" className="btn sm" onClick={changeEmail} disabled={busy}>
              Change email
            </button>
            <button type="button" className="btn sm" onClick={() => sendCode({ resend: true })} disabled={busy}>
              Send a new code
            </button>
            <span className="sp" />
            <button type="submit" className="btn pri">
              {busy ? 'Saving' : 'Change password'}
            </button>
          </div>
        </form>
      )}

      {step === 2 && (
        <div className="auth-form done" role="status">
          <h2 className="h1">Password changed</h2>
          {stepper}
          <div className="auth-done">
            <span className="ok-badge">
              <i className="ic ic-check" aria-hidden="true" />
              Done
            </span>
            <p className="lead">Your password was changed. The code you used no longer works.</p>
            <button type="button" className="btn pri" onClick={() => navigate('/login', { state: { email: email.trim() } })}>
              Go to sign in
            </button>
          </div>
        </div>
      )}
    </AuthFrame>
  );

  function focusFirst(found) {
    const first = order.find((id) => found[id]);
    if (first) setTimeout(() => document.getElementById(first)?.focus(), 0);
  }
}
