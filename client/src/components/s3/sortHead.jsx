import { useState } from 'react';

/*
 * Column sorting for section 3 tables built by hand (terms, offerings, staff): the same header look as the
 * course catalogue and SortTable — the label, plus ↑ / ↓ on the sorted column.
 */
export function useSort(initialKey, initialDir = 'asc', descFirst = []) {
  const [sort, setSort] = useState({ sortBy: initialKey, sortDir: initialDir });
  const onSort = (key) =>
    setSort((cur) => (cur.sortBy === key ? { sortBy: key, sortDir: cur.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: key, sortDir: descFirst.includes(key) ? 'desc' : 'asc' }));
  // pickers: { key: (row) => comparable value }
  const sortRows = (rows, pickers) => {
    const pick = pickers[sort.sortBy];
    if (!pick) return rows;
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = pick(a);
      const y = pick(b);
      return x > y ? factor : x < y ? -factor : 0;
    });
  };
  return { sort, onSort, sortRows };
}

export function SortHead({ label, sortKey, sort, onSort }) {
  const on = sort.sortBy === sortKey;
  const asc = sort.sortDir !== 'desc';
  return (
    <button type="button" data-sort aria-label={`Sort by ${label.toLowerCase()}${on ? (asc ? ', ascending' : ', descending') : ''}`} onClick={() => onSort(sortKey)}>
      {label}
      {on && <i className={`ic ic-${asc ? 'up' : 'dn'}`} aria-hidden="true" />}
    </button>
  );
}
