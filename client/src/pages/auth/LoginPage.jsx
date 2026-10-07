import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext.jsx';
import { api, ApiError } from '../../services/api.js';
import { getHomePath, getRoleKey } from '../../config/navigation.js';
import Floppy from '../../components/ui/Floppy.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import './LoginPage.css';

const GUC_EMAIL = /^[^\s@]+@(student\.)?guc\.edu\.eg$/i;

const BOOT_LINES = [
  '> CAMPUS/OS v1.0 starting...',
  '> Loading term WINTER 2026 ... OK',
  '> Connecting to schedule server ... OK',
  '> Ready. Please sign in.'
];

function validate({ email, password }) {
  const errors = {};
  if (!email.trim()) {
    errors.email = 'Enter your GUC email.';
  } else if (!GUC_EMAIL.test(email.trim())) {
    errors.email = 'Use your GUC email ending in @student.guc.edu.eg or @guc.edu.eg.';
  }
  if (!password) {
    errors.password = 'Enter your password.';
  }
  return errors;
}

function messageFor(err) {
  if (err instanceof ApiError && err.status === 401) {
    return 'The email or password is wrong. Check both and try again.';
  }
  // An advisor removed from the advising system (req 12) is refused too; the server says so in its message.
  if (err instanceof ApiError && err.status === 403 && /advising system/i.test(err.message)) {
    return "This advisor account is no longer in the advising system, so it can't sign in. Ask the Coordinator to add it back.";
  }
  if (err instanceof ApiError && err.status === 403) {
    return 'This account is deactivated. Ask the university administrator to reactivate it.';
  }
  return err.message;
}

export default function LoginPage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const summaryRef = useRef(null);

  // After a password reset (req 2) the reset page passes the email along, so only the new password is left to type.
  const [form, setForm] = useState({ email: location.state?.email || '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const from = location.state?.from?.pathname;

  if (user && !submitting) {
    return <Navigate to={from || getHomePath(getRoleKey(user))} replace />;
  }

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const showSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) {
      showSummary();
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/auth/login', { email: form.email.trim(), password: form.password });
      const me = await refresh();
      if (!me) {
        setFormError('You signed in, but your account could not be loaded. Try again in a moment.');
        showSummary();
        return;
      }
      navigate(from || getHomePath(getRoleKey(me)), { replace: true });
    } catch (err) {
      setFormError(messageFor(err));
      showSummary();
    } finally {
      setSubmitting(false);
    }
  };

  const summaryItems = [
    errors.email && { id: 'email', text: errors.email },
    errors.password && { id: 'password', text: errors.password }
  ].filter(Boolean);

  return (
    <div className="app solo">
      <header className="menubar">
        <div className="logo">
          <span className="lg" />
          CAMPUS/OS
        </div>
        <div className="term">GUC · WINTER 2026</div>
        <div className="ticker" aria-hidden="true">
          <span>» WELCOME TO CAMPUS/OS » SIGN IN WITH YOUR GUC EMAIL «</span>
        </div>
      </header>

      <main className="main login-main">
        <div className="col login-intro">
          <div className="row" style={{ gap: 20, alignItems: 'flex-end' }}>
            <Floppy size={96} />
            <div className="bubble">Hi, I&apos;m Floppy! Sign in with your GUC email to see your schedule.</div>
          </div>
          <div className="pagehead">
            <h1 className="h1">Plan your term. Swap smart. Graduate on time.</h1>
          </div>
          <section className="win" aria-labelledby="boot-title">
            <div className="win-t">
              <span className="t" id="boot-title">
                <i className="ic ic-disk" aria-hidden="true" />
                Boot.log
              </span>
            </div>
            <div className="bootlog" aria-hidden="true">
              {BOOT_LINES.map((line, i) => (
                <p key={line} style={{ animationDelay: `${i * 0.7}s` }}>
                  {line}
                </p>
              ))}
            </div>
          </section>
        </div>

        <section className="win login-win" aria-labelledby="login-title">
          <div className="win-t">
            <span className="t">
              <i className="ic ic-lock" aria-hidden="true" />
              Login.exe
            </span>
            <span className="ctl" aria-hidden="true">
              <i />
              <i />
            </span>
          </div>
          <form className="win-b col login-form" onSubmit={handleSubmit} noValidate>
            <h2 className="h2" id="login-title">Sign in</h2>
            <p className="mut" style={{ margin: 0 }}>
              Use the GUC email and password the university gave you.
            </p>

            <ErrorSummary ref={summaryRef} fieldErrors={summaryItems} messages={[formError]} />

            <Field
              id="email"
              label="GUC email"
              type="email"
              autoComplete="username"
              value={form.email}
              onChange={update('email')}
              help="Students: @student.guc.edu.eg · Staff: @guc.edu.eg"
              error={errors.email}
            />

            <Field
              id="password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={form.password}
              onChange={update('password')}
              error={errors.password}
              addon={
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-controls="password"
                  aria-pressed={showPassword}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              }
            />

            <div className="row" style={{ marginTop: 4 }}>
              <Link to="/reset-password">Forgot password?</Link>
              <span className="sp" />
              <button type="submit" className="btn pri" disabled={submitting}>
                {submitting ? 'Signing in' : 'Sign in'}
                <i className="ic ic-left login-next" aria-hidden="true" />
              </button>
            </div>
            <p className="help" style={{ margin: 0 }}>
              Only active accounts can sign in.
            </p>
          </form>
        </section>
      </main>

      <footer className="keybar">
        <span>
          <b>STATUS</b>System online
        </span>
        <span>
          <b>TERM</b>Winter 2026
        </span>
        <span>
          <b>HELP</b>Locked out? Ask the university administrator.
        </span>
      </footer>
    </div>
  );
}
