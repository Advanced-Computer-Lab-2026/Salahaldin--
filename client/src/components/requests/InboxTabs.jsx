import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { extraHoursRequestsApi, removalRequestsApi, slotChangeReviewApi } from '../../services/requestsApi.js';
import './InboxTabs.css';

const TABS = [
  { key: 'removals', label: 'Course removals', icon: 'x', to: '/coordinator/inbox' },
  { key: 'extraHours', label: 'Extra hours', icon: 'clock', to: '/coordinator/inbox/extra-hours' },
  { key: 'slotChanges', label: 'Slot changes', icon: 'file', to: '/coordinator/inbox/slot-changes' }
];

export function useInboxCounts(refreshKey) {
  const [counts, setCounts] = useState({ removals: 0, extraHours: 0, slotChanges: 0 });

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    removalRequestsApi
      .list({}, options)
      .then((data) => setCounts((current) => ({ ...current, removals: (data?.requests || []).filter((r) => r.status === 'Pending').length })))
      .catch(() => {});
    extraHoursRequestsApi
      .list(options)
      .then((data) =>
        setCounts((current) => ({ ...current, extraHours: (data?.requests || []).filter((r) => (r.coordinatorDecision || 'Pending') === 'Pending').length }))
      )
      .catch(() => {});
    // req 43: stays 0 while the server can't list slot-change requests yet.
    slotChangeReviewApi
      .list({}, options)
      .then((data) => setCounts((current) => ({ ...current, slotChanges: (data?.requests || []).filter((r) => r.status === 'Pending').length })))
      .catch(() => {});
    return () => controller.abort();
  }, [refreshKey]);

  return counts;
}

export default function InboxTabs({ current, counts }) {
  return (
    <nav className="tabs inbox-tabs" aria-label="Request type">
      {TABS.map((tab) => (
        <Link key={tab.key} to={tab.to} className={`tab ${tab.key === current ? 'on' : ''}`.trim()} aria-current={tab.key === current ? 'page' : undefined}>
          <i className={`ic ic-${tab.icon}`} aria-hidden="true" />
          {tab.label}
          {counts[tab.key] > 0 && (
            <span className="n" aria-label={`${counts[tab.key]} pending`}>
              {counts[tab.key]}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
