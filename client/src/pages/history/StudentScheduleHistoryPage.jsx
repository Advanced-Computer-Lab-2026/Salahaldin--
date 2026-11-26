import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import RecordTabs from '../../components/RecordTabs.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { ExportHistoryButton, ScheduleHistoryWindow, useScheduleHistory } from './ActivityHistoryPage.jsx';

export default function StudentScheduleHistoryPage() {
  const { studentId } = useParams();
  const [detail, setDetail] = useState({ status: 'loading', data: null, error: '', code: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setDetail({ status: 'loading', data: null, error: '', code: null });
    studentsApi
      .detail(studentId, { signal: controller.signal })
      .then((data) => setDetail({ status: 'ready', data, error: '', code: null }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setDetail({ status: 'error', data: null, error: cleanMessage(err.message), code: err.status });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const student = detail.data;
  const h = useScheduleHistory(studentId, student?.studentId);

  return (
    <Shell
      path={['ADMINISTRATOR', 'STUDENTS', student?.fullName || 'SCHEDULE_HISTORY']}
      backTo="/admin/people"
      help="Every processing and reopening of this student's schedule, recorded automatically, newest first."
    >
      <PageHead
        title={student?.fullName || 'Schedule history'}
        subtitle={student ? [student.studentId, student.gucEmail].filter(Boolean).join(' · ') : 'The processing and reopening of one advising schedule.'}
        actions={<ExportHistoryButton h={h} />}
      />
      <RecordTabs studentId={studentId} current="history" isAdvising={student?.role === 'AdvisingStudent'} student={student} failedStatus={detail.code}>
        {detail.status === 'error' && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col">
              <b className="px">Could not open this student</b>
              <span>{detail.error}</span>
              <div>
                <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              </div>
            </div>
          </div>
        )}

        <ScheduleHistoryWindow h={h} />
        <Toast message={h.toast} onClose={h.closeToast} />
      </RecordTabs>
    </Shell>
  );
}
