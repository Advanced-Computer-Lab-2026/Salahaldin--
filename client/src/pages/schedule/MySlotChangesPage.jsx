import { useCallback, useEffect, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import MySlotChangeRequests from '../../components/schedule/MySlotChangeRequests.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { termLabel } from '../../utils/offerings.js';
import { useStudentSchedule } from './useStudentSchedule.js';
import { overviewApi } from '../../services/overviewApi.js';

const HIDDEN_FROM_STUDENT = ['Not Started', 'Draft', 'Reopened'];

export default function MySlotChangesPage() {
  const { schedule } = useStudentSchedule();
  const currentTerm = useCurrentTerm(true);
  const [toast, setToast] = useState('');
  const [pending, setPending] = useState(0);
  const [advisor, setAdvisor] = useState(null);
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    overviewApi
      .get({ signal: controller.signal })
      .then((data) => setAdvisor(data?.assignedAdvisor || null))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const data = schedule.data;
  const status = data?.status && !HIDDEN_FROM_STUDENT.includes(data.status) ? data.status : '';
  const subtitle = [data ? termLabel(data.academicTerm) : null, advisor?.fullName ? `Your advisor: ${advisor.fullName}` : null, advisor?.gucEmail || null]
    .filter(Boolean)
    .join(' · ');
  const deadline = currentTerm && data && String(currentTerm._id || currentTerm.id) === String(data.academicTerm?._id) ? currentTerm.advisingDeadline : null;

  return (
    <Shell
      path={['ADVISING_STUDENT', 'MY_SCHEDULE', 'SLOT_CHANGES']}
      showBack={false}
      help="Ask for a different lecture, tutorial or lab from a course in Registered courses. Your advisor or the coordinator answers."
    >
      <PageHead
        title="My schedule"
        chip={status ? <span className={statusChipClass(status)}>{status}</span> : null}
        subtitle={subtitle || 'Your requests to change a lecture, tutorial or lab.'}
        box={
          pending > 0 ? (
            <NextBox turn={false}>
              {pending} slot-change {pending === 1 ? 'request' : 'requests'} waiting for a reply.
            </NextBox>
          ) : null
        }
      />
      <MySlotChangeRequests isFinal={Boolean(data?.isFinal)} deadline={deadline} onToast={setToast} onPending={setPending} />
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
