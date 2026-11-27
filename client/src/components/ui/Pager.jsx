import { useEffect, useMemo, useState } from 'react';

export const PAGE_SIZE = 10;
export const FOLD_PAGE_SIZE = 5;

export function evenSize(size, total) {
  const pages = Math.max(1, Math.ceil(total / size));
  return Math.max(1, Math.ceil(total / pages));
}

export function pageInfo(page, size, total) {
  const per = evenSize(size, total);
  const pages = Math.max(1, Math.ceil(total / per));
  const now = Math.min(Math.max(1, page), pages);
  return { page: now, pages, size: per, total, from: total ? (now - 1) * per + 1 : 0, to: Math.min(now * per, total) };
}

export function usePaged(rows, size = PAGE_SIZE, resetKey = '') {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [resetKey]);
  const info = pageInfo(page, size, rows.length);
  const shown = useMemo(() => rows.slice((info.page - 1) * info.size, info.page * info.size), [rows, info.page, info.size]);
  return { ...info, rows: shown, setPage };
}

export function rangeText(paged, noun) {
  if (paged.pages <= 1) return `${paged.total} ${noun}`;
  return `${paged.from}–${paged.to} of ${paged.total} ${noun}`;
}

export default function Pager({ paged, label = 'Pages', disabled = false, range }) {
  if (!paged || paged.pages <= 1) return null;
  return (
    <nav className="pager" aria-label={label}>
      {range && <span className="pager-r">{range}</span>}
      <button
        type="button"
        className="btn sm pager-b"
        aria-label="Previous page"
        disabled={disabled || paged.page <= 1}
        onClick={() => paged.setPage(paged.page - 1)}
      >
        ◀
      </button>
      <span className="pager-n" aria-live="polite">
        {paged.page} / {paged.pages}
      </span>
      <button
        type="button"
        className="btn sm pager-b"
        aria-label="Next page"
        disabled={disabled || paged.page >= paged.pages}
        onClick={() => paged.setPage(paged.page + 1)}
      >
        ▶
      </button>
    </nav>
  );
}
