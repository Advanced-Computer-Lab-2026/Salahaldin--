import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { RECENT_ROLES, getRoleKey } from '../config/navigation.js';

const LIMIT = 3;
const keyFor = (userId) => `campusos-recent:${userId}`;

function read(userId) {
  if (!userId) return [];
  try {
    const list = JSON.parse(localStorage.getItem(keyFor(userId)) || '[]');
    return Array.isArray(list) ? list.filter((s) => s && s.id).slice(0, LIMIT) : [];
  } catch {
    return [];
  }
}

function write(userId, list) {
  if (!userId) return;
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(list));
  } catch {
    return;
  }
}

const RecentStudentsContext = createContext({ students: [], remember: () => {}, forget: () => {}, clear: () => {} });

export function RecentStudentsProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || user?._id || '';
  const enabled = RECENT_ROLES.includes(getRoleKey(user));
  const [students, setStudents] = useState(() => (enabled ? read(userId) : []));

  useEffect(() => {
    setStudents(enabled ? read(userId) : []);
  }, [userId, enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    const onStorage = (event) => {
      if (event.key === keyFor(userId)) setStudents(read(userId));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [userId, enabled]);

  const update = useCallback(
    (change) => {
      if (!enabled) return;
      setStudents((current) => {
        const next = change(current);
        if (next === current) return current;
        write(userId, next);
        return next;
      });
    },
    [userId, enabled]
  );

  const remember = useCallback(
    ({ id, name, studentId }) => {
      if (!id || !name) return;
      update((current) => {
        const top = current[0];
        if (top && top.id === String(id) && top.name === name && top.studentId === (studentId || '')) return current;
        const entry = { id: String(id), name, studentId: studentId || '', at: new Date().toISOString() };
        return [entry, ...current.filter((s) => s.id !== String(id))].slice(0, LIMIT);
      });
    },
    [update]
  );

  const forget = useCallback(
    (id) => update((current) => (current.some((s) => s.id === String(id)) ? current.filter((s) => s.id !== String(id)) : current)),
    [update]
  );

  const clear = useCallback(() => update((current) => (current.length ? [] : current)), [update]);

  const value = useMemo(() => ({ students, remember, forget, clear, enabled }), [students, remember, forget, clear, enabled]);
  return <RecentStudentsContext.Provider value={value}>{children}</RecentStudentsContext.Provider>;
}

export function useRecentStudents() {
  return useContext(RecentStudentsContext);
}

export function useStudentVisit(routeId, student, failedStatus) {
  const { remember, forget } = useRecentStudents();
  const name = student?.fullName || student?.name || '';
  const studentId = student?.studentId || '';
  useEffect(() => {
    if (routeId && name) remember({ id: routeId, name, studentId });
  }, [routeId, name, studentId, remember]);
  useEffect(() => {
    if (routeId && (failedStatus === 404 || failedStatus === 403)) forget(routeId);
  }, [routeId, failedStatus, forget]);
}
