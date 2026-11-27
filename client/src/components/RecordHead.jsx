import { useEffect, useState } from 'react';
import { studentsApi } from '../services/studentsApi.js';
import { draftSchedulesApi } from '../services/draftSchedulesApi.js';
import { normalizeDraft } from '../utils/draftSchedule.js';
import { statusChipClass } from '../utils/statusChips.js';

const LABEL = { 'Ready for Student Review': 'Ready for review' };

export function ScheduleChip({ status }) {
  if (!status) return null;
  return <span className={statusChipClass(status)}>{LABEL[status] || status}</span>;
}

// `brief`: only Student ID and Major (the schedule builder); `more`: nodes added after the facts.
export function RecordFacts({ student, advisorName, brief = false, more = null }) {
  if (!student) return null;
  const advisor = advisorName ?? student.assignedAdvisor?.fullName ?? student.advisor?.fullName;
  return (
    <span className="rh-kv">
      <span>
        <span className="k">Student ID</span>
        <span className="v">{student.studentId || '—'}</span>
      </span>
      <span>
        <span className="k">Major · semester</span>
        <span className="v">{[student.major || 'No major yet', student.currentSemester].filter((x) => x != null && x !== '').join(' · ')}</span>
      </span>
      {!brief && (
        <>
          <span>
            <span className="k">Advisor</span>
            <span className="v">{advisor || 'No advisor yet'}</span>
          </span>
          <span>
            <span className="k">Advising reason</span>
            <span className="v">{student.advisingReason || 'Not recorded'}</span>
          </span>
        </>
      )}
      {more}
    </span>
  );
}

export function useRecordHead(studentId, enabled = true) {
  const [head, setHead] = useState({ student: null, status: '' });

  useEffect(() => {
    if (!enabled || !studentId) return undefined;
    const controller = new AbortController();
    const signal = controller.signal;
    studentsApi
      .detail(studentId, { signal })
      .then((student) => setHead((current) => ({ ...current, student })))
      .catch(() => {});
    draftSchedulesApi
      .get(studentId, undefined, { signal })
      .then((data) => setHead((current) => ({ ...current, status: normalizeDraft(data).status || '' })))
      .catch((err) => {
        if (err.name !== 'AbortError' && err.status === 404) setHead((current) => ({ ...current, status: 'Not Started' }));
      });
    return () => controller.abort();
  }, [studentId, enabled]);

  return {
    student: head.student,
    chip: <ScheduleChip status={head.status} />,
    facts: <RecordFacts student={head.student} />
  };
}
