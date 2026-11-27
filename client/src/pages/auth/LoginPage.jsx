import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext.jsx';
import { api, ApiError } from '../../services/api.js';
import { getHomePath, getRoleKey } from '../../config/navigation.js';
import AuthFrame from '../../components/s3/AuthFrame.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';

const GUC_EMAIL = /^[^\s@]+@(student\.)?guc\.edu\.eg$/i;

const PHRASES = [
  "Hi, I'm Floppy! Sign in with your GUC email to see your schedule.",
  'Your lectures, tutorials and labs all sit in one weekly schedule.',
  'Want a different slot? You can ask for a slot change after you sign in.',
  'Stuck in the wrong tutorial group? Ask for a group swap.',
  'The bell at the top shows your alerts, like replies to your requests.',
  'Your transcript and academic history are waiting inside.',
  'Need extra credit hours? Ask for them from Wallet & extra hours.',
  'Forgot your password? I can send a 6-digit code to your GUC email.',
  'Deadlines sneak up. Check yours early!',
  "I'm a floppy disk, but I hold more than 1.44 MB of plans.",
  'Click me again, I have more to say!',
  'Good luck this term!'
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

  const focusField = (found) => {
    const first = ['email', 'password'].find((k) => found[k]);
    if (first) setTimeout(() => document.getElementById(first)?.focus(), 0);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    const found = validate(form);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) {
      focusField(found);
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

  return (
    <AuthFrame phrases={PHRASES} mood={formError ? 'worried' : 'happy'}>
      <form className="auth-form" onSubmit={handleSubmit} noValidate aria-labelledby="login-title">
        <h2 className="h1" id="login-title">
          Sign in
        </h2>
        <p className="lead">Use the GUC email and password the university gave you.</p>

        <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[formError]} />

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
              className="icon-btn"
              onClick={() => setShowPassword((v) => !v)}
              aria-controls="password"
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              title={showPassword ? 'Hide password' : 'Show password'}
            >
              <i className={`ic ${showPassword ? 'ic-eye-off' : 'ic-eye'}`} aria-hidden="true" />
            </button>
          }
        />

        <div className="auth-actions">
          <button type="button" className="btn" onClick={() => navigate('/reset-password')}>
            Forgot password?
          </button>
          <span className="sp" />
          <button type="submit" className="btn pri">
            {submitting ? 'Signing in' : 'Sign in'}
          </button>
        </div>
        <p className="auth-foot">Only active accounts can sign in. Locked out? Ask the university administrator.</p>
      </form>
    </AuthFrame>
  );
}
