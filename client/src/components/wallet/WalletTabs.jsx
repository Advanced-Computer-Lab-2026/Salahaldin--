import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { normalizeExtraHoursList } from '../../utils/extraHours.js';
import '../requests/InboxTabs.css';

const TABS = [
  { key: 'wallet', label: 'Wallet', icon: 'coin', to: '/advising/wallet' },
  { key: 'extraHours', label: 'Extra hours', icon: 'clock', to: '/advising/extra-hours' },
  // req 97: every extra-hours payment attempt and deferred charge
  { key: 'history', label: 'Payment history', icon: 'list', to: '/advising/wallet/history' }
];

export function useWaitingExtraHours(refreshKey) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    extraHoursRequestsApi
      .mine({ signal: controller.signal })
      .then((data) =>
        setCount(
          normalizeExtraHoursList(data).filter(
            (r) => r.decision === 'Approved' && (!r.status || r.status === 'Awaiting Payment Choice' || r.status === 'Failed')
          ).length
        )
      )
      .catch(() => {});
    return () => controller.abort();
  }, [refreshKey]);
  return count;
}

export default function WalletTabs({ current, waiting }) {
  return (
    <nav className="tabs inbox-tabs" aria-label="Wallet and extra hours">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          to={tab.to}
          className={`tab ${tab.key === current ? 'on' : ''}`.trim()}
          aria-current={tab.key === current ? 'page' : undefined}
        >
          <i className={`ic ic-${tab.icon}`} aria-hidden="true" />
          {tab.label}
          {tab.key === 'extraHours' && waiting > 0 && (
            <span className="n" aria-label={`${waiting} waiting for your choice`}>
              {waiting}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
