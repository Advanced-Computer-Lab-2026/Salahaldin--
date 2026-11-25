import { useEffect, useId, useRef, useState } from 'react';

export function optionText(options, value) {
  const hit = (options || []).find((o) => String(o.value) === String(value));
  return hit ? hit.label : value;
}

export default function Dropdown({ id, label, labelledBy, value = '', options = [], onChange, anyLabel = 'Any', prefix = false, disabled = false, className = '' }) {
  const autoId = useId();
  const baseId = id || autoId;
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const set = value !== '' && value != null;
  const items = anyLabel ? [{ value: '', label: anyLabel }, ...options] : options;
  const shown = set ? optionText(options, value) : anyLabel || 'Pick one';
  const text = prefix ? `${label}: ${shown}` : shown;

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    const picked = listRef.current?.querySelector('button.on') || listRef.current?.querySelector('button');
    picked?.focus();
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const pick = (next) => {
    onChange(next);
    close();
  };

  const onListKey = (event) => {
    const buttons = [...(listRef.current?.querySelectorAll('button') || [])];
    const at = buttons.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      buttons[Math.min(buttons.length - 1, at + 1)]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      buttons[Math.max(0, at - 1)]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  let lastGroup = null;
  return (
    <div className={`ddw ${className}`.trim()} ref={wrapRef}>
      <button
        type="button"
        id={baseId}
        ref={buttonRef}
        className={`dd ${set ? 'set' : ''}`.trim()}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={labelledBy ? undefined : prefix ? text : `${label}: ${shown}`}
        aria-labelledby={labelledBy ? `${labelledBy} ${baseId}` : undefined}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span>{text}</span>
      </button>
      {open && (
        <ul className="ddm" role="listbox" aria-label={label} ref={listRef} onKeyDown={onListKey}>
          {items.map((option) => {
            const on = String(option.value) === String(value ?? '');
            const heading = option.group && option.group !== lastGroup ? option.group : null;
            lastGroup = option.group || lastGroup;
            return [
              heading && (
                <li key={`g-${heading}`} className="grp" role="presentation">
                  {heading}
                </li>
              ),
              <li key={`o-${option.value}`} role="presentation">
                <button type="button" role="option" aria-selected={on} className={on ? 'on' : undefined} onClick={() => pick(option.value)}>
                  {option.label}
                </button>
              </li>
            ];
          })}
        </ul>
      )}
    </div>
  );
}
