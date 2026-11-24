import { useEffect } from 'react';

export default function Toast({ message, onClose, duration = 4200 }) {
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [message, onClose, duration]);

  if (!message) return null;

  return (
    <div className="toast2" role="status" key={message}>
      <span className="t-disk" aria-hidden="true">
        <i />
      </span>
      <span className="t-msg">{message}</span>
      <button type="button" className="tg" aria-label="Dismiss message" onClick={onClose}>
        ×
      </button>
    </div>
  );
}
