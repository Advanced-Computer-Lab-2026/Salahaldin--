import { useCallback, useEffect, useState } from 'react';
import { isNotReady } from '../../services/instructor.js';
import { cleanMessage } from '../../utils/cleanMessage.js';

export function useLoad(load, deps, enabled = true) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '', code: 0 });
  const [key, setKey] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'loading', error: '', code: 0 }));
    load(controller.signal)
      .then((data) => setState({ status: 'ready', data, error: '', code: 0 }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setState({ status: isNotReady(err) ? 'notready' : 'error', data: null, error: cleanMessage(err.message), code: err.status || 0 });
      });
    return () => controller.abort();
  }, [...deps, key, enabled]);

  const reload = useCallback(() => setKey((k) => k + 1), []);
  return { ...state, reload };
}
