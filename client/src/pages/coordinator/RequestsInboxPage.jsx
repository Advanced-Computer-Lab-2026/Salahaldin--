import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import SlotChangeRequestsList from '../../components/requests/SlotChangeRequestsList.jsx';
import { advisorCell, courseCell, dateCell, reasonCell, statusCell, studentCell } from '../../components/requests/requestCells.jsx';
import { removalRequestsApi, slotChangeReviewApi } from '../../services/requestsApi.js';

/*
 * Coordinator "Requests inbox": advising requests that need a Coordinator decision.
 *   Course removals   req 65 list, 66 search by student ID, course code, advisor name or GUC email
 *   Slot changes      req 43 list of every advising student's slot-change requests (?tab=slot-changes)
 */

const TABS = [
  { id: 'removals', label: 'Course removals' },
  { id: 'slot-changes', label: 'Slot changes' }
];

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 0.9fr)', render: (r) => studentCell(r.student) },
  { key: 'course', header: 'Course', width: 'minmax(0, 1fr)', render: (r) => courseCell(r.course) },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 1.4fr)', render: (r) => advisorCell(r.advisor) },
  { key: 'reason', header: 'Reason', width: 'minmax(0, 1.3fr)', render: (r) => reasonCell(r.reason) },
  { key: 'submitted', header: 'Submitted', width: '150px', render: (r) => dateCell(r.submittedAt) },
  { key: 'status', header: 'Status', width: '120px', render: (r) => statusCell(r.status) }
];

export default function RequestsInboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === searchParams.get('tab')) ? searchParams.get('tab') : 'removals';
  const [pending, setPending] = useState(0);
  const [slotPending, setSlotPending] = useState(0);
  const [countKey, setCountKey] = useState(0);
  const load = useCallback((params, options) => removalRequestsApi.list(params, options), []);

  // The waiting count is for every request, whatever is typed in the search box.
  useEffect(() => {
    const controller = new AbortController();
    removalRequestsApi
      .list({}, { signal: controller.signal })
      .then((data) => setPending((data?.requests || []).filter((r) => r.status === 'Pending').length))
      .catch(() => {});
    slotChangeReviewApi
      .list({ signal: controller.signal })
      .then((data) => setSlotPending((data?.requests || []).filter((r) => r.status === 'Pending').length))
      .catch(() => {});
    return () => controller.abort();
  }, [countKey]);

  const tabCounts = { removals: pending, 'slot-changes': slotPending };
  // Each tab keeps its own address; the removal search (?search=) belongs to the Course removals tab only.
  const openTab = (id) => setSearchParams(id === 'removals' ? {} : { tab: id });

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX']}
      showBack={false}
      navCounts={{ '/coordinator/inbox': pending + slotPending }}
      tip={
        tab === 'slot-changes'
          ? 'Every advising student’s slot-change requests, newest first. Pending ones are waiting for an answer.'
          : "Search by student ID, course code, or the advisor's name or GUC email."
      }
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'WAITING', value: `${pending + slotPending} pending` }
      ]}
    >
      <PageHead
        title="Requests inbox"
        subtitle="Mandatory-course removal requests sent by advisors, and advising students' slot-change requests."
      />

      <div className="tabs" role="tablist" aria-label="Request types">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`inbox-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`inbox-panel-${t.id}`}
            className={`tab ${tab === t.id ? 'on' : ''}`.trim()}
            onClick={() => openTab(t.id)}
          >
            {t.label}
            {tabCounts[t.id] > 0 && <span className="n">{tabCounts[t.id]}</span>}
          </button>
        ))}
      </div>

      {tab === 'slot-changes' && (
        <div role="tabpanel" id="inbox-panel-slot-changes" aria-labelledby="inbox-tab-slot-changes">
          <SlotChangeRequestsList
            showAdvisor
            emptyText="No advising student has asked to change a lecture, tutorial or lab yet."
            onLoaded={(rows) => setSlotPending(rows.filter((r) => r.status === 'Pending').length)}
          />
        </div>
      )}

      {tab === 'removals' && (
        <div role="tabpanel" id="inbox-panel-removals" aria-labelledby="inbox-tab-removals">
          <ReviewList
            idPrefix="inbox-removals"
            label="Mandatory-course removal requests"
            title="REMOVAL_REQUESTS.DB"
            noun={['request', 'requests']}
            load={load}
            rowsKey="requests"
            searchPlaceholder="Student ID (64-12345), course code (CSEN 501), advisor name or GUC email"
            columns={COLUMNS}
            emptyAll={{ title: 'No removal requests', text: 'No advisor has asked to remove a mandatory course yet.' }}
            onRefresh={() => setCountKey((key) => key + 1)}
          />
        </div>
      )}
    </Shell>
  );
}
