import { useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import InboxTabs, { useInboxCounts } from '../../components/requests/InboxTabs.jsx';
import SlotChangeRequestsList from '../../components/requests/SlotChangeRequestsList.jsx';

export default function SlotChangeInboxPage() {
  const [countKey, setCountKey] = useState(0);
  const counts = useInboxCounts(countKey);

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'SLOT_CHANGES']}
      help="Every advising student's requests to change a lecture, tutorial or lab, newest first. Pending ones are waiting for an answer."
    >
      <PageHead
        title="Requests inbox"
        subtitle="Advising students' requests to change one lecture, tutorial or lab."
        tabs={<InboxTabs current="slotChanges" counts={counts} />}
      />
      <SlotChangeRequestsList
        showAdvisor
        emptyText="No advising student has asked to change a lecture, tutorial or lab yet."
        onLoaded={() => setCountKey((key) => key + 1)}
      />
    </Shell>
  );
}
