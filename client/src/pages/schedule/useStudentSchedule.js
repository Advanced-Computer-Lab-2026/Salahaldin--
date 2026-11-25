import { useEffect, useState } from 'react';
import { useAuth } from '../../state/AuthContext.jsx';
import { schedulesApi } from '../../services/schedulesApi.js';
import { studentsApi } from '../../services/studentsApi.js';

export const STAFF = {
  advisor: { path: ['ADVISOR', 'ADVISING_STUDENTS'], detailsTo: (id) => `/advisor/students/${id}`, listTo: '/advisor/students' },
  coordinator: { path: ['COORDINATOR', 'PEOPLE'], detailsTo: (id) => `/coordinator/people/${id}`, listTo: '/coordinator/people' },
  administrator: { path: ['ADMINISTRATOR', 'PEOPLE'], detailsTo: (id) => `/admin/people/${id}`, listTo: '/admin/people' }
};

export function useStudentSchedule(paramId) {
  const { user } = useAuth();
  const isSelf = !paramId;
  const studentId = paramId || user?.id;

  const [student, setStudent] = useState({ status: isSelf ? 'ready' : 'loading', data: isSelf ? user : null, error: '' });
  const [schedule, setSchedule] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (isSelf) return undefined;
    const controller = new AbortController();
    setStudent({ status: 'loading', data: null, error: '' });
    studentsApi
      .detail(paramId, { signal: controller.signal })
      .then((data) => setStudent({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setStudent({ status: 'error', data: null, error: err.message, code: err.status });
      });
    return () => controller.abort();
  }, [isSelf, paramId, reloadKey]);

  const isAdvising = student.data?.role === 'AdvisingStudent';

  useEffect(() => {
    if (student.status !== 'ready' || !studentId) return undefined;
    const controller = new AbortController();
    setSchedule({ status: 'loading', data: null, error: '' });
    (isAdvising ? schedulesApi.advising : schedulesApi.normal)(studentId, undefined, { signal: controller.signal })
      .then((data) => setSchedule({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setSchedule({ status: err.status === 404 ? 'none' : 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [student.status, isAdvising, studentId, reloadKey]);

  const failed = student.status === 'error' || schedule.status === 'error';
  return {
    isSelf,
    studentId,
    student,
    schedule,
    isAdvising,
    failed,
    loading: !failed && (student.status === 'loading' || schedule.status === 'loading'),
    error: student.error || schedule.error,
    reload: () => setReloadKey((k) => k + 1)
  };
}
