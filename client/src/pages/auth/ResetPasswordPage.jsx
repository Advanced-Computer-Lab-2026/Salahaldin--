import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../services/api.js';
import { passwordResetApi } from '../../services/passwordResetApi.js';
import { formatTime } from '../../utils/formatDate.js';
import Floppy from '../../components/ui/Floppy.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import './ResetPasswordPage.css';

// req 2: reset a forgotten password with a one-time code sent to the GUC email. Works for every role.

const GUC_EMAIL = /^[^\s@]+@(student\.)?guc\.edu\.eg$/i;
const CODE_MINUTES = 10; // OtpService: a code expires 10 minutes after it is sent.
const MIN_PASSWORD = 8;

const STEPS = ['GUC email', 'Code and new password', 'Done'];

const TIPS = [
  "Forgot your password? Enter your GUC email and I'll send you a one-time code.",
  'Check your GUC inbox for a 6-digit code, then choose a new password.',
  'All set! Sign in with your new password.'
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
    const error = validateEmail(email);
    setErrors(error ? { 'rp-email': error } : {});
    setFormError('');
    if (error) {
      showSummary();
      return;
    }
    await sendCode();
  };

  const handleResetSubmit = async (event) => {
    event.preventDefault();
    const found = validateReset(form);
    setErrors(found);
    setFormError('');
    setNotice('');
    if (Object.keys(found).length > 0) {
      showSummary();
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
  const summaryItems = order.filter((id) => errors[id]).map((id) => ({ id, text: errors[id] }));

  return (
    <div className="app solo">
      <header className="menubar">
        <div className="logo">
          <span className="lg" />
          CAMPUS/OS
        </div>
        <div className="term">GUC · WINTER 2026</div>
        <div className="ticker" aria-hidden="true">
          <span>» PASSWORD RESET » CODES EXPIRE AFTER {CODE_MINUTES} MINUTES «</span>
        </div>
      </header>

      <main className="main reset-main">
        <div className="col reset-intro">
          <div className="row" style={{ gap: 20, alignItems: 'flex-end' }}>
            <Floppy size={96} />
            <div className="bubble">{TIPS[step]}</div>
          </div>
          <div className="pagehead">
            <h1 className="h1">Reset your password</h1>
          </div>
        </div>

        <section className="win reset-win" aria-labelledby="reset-title">
          <div className="win-t">
            <span className="t">
              <i className="ic ic-lock" aria-hidden="true" />
              Reset.exe
            </span>
            <span className="ctl" aria-hidden="true">
              <i />
              <i />
            </span>
          </div>

          <div className="win-b col reset-body">
            <h2 className="h2" id="reset-title">
              {step === 2 ? 'Password changed' : 'Reset password'}
            </h2>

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

            <ErrorSummary ref={summaryRef} fieldErrors={summaryItems} messages={[formError]} />

            {step === 0 && (
              <form className="col reset-form" onSubmit={handleEmailSubmit} noValidate aria-label="Send a reset code">
                <p className="mut" style={{ margin: 0 }}>
                  We will email a 6-digit code to your GUC email. It works for students and staff.
                </p>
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
                <div className="row" style={{ marginTop: 4 }}>
                  <Link to="/login">Back to sign in</Link>
                  <span className="sp" />
                  <button type="submit" className="btn pri" disabled={busy}>
                    {busy ? 'Sending' : 'Send code'}
                    <i className="ic ic-left reset-next" aria-hidden="true" />
                  </button>
                </div>
              </form>
            )}

            {step === 1 && (
              <form className="col reset-form" onSubmit={handleResetSubmit} noValidate aria-label="Choose a new password">
                <div className="alert info" role="status">
                  <i className="ic ic-inbox lg" aria-hidden="true" />
                  <div>
                    If an active account uses <b>{email.trim()}</b>, a code is on its way.
                    {expiresAt && ` It works until ${formatTime(expiresAt)}.`}
                    {notice && <span className="reset-notice">{notice}</span>}
                  </div>
                </div>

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
                  help={`At least ${MIN_PASSWORD} characters.`}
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

                <div className="row wrap" style={{ marginTop: 4 }}>
                  <button type="button" className="btn sm" onClick={changeEmail} disabled={busy}>
                    <i className="ic ic-left" aria-hidden="true" />
                    Change email
                  </button>
                  <button type="button" className="btn sm" onClick={() => sendCode({ resend: true })} disabled={busy}>
                    <i className="ic ic-clock" aria-hidden="true" />
                    Send a new code
                  </button>
                  <span className="sp" />
                  <button type="submit" className="btn pri" disabled={busy}>
                    <i className="ic ic-check" aria-hidden="true" />
                    {busy ? 'Saving' : 'Reset password'}
                  </button>
                </div>
              </form>
            )}

            {step === 2 && (
              <div className="col reset-done" role="status">
                <span className="stamp green">Password changed</span>
                <p style={{ margin: 0 }}>Your password was changed. The code you used no longer works.</p>
                <div className="row">
                  <span className="sp" />
                  <Link className="btn pri" to="/login" state={{ email: email.trim() }}>
                    Go to sign in
                    <i className="ic ic-left reset-next" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="keybar">
        <span>
          <b>STEP</b>
          {step + 1} of {STEPS.length}
        </span>
        <span>
          <b>CODE</b>Expires after {CODE_MINUTES} minutes
        </span>
        <span>
          <b>HELP</b>No email? Ask the university administrator.
        </span>
      </footer>
    </div>
  );
}
