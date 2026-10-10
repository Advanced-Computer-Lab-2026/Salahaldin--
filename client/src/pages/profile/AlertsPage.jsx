import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import AlertsPanel from './AlertsPanel.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useUnreadNotifications } from '../../state/useUnreadNotifications.js';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import './AlertsPage.css';

export default function AlertsPage() {
  const { user } = useAuth();
  const unread = useUnreadNotifications(Boolean(user));
  const roleKey = getRoleKey(user);

  return (
    <Shell
      unread={unread}
      path={[(ROLE_LABELS[roleKey] || 'USER').toUpperCase().replace(/ /g, '_'), 'ALERTS']}
      tip="Mark a notification read once you have seen it. The bell at the top shows how many are left."
      keybar={[
        { label: 'ROLE', value: ROLE_LABELS[roleKey] || '–' },
        { label: 'UNREAD', value: `${unread}` }
      ]}
    >
      <PageHead title="Alerts" subtitle="Your notifications, newest first." />
      <AlertsPanel />
    </Shell>
  );
}