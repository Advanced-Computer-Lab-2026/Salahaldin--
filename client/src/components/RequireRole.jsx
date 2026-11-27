import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../state/AuthContext.jsx';
import { ROLE_LABELS, getHomePath, getRoleKey } from '../config/navigation.js';
import FullPageStatus from './FullPageStatus.jsx';

export default function RequireRole({ roles, children }) {
  const { user, status, refresh } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (status === 'loading') {
    return <FullPageStatus loading title="Loading" message="Checking your session." />;
  }

  if (status === 'error') {
    return (
      <FullPageStatus
        title="Could not reach the server"
        message="Your data is safe. Check your connection and try again."
        action={
          <button type="button" className="btn pri" onClick={refresh}>
            <i className="ic ic-clock" aria-hidden="true" />
            Try again
          </button>
        }
      />
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const roleKey = getRoleKey(user);
  if (roles && !roles.includes(roleKey)) {
    // Board N8: say why instead of silently jumping to the home page.
    return (
      <FullPageStatus
        label="No access"
        title="This page isn’t for your role"
        message={`You are signed in as ${ROLE_LABELS[roleKey] || 'a user'}, and this page belongs to another role. Nothing was changed.`}
        action={
          <button type="button" className="btn pri" onClick={() => navigate(getHomePath(roleKey), { replace: true })}>
            <i className="ic ic-home" aria-hidden="true" />
            Go to my home page
          </button>
        }
      />
    );
  }

  return children;
}