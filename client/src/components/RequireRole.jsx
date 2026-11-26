import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../config/navigation.js';
import LostPage from './LostPage.jsx';
import FullPageStatus from './FullPageStatus.jsx';

export default function RequireRole({ roles, children }) {
  const { user, status, refresh } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <FullPageStatus loading />;
  }

  if (status === 'error') {
    return <FullPageStatus onRetry={refresh} />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const roleKey = getRoleKey(user);
  if (roles && !roles.includes(roleKey)) {
    const owners = roles.map((key) => ROLE_LABELS[key]?.toLowerCase()).filter(Boolean);
    return (
      <LostPage
        denied
        title={`This page is for ${owners.length === 1 ? `${owners[0]}s` : 'another role'}`}
        message={`You are signed in as ${/^[aeiou]/i.test(ROLE_LABELS[roleKey] || '') ? 'an' : 'a'} ${(ROLE_LABELS[roleKey] || 'user').toLowerCase()}. Your own pages are in the menu.`}
      />
    );
  }

  return children;
}
