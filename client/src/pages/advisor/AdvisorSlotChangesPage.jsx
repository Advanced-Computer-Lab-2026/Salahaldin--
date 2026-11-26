import { useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import PlansTabs, { usePlansCounts } from '../../components/requests/PlansTabs.jsx';
import SlotChangeRequestsList from '../../components/requests/SlotChangeRequestsList.jsx';

export default function AdvisorSlotChangesPage() {
  const [countKey, setCountKey] = useState(0);
  const counts = usePlansCounts(countKey);

  return (
    <Shell
      path={['ADVISOR', 'PLANS_AND_REQUESTS', 'SLOT_CHANGES']}
      help="Requests from your advising students to change a lecture, tutorial or lab. Pending ones are waiting for an answer."
    >
      <PageHead
        title="Plans & requests"
        subtitle="Extra hours you asked for, and slot changes your students asked for"
        tabs={<PlansTabs current="slotChanges" counts={counts} />}
      />
      <SlotChangeRequestsList
        emptyText="None of your advising students has asked to change a lecture, tutorial or lab yet."
        onLoaded={() => setCountKey((key) => key + 1)}
      />
    </Shell>
  );
}
