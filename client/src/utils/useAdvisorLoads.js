import { useEffect, useState } from 'react';
import { studentsApi } from '../services/studentsApi.js';

export function useAdvisorLoads(ids, reloadKey = 0) {
  const [loads, setLoads] = useState({});
  const key = ids.join(',');
  useEffect(() => {
    if (!key) return undefined;
    const controller = new AbortController();
    key.split(',').forEach((id) => {
      studentsApi
        .list({ advisor: id, limit: 1 }, { signal: controller.signal })
        .then((data) => setLoads((current) => ({ ...current, [id]: data?.total ?? 0 })))
        .catch(() => {});
    });
    return () => controller.abort();
  }, [key, reloadKey]);
  return [loads, setLoads];
}

export const studentsText = (n) => (n == null ? '' : `${n} ${n === 1 ? 'student' : 'students'}`);
