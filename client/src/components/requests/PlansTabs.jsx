import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { extraHoursRequestsApi, slotChangeReviewApi } from '../../services/requestsApi.js';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { normalizeExtraHoursList } from '../../utils/extraHours.js';
import './InboxTabs.css';

// The Advisor's "Plans & requests" tabs: the extra-hours requests they sent, the slot-change requests (req 43)
// from their assigned advising students, and the graduation plans they made (req 110). Each tab has its own address, so Back and a reload keep the tab.

const TABS = [
  { key: 'extraHours', label: 'Extra hours', icon: 'clock', to: '/advisor/plans' },
  { key: 'slotChanges', label: 'Slot changes', icon: 'file', to: '/advisor/plans/slot-changes' },
  { key: 'plans', label: 'Graduation plans', icon: 'grad', to: '/advisor/plans/graduation' }
];

// Pending counts for both tabs. A list that can't be loaded (for example while the server can't list
// slot-change requests yet) counts as 0.
export function usePlansCounts(refreshKey) {
  const [counts, setCounts] = useState({ extraHours: 0, slotChanges: 0, plans: 0 });

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    extraHoursRequestsApi
      .list(options)
      .then((data) =>
        setCounts((current) => ({ ...current, extraHours: normalizeExtraHoursList(data).filter((r) => r.decision === 'Pending').length }))
      )
      .catch(() => {});
    slotChangeReviewApi
      .list(options)
      .then((data) =>
        setCounts((current) => ({ ...current, slotChanges: (data?.requests || []).filter((r) => r.status === 'Pending').length }))
      )
      .catch(() => {});
    // req 110, 113: plans a Coordinator sent back (a Draft with their note) need the Advisor.
    graduationPlansApi
      .list({ status: 'Draft' }, options)
      .then((data) =>
        setCounts((current) => ({ ...current, plans: (data?.plans || []).filter((p) => p.returnedByCoordinator).length }))
      )
      .catch(() => {});
    return () => controller.abort();
  }, [refreshKey]);

  return counts;
}

export default function PlansTabs({ current, counts }) {
  return (
    <nav className="tabs inbox-tabs" aria-label="Request type">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          to={tab.to}
          className={`tab ${tab.key === current ? 'on' : ''}`.trim()}
          aria-current={tab.key === current ? 'page' : undefined}
        >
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
