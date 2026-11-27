import { useId, useState } from 'react';

function pageList(cur, total) {
  const set = [1, total, cur - 1, cur, cur + 1];
  if (cur <= 3) set.push(2, 3, 4);
  if (cur >= total - 2) set.push(total - 1, total - 2, total - 3);
  const pages = [...new Set(set.filter((p) => p >= 1 && p <= total))].sort((a, b) => a - b);
  const out = [];
  pages.forEach((p, i) => {
    if (i && p - pages[i - 1] > 1) out.push(`gap-${p}`);
    out.push(p);
  });
  return out;
}

/* Retro pager: Back · numbers with … · Next · Page [ ] Go, then "1–10 of 76" and rows per page. */
export default function Pager({ total, page, per, onPage, onPer, perOptions = [10, 25, 50] }) {
  const uid = useId();
  const pages = Math.max(1, Math.ceil(total / per));
  const cur = Math.min(page, pages);
  const [go, setGo] = useState('');
  const [goErr, setGoErr] = useState('');
  if (!total) return null;
  const from = (cur - 1) * per + 1;
  const to = Math.min(total, cur * per);
  const submit = (e) => {
    e.preventDefault();
    const v = (go || String(cur)).trim();
    const n = Number(v);
    if (!/^\d+$/.test(v) || n < 1 || n > pages) {
      setGoErr(`Enter a page from 1 to ${pages}.`);
      return;
    }
    setGoErr('');
    setGo('');
    onPage(n);
  };
  return (
    <nav className="pager" aria-label="Pages">
      <div className="pg-row">
        <button type="button" className="btn sm" disabled={cur === 1} onClick={() => onPage(cur - 1)}>
          <i className="ic ic-left" aria-hidden="true" />
          Back
        </button>
        <span className="pg-nums">
          {pageList(cur, pages).map((p) =>
            typeof p === 'string' ? (
              <span key={p} className="pg-gap" aria-hidden="true">
                …
              </span>
            ) : (
              <button key={p} type="button" className={`pg${p === cur ? ' on' : ''}`} aria-current={p === cur ? 'page' : undefined} aria-label={`Page ${p}`} onClick={() => onPage(p)}>
                {p}
              </button>
            )
          )}
        </span>
        <span className="pg-ph" aria-hidden="true">
          {cur} of {pages}
        </span>
        <button type="button" className="btn sm" disabled={cur === pages} onClick={() => onPage(cur + 1)}>
          Next
          <i className="ic ic-fwd" aria-hidden="true" />
        </button>
        <form className="pg-go" noValidate onSubmit={submit}>
          <label htmlFor={`${uid}-go`}>Page</label>
          <input id={`${uid}-go`} type="text" inputMode="numeric" maxLength={3} value={go} placeholder={String(cur)} aria-describedby={`${uid}-err`} onChange={(e) => setGo(e.target.value.replace(/\D/g, ''))} />
          <button type="submit" className="btn sm">
            Go
          </button>
        </form>
      </div>
      <div className="pg-row pg-info">
        <span className="pg-of" aria-live="polite">
          {from}–{to} of {total}
        </span>
        <span id={`${uid}-err`}>
          {goErr && (
            <span className="msg-err">
              <i className="ic ic-warn" aria-hidden="true" />
              {goErr}
            </span>
          )}
        </span>
        <span className="sp" />
        <label className="pg-per" htmlFor={`${uid}-per`}>
          Rows per page
        </label>
        <select id={`${uid}-per`} className="pg-sel" value={per} onChange={(e) => onPer(Number(e.target.value))}>
          {perOptions.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
    </nav>
  );
}
