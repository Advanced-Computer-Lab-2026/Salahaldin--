import { Link } from 'react-router-dom';
import SortButton from './SortButton.jsx';
import EmptyState from './EmptyState.jsx';

const GO_WIDTH = '40px';

function Go() {
  return (
    <span className="go" aria-hidden="true">
      <i className="ic ic-up" />
    </span>
  );
}

export default function DataTable({
  label,
  columns,
  rows = [],
  getRowKey = (row) => row.id ?? row._id,
  onRowClick,
  getRowHref,
  getRowLabel,
  onRowPick,
  pickOpens = false,
  isRowSelected,
  isRowOff,
  selectedKey,
  sort,
  onSort,
  totals,
  loading = false,
  emptyTitle = 'No matches',
  emptyMessage = 'Try clearing a filter.',
  emptyFloppy = false,
  emptyAction = null,
  className = ''
}) {
  const opens = Boolean(onRowClick || getRowHref || (onRowPick && pickOpens));
  const widths = columns.map((col) => col.width || 'minmax(0,1fr)');
  const template = (opens ? [...widths, GO_WIDTH] : widths).join(' ');
  const cellClass = (col) => (col.align === 'right' ? 'num' : col.align === 'center' ? 'mid' : undefined);

  return (
    <div className={`tbl dt ${className}`.trim()} role="group" aria-label={label} aria-busy={loading}>
      <div className="th" style={{ gridTemplateColumns: template }}>
        {columns.map((col) =>
          col.sortKey && onSort ? (
            <SortButton
              key={col.key}
              label={col.header}
              active={sort?.sortBy === col.sortKey}
              direction={sort?.sortDir}
              onClick={() => onSort(col.sortKey)}
              className={cellClass(col)}
            />
          ) : (
            <span key={col.key} className={cellClass(col)}>
              {col.header}
            </span>
          )
        )}
        {opens && <span aria-hidden="true" />}
      </div>

      {loading && rows.length === 0 && (
        <div className="empty" role="status">
          <p className="px">
            Loading
            <span className="cur" />
          </p>
        </div>
      )}

      {rows.map((row) => {
        const key = getRowKey(row);
        const selected = (selectedKey !== undefined && key === selectedKey) || Boolean(isRowSelected?.(row));
        const cells = columns.map((col) => (
          <span key={col.key} className={[cellClass(col), col.phone === 'line' && 'pl'].filter(Boolean).join(' ') || undefined}>
            {col.phonePrefix && <span className="ph-only">{col.phonePrefix} </span>}
            {col.render ? col.render(row) : row[col.key]}
          </span>
        ));
        const rowClass = ['tr', selected && 'sel', isRowOff?.(row) && 'offrow', onRowPick && 'lk'].filter(Boolean).join(' ');
        const style = { gridTemplateColumns: template };
        const href = getRowHref?.(row);

        if (href) {
          return (
            <Link key={key} className={rowClass} style={style} to={href} aria-label={getRowLabel?.(row)} aria-current={selected ? 'true' : undefined}>
              {cells}
              <Go />
            </Link>
          );
        }
        if (onRowClick) {
          return (
            <button
              key={key}
              type="button"
              className={rowClass}
              style={style}
              onClick={() => onRowClick(row)}
              aria-pressed={selected}
              aria-label={getRowLabel?.(row)}
            >
              {cells}
              <Go />
            </button>
          );
        }
        return (
          <div
            key={key}
            className={rowClass}
            style={style}
            onClick={
              onRowPick
                ? (event) => {
                    if (!event.target.closest('a, button, input, label, select, textarea')) onRowPick(row);
                  }
                : undefined
            }
          >
            {cells}
            {onRowPick && pickOpens && <Go />}
          </div>
        );
      })}

      {totals && rows.length > 0 && (
        <div className="tr totr" style={{ gridTemplateColumns: template }}>
          {columns.map((col) => (
            <span key={col.key} className={cellClass(col)}>
              {totals[col.key] ?? ''}
            </span>
          ))}
          {opens && <span aria-hidden="true" />}
        </div>
      )}

      {!loading && rows.length === 0 && emptyFloppy && (
        <EmptyState title={emptyTitle} action={emptyAction}>
          {emptyMessage}
        </EmptyState>
      )}

      {!loading && rows.length === 0 && !emptyFloppy && (
        <div className="empty">
          <b className="px">{emptyTitle}</b>
          <br />
          {emptyMessage}
        </div>
      )}
    </div>
  );
}
