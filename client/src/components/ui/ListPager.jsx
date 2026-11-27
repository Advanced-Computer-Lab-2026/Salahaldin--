import { useEffect, useState } from 'react';
import './ListPager.css';

/*
 * The one list footer every list uses (first built for Advising students):
 * "Show 5 10 25 50 · 1–5 of 26 ·  ‹ Prev 1 2 … 6 Next ›".
 *
 * Lists filtered in the browser: const { pageRows, pager } = usePagedRows(rows, { id, resetKey });
 * Lists paged by the server: build the pager with serverPager({...}).
 * Then render <ListPager pager={pager} /> in the list's footer (Window's `footer`, or under the table).
 */

export const PAGE_SIZES = [5, 10, 25, 50];
const DEFAULT_SIZE = 10;
const keyOf = (id) => `campusos.${id}.pageSize`;

export function readPageSize(id, fallback = DEFAULT_SIZE) {
  try {
    const saved = Number(localStorage.getItem(keyOf(id)));
    return PAGE_SIZES.includes(saved) ? saved : fallback;
  } catch {
    return fallback;
  }
}

export function savePageSize(id, size) {
  try {
    localStorage.setItem(keyOf(id), String(size));
  } catch {
    // storage blocked: the choice just lasts until the page reloads
  }
}

// 1 … 4 5 6 … 12: the first, the last and the pages around the current one.
export function pageNumbers(current, count) {
  const wanted = new Set([1, count, current - 1, current, current + 1]);
  const list = [];
  for (let n = 1; n <= count; n += 1) {
    if (wanted.has(n)) list.push(n);
    else if (list[list.length - 1] !== '…') list.push('…');
  }
  return list;
}

// Paging for a list that is already filtered and sorted in the browser.
// `resetKey`: anything that should send the list back to page 1 when it changes (filters, search, sort).
export function usePagedRows(rows, { id, resetKey = '', defaultSize = DEFAULT_SIZE } = {}) {
  const [pageSize, setPageSizeState] = useState(() => readPageSize(id, defaultSize));
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [resetKey, pageSize]);
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pageCount);
  const first = (current - 1) * pageSize;
  const pageRows = rows.slice(first, first + pageSize);
  const setPageSize = (size) => {
    setPageSizeState(size);
    savePageSize(id, size);
  };
  return {
    pageRows,
    pager: { page: current, pageCount, pageSize, total, from: total ? first + 1 : 0, to: first + pageRows.length, setPage, setPageSize }
  };
}

// Paging the server does (it gets page and limit, and says how many there are in all).
export function serverPager({ page, pageSize, total, shown, setPage, setPageSize }) {
  const pageCount = Math.max(1, Math.ceil((total || 0) / pageSize));
  const first = (page - 1) * pageSize;
  return { page, pageCount, pageSize, total: total || 0, from: total ? first + 1 : 0, to: first + (shown ?? 0), setPage, setPageSize };
}

export default function ListPager({ pager, label = 'Pages' }) {
  if (!pager || pager.total === 0) return null;
  const { page, pageCount, pageSize, total, from, to, setPage, setPageSize } = pager;
  return (
    <div className="lp">
      <span className="lp-show px">Show</span>
      <div className="seg lp-size" role="group" aria-label="Rows per page">
        {PAGE_SIZES.map((size) => (
          <button key={size} type="button" className={size === pageSize ? 'on' : undefined} aria-pressed={size === pageSize} onClick={() => setPageSize(size)}>
            {size}
          </button>
        ))}
      </div>
      <span className="lp-range">
        {from}–{to} of {total}
      </span>
      <span className="sp" />
      {pageCount > 1 && (
        <nav className="lp-pager" aria-label={label}>
          <button type="button" className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">
            <i className="ic ic-left" aria-hidden="true" />
            Prev
          </button>
          {pageNumbers(page, pageCount).map((n, i) =>
            n === '…' ? (
              <span key={`gap-${i}`} className="lp-gap" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                className={`btn sm lp-num${n === page ? ' on' : ''}`}
                aria-current={n === page ? 'page' : undefined}
                aria-label={`Page ${n}`}
                onClick={() => setPage(n)}
              >
                {n}
              </button>
            )
          )}
          <button type="button" className="btn sm" disabled={page >= pageCount} onClick={() => setPage(page + 1)} aria-label="Next page">
            Next
            <i className="ic ic-left lp-flip" aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
