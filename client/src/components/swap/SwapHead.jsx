import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHead from '../ui/PageHead.jsx';
import SwapTabs from './SwapTabs.jsx';
import { swapRequestsApi } from '../../services/swapRequestsApi.js';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { termName } from '../../utils/academicTerms.js';
import { formatDate } from '../../utils/formatDate.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { readableDates } from '../../utils/swap.js';

export function useSwapForm(reloadKey = 0) {
  const [form, setForm] = useState({ status: 'loading', data: null, error: '' });
  useEffect(() => {
    const controller = new AbortController();
    swapRequestsApi
      .form({}, { signal: controller.signal })
      .then((data) => setForm({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setForm({ status: err.status === 404 ? 'none' : 'error', data: null, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [reloadKey]);
  return form;
}

export function useAcceptCount(reloadKey = 0) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    swapRequestsApi
      .open({ signal: controller.signal })
      .then((data) => setCount(data?.reason ? 0 : Array.isArray(data?.requests) ? data.requests.length : 0))
      .catch(() => setCount(0));
    return () => controller.abort();
  }, [reloadKey]);
  return count;
}

export function swapSubtitle(form, currentTerm) {
  const data = form.data;
  if (form.status === 'none') {
    const label = currentTerm ? termName(currentTerm) : '';
    return label ? `${label} · no schedule yet` : 'No schedule yet';
  }
  if (!data) return 'Swap your whole schedule with a student in another group.';
  return [
    data.academicTerm?.label,
    data.currentGroup != null ? `Your group ${data.currentGroup}` : null,
    data.deadline?.date ? `Swap deadline ${formatDate(data.deadline.date)}` : null
  ]
    .filter(Boolean)
    .join(' · ');
}

export function swapBlock(form) {
  const data = form.data;
  if (form.status !== 'ready' || !data || data.canSubmit) return null;
  if (data.activeRequest) {
    return {
      text: 'You already have an open swap request, and only one can be open at a time. New swap requests open again once it is withdrawn.',
      mine: true
    };
  }
  if (!Array.isArray(data.eligibleGroups) || data.eligibleGroups.length === 0) return null;
  return { text: `${cleanMessage(readableDates(data.reason), 'Swap requests are not open.')} You can still look at the groups below.`, mine: false };
}

export function SwapBlockStrip({ block, current }) {
  if (!block) return null;
  return (
    <div className="why" role="note">
      <i className="ic ic-warn" aria-hidden="true" />
      <span className="u-f-1">{block.text}</span>
      {block.mine && current !== 'requests' && (
        <Link className="btn sm" to="/student/swap/requests">
          My swap requests →
        </Link>
      )}
    </div>
  );
}

export default function SwapHead({ current, form, acceptCount = 0 }) {
  const currentTerm = useCurrentTerm();
  const canSubmit = form.status === 'ready' && form.data?.canSubmit === true;
  return (
    <>
      <PageHead
        title="Group swap"
        subtitle={swapSubtitle(form, currentTerm)}
        actions={
          canSubmit ? (
            <Link className="btn pri" to="/student/swap/new">
              New swap request →
            </Link>
          ) : null
        }
        tabs={<SwapTabs current={current} acceptCount={acceptCount} />}
      />
    </>
  );
}
