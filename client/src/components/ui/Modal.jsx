import { useEffect, useId, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function Modal({ title, icon, onClose, busy = false, className = '', children }) {
  const titleId = useId();
  const boxRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    return () => {
      if (previous instanceof HTMLElement && document.contains(previous)) previous.focus();
    };
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (busy || !box || box.contains(document.activeElement)) return;
    const first = box.querySelector('[data-autofocus]:not([disabled])') || box;
    first.focus();
  }, [busy]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (!busy) onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const box = boxRef.current;
      const items = box ? [...box.querySelectorAll(FOCUSABLE)] : [];
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === box)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !box.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const closeFromBackdrop = (event) => {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    if (!busy) onClose();
  };

  return (
    <div className="back" onMouseDown={closeFromBackdrop}>
      <div
        ref={boxRef}
        tabIndex={-1}
        className={`modal win ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="win-t">
          <span className="t" id={titleId}>
            {icon && <i className={`ic ic-${icon}`} aria-hidden="true" />}
            {title}
          </span>
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={onClose} disabled={busy} aria-label="Close">
            <i className="ic ic-x" aria-hidden="true" />
          </button>
        </div>
        <div className="win-b col" style={{ gap: 18, padding: 22 }}>
          {children}
        </div>
      </div>
    </div>
  );
}