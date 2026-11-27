import { useId, useState } from 'react';
import Dropdown, { optionText } from './Dropdown.jsx';
import { formatDate } from '../../utils/formatDate.js';

const HIDE_KEY = 'campusos-folds.filters';

function readHidden(id) {
  try {
    const saved = JSON.parse(localStorage.getItem(HIDE_KEY)) || {};
    return Boolean(saved[id]);
  } catch {
    return false;
  }
}

function saveHidden(id, hidden) {
  try {
    const saved = JSON.parse(localStorage.getItem(HIDE_KEY)) || {};
    if (hidden) saved[id] = true;
    else delete saved[id];
    localStorage.setItem(HIDE_KEY, JSON.stringify(saved));
  } catch {
    return;
  }
}

const isSet = (value) => value !== '' && value != null && value !== false;

function chipText(filter) {
  if (filter.chip) return filter.chip(filter.value);
  if (filter.type === 'date') return formatDate(filter.value);
  if (filter.type === 'check') return '';
  return optionText(filter.options, filter.value);
}

function FilterControl({ filter, inline, baseId }) {
  const fieldId = `${baseId}-${filter.key}`;
  if (filter.type === 'date' || filter.type === 'text' || filter.type === 'number') {
    return (
      <div className={`field ${isSet(filter.value) ? 'set' : ''}`.trim()}>
        <label htmlFor={fieldId}>{filter.label}</label>
        <input
          id={fieldId}
          type={filter.type}
          value={filter.value ?? ''}
          min={filter.min}
          max={filter.max}
          placeholder={filter.placeholder}
          onChange={(event) => filter.onChange(event.target.value)}
        />
      </div>
    );
  }
  if (inline) {
    return (
      <Dropdown
        id={fieldId}
        label={filter.label}
        value={filter.value}
        options={filter.options}
        onChange={filter.onChange}
        anyLabel={filter.anyLabel ?? 'Any'}
        prefix
      />
    );
  }
  return (
    <div className="field">
      <label id={`${fieldId}-l`}>{filter.label}</label>
      <Dropdown
        id={fieldId}
        label={filter.label}
        labelledBy={`${fieldId}-l`}
        value={filter.value}
        options={filter.options}
        onChange={filter.onChange}
        anyLabel={filter.anyLabel ?? 'Any'}
      />
    </div>
  );
}

