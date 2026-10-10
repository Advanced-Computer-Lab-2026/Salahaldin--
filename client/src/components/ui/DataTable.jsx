import SortButton from './SortButton.jsx';

/*
 * Shared list table (THEME.md 7.9). Header and rows share one gridTemplateColumns.
 *
 * <DataTable
 *   label="Academic terms"
 *   columns={[
 *     { key: 'name', header: 'Term', width: 'minmax(0,1fr)', sortKey: 'year' },
 *     { key: 'start', header: 'Starts', width: '160px', render: (t) => formatDate(t.termStart) }
 *   ]}
 *   rows={terms}
 *   getRowKey={(t) => t._id}
 *   onRowClick={(t) => open(t)}           // optional: whole row becomes a button
 *   getRowLabel={(t) => `Open ${t.name}`} // screen-reader name for clickable rows
 *   selectedKey={selectedId}
 *   sort={{ sortBy: 'year', sortDir: 'asc' }} onSort={(key) => toggleSort(key)}
 *   loading={status === 'loading'}
 *   emptyTitle="No terms" emptyMessage="Create the first term to get started."
 * />
 */
export default function DataTable({
  label,
  columns,
  rows = [],
  getRowKey = (row) => row.id ?? row._id,
  onRowClick,
  getRowLabel,
  onRowPick,
  isRowSelected,
  selectedKey,
  sort,
  onSort,
  loading = false,
  emptyTitle = 'No matches',
  emptyMessage = 'Try clearing a filter.',
  className = ''
}) {
  const template = columns.map((col) => col.width || 'minmax(0,1fr)').join(' ');

  return (
    <div className={`tbl ${className}`.trim()} role="group" aria-label={label} aria-busy={loading}>
      <div className="th" style={{ gridTemplateColumns: template }}>
        {columns.map((col) =>
          col.sortKey && onSort ? (
            <SortButton
              key={col.key}
              label={col.header}
              active={sort?.sortBy === col.sortKey}
              direction={sort?.sortDir}
              onClick={() => onSort(col.sortKey)}
            />
          ) : (
            <span key={col.key}>{col.header}</span>
          )
        )}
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
        const cells = columns.map((col) => <span key={col.key}>{col.render ? col.render(row) : row[col.key]}</span>);
        const rowClass = `tr ${selected ? 'sel' : ''}`.trim();

        return onRowClick ? (
          <button
            key={key}
            type="button"
            className={rowClass}
            style={{ gridTemplateColumns: template }}
            onClick={() => onRowClick(row)}
            aria-pressed={selected}
            aria-label={getRowLabel?.(row)}
          >
            {cells}
          </button>
        ) : (
          <div
            key={key}
            className={rowClass}
            style={{ gridTemplateColumns: template, ...(onRowPick ? { cursor: 'pointer' } : {}) }}
            onClick={
              onRowPick
                ? (event) => {
                    if (!event.target.closest('a, button, input, label, select, textarea')) onRowPick(row);
                  }
                : undefined
            }
          >
            {cells}
          </div>
        );
      })}

      {!loading && rows.length === 0 && (
        <div className="empty">
          <b className="px">{emptyTitle}</b>
          <br />
          {emptyMessage}
        </div>
      )}
    </div>
  );
}