export default function SortButton({ label, active, direction, onClick, className }) {
  const icon = !active ? 'list' : direction === 'asc' ? 'up' : 'dn';
  return (
    <button type="button" className={`sort ${className || ''}`.trim()} onClick={onClick} aria-label={`Sort by ${label.toLowerCase()}`}>
      {label}
      <i className={`ic ic-${icon}`} aria-hidden="true" />
    </button>
  );
}