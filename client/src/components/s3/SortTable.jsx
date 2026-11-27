import { Link } from 'react-router-dom';
import EmptyState from '../ui/EmptyState.jsx';
import './s3.css';
import './SortTable.css';
import './lists.css';

/*
 * The section 3 table (the admin lists' look: .tbl.tt, sort buttons with an arrow, a › box on rows that open),
 * with DataTable's props so a DataTable can be swapped for it. Must sit inside a `.s3` element.
 * columns: [{ key, header, width, sortKey, render, align }]; sort: { sortBy, sortDir }; onSort(sortKey).
 */
export default function SortTable({
  label,
  columns,
  rows = [],
  getRowKey = (row) => row.id ?? row._id,
  getRowHref,
  onRowClick,
  onRowPick,
  getRowLabel,
  isRowOff,
  selectedKey,
  sort,
  onSort,
  loading = false,
  emptyTitle = 'No matches',
  emptyMessage = 'Try clearing a filter.',
  emptyFloppy = false,
  emptyAction = null,
  className = ''
}) {
  const opens = Boolean(getRowHref || onRowClick || onRowPick);
  const cols = [...columns.map((c) => c.width || 'minmax(0,1fr)'), ...(opens ? ['36px'] : [])].join(' ');
  const align = (c) => (c.align === 'right' ? 'st-r' : c.align === 'center' ? 'st-c' : undefined);

  const head = (c) => {
    if (!c.sortKey || !onSort) return <span key={c.key} className={align(c)}>{c.header}</span>;
    const on = sort?.sortBy === c.sortKey;
    const asc = sort?.sortDir !== 'desc';
    return (
      <span key={c.key} className={align(c)}>
        <button
          type="button"
          data-sort
          aria-label={`Sort by ${String(c.header).toLowerCase()}${on ? (asc ? ', ascending' : ', descending') : ''}`}
          onClick={() => onSort(c.sortKey)}
        >
          {c.header}
          {on && <i className={`ic ic-${asc ? 'up' : 'dn'}`} aria-hidden="true" />}
        </button>
      </span>
    );
  };

  return (
    <div className={`tbl tt stbl ${className}`.trim()} style={{ '--cols': cols }} role="group" aria-label={label} aria-busy={loading}>
      <div className="th" role="row">
        {columns.map(head)}
        {opens && <span />}
      </div>
      {loading && rows.length === 0 && (
        <p className="cap" role="status">
          <span>Loading…</span>
        </p>
      )}
      <div className="tt-body">
        {rows.map((row) => {
          const key = getRowKey(row);
          const cls = ['tr', isRowOff?.(row) && 'st-off', selectedKey !== undefined && key === selectedKey && 'is-cur'].filter(Boolean).join(' ');
          const cells = columns.map((c) => (
            <div key={c.key} className={align(c)}>
              {c.render ? c.render(row) : row[c.key]}
            </div>
          ));
          const go = (
            <span className="gobox" aria-hidden="true">
              ›
            </span>
          );
          const href = getRowHref?.(row);
          if (href) {
            return (
              <Link key={key} className={cls} to={href} aria-label={getRowLabel?.(row)}>
                {cells}
                {go}
              </Link>
            );
          }
          if (onRowClick) {
            return (
              <button key={key} type="button" className={`${cls} st-btn`} onClick={() => onRowClick(row)} aria-label={getRowLabel?.(row)}>
                {cells}
                {go}
              </button>
            );
          }
          if (onRowPick) {
            // A row with its own buttons inside: clicking anywhere else on it opens it.
            const pick = (event) => {
              if (!event.target.closest('a, button, input, label, select, textarea')) onRowPick(row);
            };
            return (
              <div
                key={key}
                className={`${cls} st-pick`}
                role="link"
                tabIndex={0}
                aria-label={getRowLabel?.(row)}
                onClick={pick}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && event.target === event.currentTarget) onRowPick(row);
                }}
              >
                {cells}
                {go}
              </div>
            );
          }
          return (
            <div key={key} className={cls}>
              {cells}
            </div>
          );
        })}
      </div>
      {!loading && rows.length === 0 && emptyFloppy && (
        <EmptyState title={emptyTitle} action={emptyAction}>
          {emptyMessage}
        </EmptyState>
      )}
      {!loading && rows.length === 0 && !emptyFloppy && (
        <div className="st-empty">
          <b>{emptyTitle}</b>
          <span>{emptyMessage}</span>
        </div>
      )}
    </div>
  );
}
