import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { extraHoursRequestsApi, slotChangeReviewApi } from '../../services/requestsApi.js';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { normalizeExtraHoursList } from '../../utils/extraHours.js';
import './InboxTabs.css';

const TABS = [
  { key: 'extraHours', label: 'Extra hours', icon: 'clock', to: '/advisor/plans' },
  { key: 'slotChanges', label: 'Slot changes', icon: 'file', to: '/advisor/plans/slot-changes' },
  { key: 'plans', label: 'Graduation plans', icon: 'grad', to: '/advisor/plans/graduation' }
];

export function usePlansCounts(refreshKey) {
  const [counts, setCounts] = useState({ extraHours: 0, slotChanges: 0, plans: 0 });

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    extraHoursRequestsApi
      .list(options)
      .then((data) => setCounts((current) => ({ ...current, extraHours: normalizeExtraHoursList(data).filter((r) => r.decision === 'Pending').length })))
      .catch(() => {});
    slotChangeReviewApi
      .list(options)
      .then((data) => setCounts((current) => ({ ...current, slotChanges: (data?.requests || []).filter((r) => r.status === 'Pending').length })))
      .catch(() => {});
    graduationPlansApi
      .list({ status: 'Draft' }, options)
      .then((data) => setCounts((current) => ({ ...current, plans: (data?.plans || []).filter((p) => p.returnedByCoordinator).length })))
      .catch(() => {});
    return () => controller.abort();
  }, [refreshKey]);

  return counts;
}

export default function PlansTabs({ current, counts }) {
  const navRef = useRef(null);
  useEffect(() => {
    const nav = navRef.current;
    const reveal = () => {
      const on = nav?.querySelector('.tab.on');
      if (!on || nav.scrollWidth <= nav.clientWidth) return;
      nav.scrollLeft += on.getBoundingClientRect().right - nav.getBoundingClientRect().right + 8;
    };
    reveal();
    document.fonts?.ready.then(reveal);
  }, [current]);
  return (
    <nav ref={navRef} className="tabs inbox-tabs" aria-label="Request type">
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