export function QuickViews({ label, value, options, onChange, only }) {
  return (
    <>
      {only !== 'sel' && (
        <div className="qseg" role="group" aria-label={label}>
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={option.value === value ? 'on' : undefined}
              aria-pressed={option.value === value}
              onClick={() => onChange(option.value)}
            >
              {option.label}
              {option.count > 0 && <span className="c">{option.count}</span>}
            </button>
          ))}
        </div>
      )}
      {only !== 'seg' && (
        <select className="qsel" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.phone || option.label}
              {option.count > 0 ? ` (${option.count})` : ''}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

export function ResultCaption({ shown, total, noun, extra, loading, always }) {
  let text;
  if (loading) text = 'Loading…';
  else if (total != null && (always || total !== shown)) text = `${shown} of ${total} ${noun}`;
  else text = `${shown} ${noun}`;
  return (
    <div className="rescap" aria-live="polite">
      <b>{text}</b>
      {extra && <span className="mut">{extra}</span>}
    </div>
  );
}

// compact: the search bar and filters are always shown (no Show/Hide filters button), and
// More filters opens as one slim row of "Label: value" dropdowns instead of a labelled grid.
export default function FilterBar({
  id,
  search,
  lead,
  filters = [],
  extraChips = [],
  views,
  onClearAll,
  matchText,
  inlineCount = 2,
  hideable = true,
  compact = false,
  className = '',
  children
}) {
  const baseId = useId();
  const [hiddenSaved, setHidden] = useState(() => readHidden(id));
  const [panel, setPanel] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const panelId = `${baseId}-more`;

  const explicitInline = filters.some((f) => f.inline);
  const inlineAll = explicitInline ? filters.filter((f) => f.inline) : filters.slice(0, inlineCount);
  // Compact lists all look the same: two filters on the bar, the rest behind More filters.
  const inline = compact ? inlineAll.slice(0, 2) : inlineAll;
  const more = filters.filter((f) => !inline.includes(f));
  const active = filters.filter((f) => isSet(f.value));
  const moreSet = more.filter((f) => isSet(f.value)).length;
  const searching = Boolean(search && search.value && search.value.trim());
  const anything = active.length > 0 || searching || extraChips.length > 0;
  const canHide = hideable && !compact && filters.length > 1;
  const hidden = canHide && hiddenSaved;

  const toggleHidden = () => {
    const next = !hidden;
    setHidden(next);
    setPanel(false);
    saveHidden(id, next);
  };

  return (
    <div className={['tbar', compact && 'tbar-compact', phoneOpen && 'ph-open', className].filter(Boolean).join(' ')}>
      {views && !views.head && <QuickViews {...views} only="seg" />}
      {(filters.length > 0 || search || views) && (
        <div className="fb-ph">
          {views && <QuickViews {...views} only="sel" />}
          {search && (
            <button
              type="button"
              className="btn sm"
              aria-label={search.label || 'Search'}
              aria-expanded={phoneOpen}
              onClick={() => setPhoneOpen((open) => !open)}
            >
              <i className="ic ic-search" aria-hidden="true" />
            </button>
          )}
          {filters.length > 0 && (
            <button type="button" className="btn sm" aria-expanded={phoneOpen} onClick={() => setPhoneOpen((open) => !open)}>
              Filters{active.length + extraChips.length ? ` (${active.length + extraChips.length})` : ''}
            </button>
          )}
        </div>
      )}
      {!hidden && (
        <div className="fb" role="search" aria-label={search?.label || 'Filter the list'}>
          {lead}
          {search && (
            <span className="srchw">
              <i className="ic ic-search" aria-hidden="true" />
              <input
                className="srchin"
                type="search"
                aria-label={search.label || search.placeholder}
                placeholder={search.placeholder}
                value={search.value}
                autoComplete="off"
                onChange={(event) => search.onChange(event.target.value)}
              />
            </span>
          )}
          {inline.map((filter) => (
            <FilterControl key={filter.key} filter={filter} inline baseId={baseId} />
          ))}
          {more.length > 0 && (
            <button type="button" className="btn sm" aria-expanded={panel} aria-controls={panelId} onClick={() => setPanel((p) => !p)}>
              More filters{moreSet > 0 ? ` (${moreSet})` : ''}
            </button>
          )}
          {children}
        </div>
      )}
      {!hidden && panel && more.length > 0 && compact && (
        <div className="fpanel-c" id={panelId} role="group" aria-label="More filters">
          {more.map((filter) => (
            <FilterControl key={filter.key} filter={filter} inline baseId={baseId} />
          ))}
          {matchText && <span className="mut">{matchText}</span>}
          <button type="button" className="btn sm" onClick={() => setPanel(false)}>
            Done
          </button>
        </div>
      )}
      {!hidden && panel && more.length > 0 && !compact && (
        <div className="fpanel" id={panelId} role="group" aria-label="More filters">
          <div className="fh">
            <b>More filters</b>
            <button type="button" className="tg" onClick={() => setPanel(false)}>
              × Close
            </button>
          </div>
          {more.map((filter) => (
            <FilterControl key={filter.key} filter={filter} baseId={baseId} />
          ))}
          <div className="ff">
            <span className="sp" />
            {matchText && <span className="mut">{matchText}</span>}
            <button type="button" className="btn" onClick={() => setPanel(false)}>
              Done
            </button>
          </div>
        </div>
      )}
      {(canHide || anything) && (
        <div className="chips" aria-label="Active filters">
          {extraChips.map((chip) => (
            <span key={chip.key} className="chipx">
              {chip.label}
              <button type="button" aria-label={`Remove ${chip.label}`} onClick={chip.onRemove}>
                ×
              </button>
            </span>
          ))}
          {active.map((filter) => {
            const value = chipText(filter);
            const label = value ? `${filter.label}: ${value}` : filter.label;
            return (
              <span key={filter.key} className="chipx">
                {label}
                <button type="button" aria-label={`Remove ${label}`} onClick={() => filter.onChange(filter.type === 'check' ? false : '')}>
                  ×
                </button>
              </span>
            );
          })}
          {anything && onClearAll && (
            <button type="button" className="btn sm" onClick={onClearAll}>
              Clear all
            </button>
          )}
          <span className="sp" />
          {canHide && (
            <button type="button" className="disc" aria-expanded={!hidden} onClick={toggleHidden}>
              <span className="bx" aria-hidden="true">
                {hidden ? '+' : '−'}
              </span>
              {hidden ? `Show filters${active.length + extraChips.length ? ` (${active.length + extraChips.length} active)` : ''}` : 'Hide filters'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function NoMatch({ onClearAll, text = 'Nothing matches these filters.' }) {
  return (
    <div className="emp3">
      <span>{text}</span>
      {onClearAll && (
        <button type="button" className="btn sm" onClick={onClearAll}>
          Clear all
        </button>
      )}
    </div>
  );
}
