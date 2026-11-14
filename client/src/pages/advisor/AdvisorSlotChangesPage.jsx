import { useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import PlansTabs, { usePlansCounts } from '../../components/requests/PlansTabs.jsx';
import SlotChangeRequestsList from '../../components/requests/SlotChangeRequestsList.jsx';

// Advisor "Plans & requests", Slot changes tab. req 43: the slot-change requests of the advising students
// assigned to this Advisor, newest first (GET /api/slotChangeRequests answers an Advisor with only those).
export default function AdvisorSlotChangesPage() {
  const [countKey, setCountKey] = useState(0);
  const counts = usePlansCounts(countKey);

  return (
    <Shell
      path={['ADVISOR', 'PLANS_AND_REQUESTS', 'SLOT_CHANGES']}
      navCounts={{ '/advisor/plans': counts.extraHours + counts.slotChanges }}
      tip="Requests from your advising students to change a lecture, tutorial or lab. Pending ones are waiting for an answer."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'WAITING', value: `${counts.slotChanges} pending` }
      ]}
    >
      <PageHead title="Plans & requests" subtitle="Requests you sent, and requests from your advising students." />
      <PlansTabs current="slotChanges" counts={counts} />
      <SlotChangeRequestsList
        emptyText="None of your advising students has asked to change a lecture, tutorial or lab yet."
        onLoaded={() => setCountKey((key) => key + 1)}
      />
    </Shell>
  );
}
