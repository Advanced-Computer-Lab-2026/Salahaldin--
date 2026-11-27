import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import AlertsPanel from './AlertsPanel.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useUnreadNotifications } from '../../state/useUnreadNotifications.js';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';

export default function AlertsPage() {
  const { user } = useAuth();
  const unread = useUnreadNotifications(Boolean(user));
  const roleKey = getRoleKey(user);

  return (
    <Shell
      path={[(ROLE_LABELS[roleKey] || 'USER').toUpperCase().replace(/ /g, '_'), 'ALERTS']}
      help="Mark a notification read once you have seen it. The bell at the top shows how many are left."
    >
      <div className="s3">
        <PageHead title="Alerts" subtitle={unread ? `Your notifications, newest first. ${unread} unread.` : 'Your notifications, newest first.'} />
        <AlertsPanel />
      </div>
    </Shell>
  );
}