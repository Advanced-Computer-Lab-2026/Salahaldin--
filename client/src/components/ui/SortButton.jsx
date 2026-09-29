export default function SortButton({ label, active, direction, onClick }) {
  const icon = !active ? 'list' : direction === 'asc' ? 'up' : 'dn';
  return (
    <button type="button" className="sort" onClick={onClick} aria-label={`Sort by ${label.toLowerCase()}`}>
      {label}
      <i className={`ic ic-${icon}`} aria-hidden="true" />
    </button>
  );
}