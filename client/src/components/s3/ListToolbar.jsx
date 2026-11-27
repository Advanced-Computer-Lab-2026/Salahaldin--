import { useEffect, useId, useRef, useState } from 'react';

/*
 * Section 3 list toolbar: a 🔍 button that opens a fuzzy search box (with an always-visible X),
 * a Filter button that opens a panel (children), and quick-view buttons with counts
 * (one dropdown on phones). Active filters are passed as chips, each with its own ×, plus Clear all.
 */
export default function ListToolbar({
  searchLabel,
  placeholder,
  query,
  onQuery,
  filterCount = 0,
  panel,
  views,
  view,
  onView,
  viewsLabel,
  chips = [],
  onClearChip,
  onClearAll,
  lead,
  right
}) {
  const uid = useId();
  const [searchOpen, setSearchOpen] = useState(Boolean(query));
  const [panelOpen, setPanelOpen] = useState(false);
  const inputRef = useRef(null);
  const searchBtnRef = useRef(null);
  const filterBtnRef = useRef(null);

  useEffect(() => {
    if (searchOpen) inputRef.current?.focus();
  }, [searchOpen]);

  const closeSearch = () => {
    onQuery('');
    setSearchOpen(false);
    setTimeout(() => searchBtnRef.current?.focus(), 0);
  };

  return (
    <>
      <div className="ltb" role="search" aria-label={searchLabel}>
        <div className="ltb-l">
          {lead}
          {searchOpen ? (
            <div className="ltb-q">
              <label className="vh" htmlFor={`${uid}-q`}>
                {searchLabel}
              </label>
              <input
                ref={inputRef}
                id={`${uid}-q`}
                type="text"
                placeholder={placeholder}
                autoComplete="off"
                spellCheck="false"
                value={query}
                onChange={(e) => onQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') closeSearch();
                }}
              />
              <button type="button" className="ltb-x" aria-label="Clear and close the search" onClick={closeSearch}>
                <i className="ic ic-x" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button ref={searchBtnRef} type="button" className="icon-btn" aria-expanded="false" aria-label={searchLabel} onClick={() => setSearchOpen(true)}>
              <i className="ic ic-search" aria-hidden="true" />
            </button>
          )}
          {panel && (
            <button ref={filterBtnRef} type="button" className="btn" aria-expanded={panelOpen} aria-controls={`${uid}-panel`} onClick={() => setPanelOpen((o) => !o)}>
              <i className="ic ic-filter" aria-hidden="true" />
              Filter
              {filterCount > 0 && <span aria-label={`${filterCount} active`}> {filterCount}</span>}
            </button>
          )}
        </div>
        {right}
        {views && (
          <div className="qwrap">
            <div className="qseg" role="group" aria-label={viewsLabel}>
              {views.map((v) => (
                <button key={v.value} type="button" className={view === v.value ? 'on' : undefined} aria-pressed={view === v.value} onClick={() => onView(v.value)}>
                  {v.label} <span className="qn">{v.count}</span>
                </button>
              ))}
            </div>
            <label className="vh" htmlFor={`${uid}-qs`}>
              {viewsLabel}
            </label>
            <select id={`${uid}-qs`} className="qsel-ph" value={view} onChange={(e) => onView(e.target.value)}>
              {views.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.label} ({v.count})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {panel && panelOpen && (
        <div className="fpan" id={`${uid}-panel`}>
          {panel}
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPanelOpen(false);
              filterBtnRef.current?.focus();
            }}
          >
            Done
          </button>
        </div>
      )}
      {chips.length > 0 && (
        <div className="chips" aria-label="Active filters">
          {chips.map((c) => (
            <span className="chipx" key={c.key}>
              {c.label}
              <button type="button" aria-label={`Remove ${c.label}`} onClick={() => onClearChip(c.key)}>
                ×
              </button>
            </span>
          ))}
          <button type="button" className="btn sm" onClick={onClearAll}>
            Clear all
          </button>
        </div>
      )}
    </>
  );
}

/* Subject toggle buttons for the Filter panel. */
export function SubjectButtons({ subjects, selected, counts, onToggle }) {
  return (
    <fieldset className="subj">
      <legend>Subject</legend>
      <div className="subj-list">
        {subjects.map(([key, label]) => {
          const on = selected.includes(key);
          return (
            <button key={key} type="button" className={`subj-b${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onToggle(key)}>
              {label} <span className="qn">{counts[key] || 0}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
