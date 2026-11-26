import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { extraHoursRequestsApi, removalRequestsApi, slotChangeReviewApi } from '../../services/requestsApi.js';
import { exitExamsApi } from '../../services/exitExamsApi.js';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import './InboxTabs.css';

const TABS = [
  { key: 'removals', label: 'Course removals', icon: 'x', to: '/coordinator/inbox' },
  { key: 'extraHours', label: 'Extra hours', icon: 'clock', to: '/coordinator/inbox/extra-hours' },
  { key: 'slotChanges', label: 'Slot changes', icon: 'cal', to: '/coordinator/inbox/slot-changes' },
  { key: 'exitExams', label: 'Exit exams', icon: 'file', to: '/coordinator/inbox/exit-exams' },
  { key: 'plans', label: 'Graduation plans', icon: 'grad', to: '/coordinator/inbox/plans' }
];

export function useInboxCounts(refreshKey) {
  const [counts, setCounts] = useState({ removals: 0, extraHours: 0, slotChanges: 0, exitExams: 0, plans: 0 });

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
    slotChangeReviewApi
      .list(options)
      .then((data) => setCounts((current) => ({ ...current, slotChanges: (data?.requests || []).filter((r) => r.status === 'Pending').length })))
      .catch(() => {});
    exitExamsApi
      .list({ status: 'Pending' }, options)
      .then((data) => setCounts((current) => ({ ...current, exitExams: (data?.requests || []).length })))
      .catch(() => {});
    graduationPlansApi
      .list({ status: 'Submitted' }, options)
      .then((data) => setCounts((current) => ({ ...current, plans: (data?.plans || []).length })))
      .catch(() => {});
    return () => controller.abort();
  }, [refreshKey]);

  return counts;
}

export default function InboxTabs({ current, counts }) {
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
