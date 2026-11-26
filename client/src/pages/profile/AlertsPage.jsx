import Shell from '../../components/ui/Shell.jsx';
import AlertsPanel from './AlertsPanel.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import './AlertsPage.css';

export default function AlertsPage() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);

  return (
    <Shell
      path={[(ROLE_LABELS[roleKey] || 'USER').toUpperCase().replace(/ /g, '_'), 'ALERTS']}
      help="Mark a notification read once you have seen it. The bell at the top shows how many are left."
    >
      <AlertsPanel />
    </Shell>
  );
}
