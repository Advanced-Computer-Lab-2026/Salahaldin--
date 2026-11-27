import ListPager from '../ui/ListPager.jsx';

/*
 * Section 3 pager, drawn as the shared list footer (components/ui/ListPager) so every list pages the same way:
 * "Show 5 10 25 50 · 1–10 of 76 · Prev 1 2 … 8 Next". Same props as before.
 */
export default function Pager({ total, page, per, onPage, onPer }) {
  if (!total) return null;
  const pageCount = Math.max(1, Math.ceil(total / per));
  const cur = Math.min(Math.max(1, page), pageCount);
  const from = (cur - 1) * per + 1;
  const pager = {
    page: cur,
    pageCount,
    pageSize: per,
    total,
    from,
    to: Math.min(total, cur * per),
    setPage: onPage,
    setPageSize: onPer
  };
  return (
    <div className="lp-foot">
      <ListPager pager={pager} />
    </div>
  );
}
