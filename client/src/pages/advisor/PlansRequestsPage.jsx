import { useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import SlotChangeRequestsList from '../../components/requests/SlotChangeRequestsList.jsx';

// Advisor "Plans & requests" (sidebar). req 43: the slot-change requests of the advising students assigned to
// this Advisor, newest first (GET /api/slotChangeRequests answers with only those).
export default function PlansRequestsPage() {
  const [pending, setPending] = useState(null);

  return (
    <Shell
      path={['ADVISOR', 'PLANS_REQUESTS']}
      showBack={false}
      navCounts={pending ? { '/advisor/plans': pending } : undefined}
      tip="Requests from the advising students assigned to you. Pending ones are waiting for an answer."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'WAITING', value: pending === null ? '–' : `${pending} pending` }
      ]}
    >
      <PageHead title="Plans & requests" subtitle="Slot-change requests from your advising students." />
      <SlotChangeRequestsList
        emptyText="None of your advising students has asked to change a lecture, tutorial or lab yet."
        onLoaded={(rows) => setPending(rows.filter((r) => r.status === 'Pending').length)}
      />
    </Shell>
  );
}
