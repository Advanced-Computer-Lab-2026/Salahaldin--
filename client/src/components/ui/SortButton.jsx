export default function SortButton({ label, active, direction, onClick, className }) {
  const arrow = !active ? '▲▼' : direction === 'asc' ? '▲' : '▼';
  return (
    <button type="button" className={['sort', active && 'on', className].filter(Boolean).join(' ')} onClick={onClick} aria-label={`Sort by ${label.toLowerCase()}`}>
      {label}
      <span className="ar" aria-hidden="true">
        {arrow}
      </span>
    </button>
  );
}
