import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext.jsx';
import { api, ApiError } from '../../services/api.js';
import { getHomePath, getRoleKey } from '../../config/navigation.js';
import Floppy from '../../components/ui/Floppy.jsx';
import Field from '../../components/ui/Field.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import './LoginPage.css';

const GUC_EMAIL = /^[^\s@]+@(student\.)?guc\.edu\.eg$/i;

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

  const summaryItems = [errors.email && { id: 'email', text: errors.email }, errors.password && { id: 'password', text: errors.password }].filter(Boolean);

  return (
    <main className="lgn">
      <div className="lgn-w">
        <div className="lgn-l">
          <h1>CAMPUS/OS</h1>
          <p>Plan your term. Swap smart. Graduate on time.</p>
          <div className="lgn-say">
            <Floppy size={64} />
            <span>Hi, I’m Floppy! Sign in with your GUC email to see your schedule.</span>
          </div>
          <span className="lgn-foot">GUC · locked out? Ask the university administrator.</span>
        </div>

        <form className="lgn-r" onSubmit={handleSubmit} noValidate aria-labelledby="login-title">
          <h2 id="login-title">Sign in</h2>

          {(formError || summaryItems.length > 0) && (
            <div className="alert" role="alert" ref={summaryRef} tabIndex={-1}>
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{formError ? cleanMessage(formError) : summaryItems[0]?.text || 'Check the highlighted fields.'}</span>
            </div>
          )}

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
              <button type="button" className="btn" onClick={() => setShowPassword((v) => !v)} aria-controls="password" aria-pressed={showPassword}>
                {showPassword ? 'Hide' : 'Show'}
              </button>
            }
          />

          <div className="lgn-row">
            <Link className="btn sm" to="/reset-password">
              Forgot password?
            </Link>
            <span className="sp" />
            <button type="submit" className="btn pri" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </div>
          <p className="help u-m-0">Only active accounts can sign in.</p>
        </form>
      </div>
    </main>
  );
}
