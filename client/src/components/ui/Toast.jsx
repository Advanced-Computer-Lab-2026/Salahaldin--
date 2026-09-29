import { useEffect } from 'react';

export default function Toast({ message, onClose, duration = 5000 }) {
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [message, onClose, duration]);

  if (!message) return null;

  return (
    <div className="toast win" role="status">
      <div className="win-b row" style={{ gap: 12 }}>
        <i className="ic ic-check lg" style={{ color: 'var(--green)' }} aria-hidden="true" />
        <span>{message}</span>
        <button type="button" className="btn sm" onClick={onClose} aria-label="Dismiss message">
          <i className="ic ic-x" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}