import { useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import InboxTabs, { useInboxCounts } from '../../components/requests/InboxTabs.jsx';
import SlotChangeRequestsList from '../../components/requests/SlotChangeRequestsList.jsx';

// Coordinator "Requests inbox", Slot changes tab. req 43: every advising student's slot-change requests,
// newest first (GET /api/slotChangeRequests answers a Coordinator with all of them).
export default function SlotChangeInboxPage() {
  const [countKey, setCountKey] = useState(0);
  const counts = useInboxCounts(countKey);

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'SLOT_CHANGES']}
      navCounts={{ '/coordinator/inbox': counts.removals + counts.extraHours + counts.slotChanges + counts.exitExams + counts.plans }}
      tip="Every advising student's requests to change a lecture, tutorial or lab, newest first. Pending ones are waiting for an answer."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'WAITING', value: `${counts.slotChanges} pending` }
      ]}
    >
      <PageHead title="Requests inbox" subtitle="Advising students' requests to change one lecture, tutorial or lab." />
      <InboxTabs current="slotChanges" counts={counts} />
      <SlotChangeRequestsList
        showAdvisor
        emptyText="No advising student has asked to change a lecture, tutorial or lab yet."
        onLoaded={() => setCountKey((key) => key + 1)}
      />
    </Shell>
  );
}
