import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from '../components/ui/Modal.jsx';

export function useUnsavedChanges(value, what = 'this form') {
  const snapshot = JSON.stringify(value);
  const latest = useRef(snapshot);
  latest.current = snapshot;
  const [baseline, setBaseline] = useState(null);
  const [pending, setPending] = useState(null);

  const dirty = baseline !== null && snapshot !== baseline;

  const markStart = useCallback(() => {
    setBaseline((prev) => (prev === null ? latest.current : prev));
  }, []);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const guard = useCallback(
    (leave) => {
      if (dirty) setPending(() => leave);
      else leave();
    },
    [dirty]
  );

  const guardLink = (leave) => (event) => {
    if (!dirty) return;
    event.preventDefault();
    setPending(() => leave);
  };

  const discard = () => {
    const leave = pending;
    setPending(null);
    setBaseline(null);
    leave?.();
  };

  const dialog = pending ? (
    <Modal title="Discard changes?" icon="warn" onClose={() => setPending(null)}>
      <p style={{ margin: 0 }}>Your changes to {what} are not saved. If you leave now, they are lost.</p>
      <div className="row">
        <button type="button" className="btn" onClick={() => setPending(null)} data-autofocus>
          Keep editing
        </button>
        <span className="sp" />
        <button type="button" className="btn dan" onClick={discard}>
          <i className="ic ic-x" aria-hidden="true" />
          Discard changes
        </button>
      </div>
    </Modal>
  ) : null;

  return {
    dirty,
    guard,
    guardLink,
    dialog,
    formProps: { onFocusCapture: markStart, onPointerDownCapture: markStart }
  };
}