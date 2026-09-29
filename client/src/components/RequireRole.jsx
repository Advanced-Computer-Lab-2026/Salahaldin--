import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../state/AuthContext.jsx';
import { getHomePath, getRoleKey } from '../config/navigation.js';
import FullPageStatus from './FullPageStatus.jsx';

export default function RequireRole({ roles, children }) {
  const { user, status, refresh } = useAuth();
  const location = useLocation();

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
    return <Navigate to={getHomePath(roleKey)} replace />;
  }

  return children;
}