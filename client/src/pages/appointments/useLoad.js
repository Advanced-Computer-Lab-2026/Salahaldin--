import { useCallback, useEffect, useState } from 'react';
import { cleanMessage } from '../../utils/cleanMessage.js';

// Loads once, again on reload(), and keeps the last data on screen while a reload runs (status 'ready').
export function useLoad(load, deps = [], enabled = true) {
  const [state, setState] = useState({ status: enabled ? 'loading' : 'idle', data: null, error: '' });
  const [key, setKey] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'idle', data: null, error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'loading', error: '' }));
    load(controller.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setState({ status: 'error', data: null, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [...deps, key, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => setKey((k) => k + 1), []);
  return { ...state, reload };
}
