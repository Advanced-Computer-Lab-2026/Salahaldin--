import ListToolbar from './ListToolbar.jsx';
import { optionText } from '../ui/Dropdown.jsx';
import './s3.css';
import './lists.css';

/*
 * The section 3 list toolbar (🔍 · Filter · quick views · chips) for lists that describe their filters
 * the FilterBar way: `search` {label, placeholder, value, onChange}, `filters` [{key, label, value, options,
 * onChange, type}], optional `views` {label, value, options:[{value,label,count}], onChange}, `onClearAll`.
 * The Filter panel shows the first SHOWN filters (the most important ones, so list them first) and the `children`
 * (the custom date fields of a shown range filter); the rest, and any filter marked `more: true`, sit behind a
 * "More filters" button. A from/to date pair is never split between the two. Each set filter shows as a chip.
 */
const SHOWN = 3;
const isSet = (value) => value !== '' && value != null && value !== false;

function chipValue(filter) {
  if (filter.chip) return filter.chip(filter.value);
  if (filter.type === 'date' || filter.type === 'text' || filter.type === 'number') return String(filter.value);
  return optionText(filter.options, filter.value);
}

function PanelField({ filter }) {
  const id = `dtb-${filter.key}`;
  if (filter.type === 'date' || filter.type === 'text' || filter.type === 'number') {
    return (
      <div className="field">
        <label htmlFor={id}>{filter.label}</label>
        <input id={id} type={filter.type} value={filter.value ?? ''} min={filter.min} max={filter.max} onChange={(e) => filter.onChange(e.target.value)} />
      </div>
    );
  }
  const groups = [];
  (filter.options || []).forEach((option) => {
    const name = option.group || '';
    const last = groups[groups.length - 1];
    if (last && last.name === name) last.options.push(option);
    else groups.push({ name, options: [option] });
  });
  const optionTags = (list) =>
    list.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ));
  return (
    <div className="field">
      <label htmlFor={id}>{filter.label}</label>
      <select id={id} value={filter.value ?? ''} onChange={(e) => filter.onChange(e.target.value)}>
        <option value="">{filter.anyLabel ?? 'Any'}</option>
        {groups.map((g, i) =>
          g.name ? (
            <optgroup key={`${g.name}-${i}`} label={g.name}>
              {optionTags(g.options)}
            </optgroup>
          ) : (
            optionTags(g.options)
          )
        )}
      </select>
    </div>
  );
}

export default function DefsToolbar({ search, filters = [], views, onClearAll, lead, children }) {
  const extra = children;
  const active = filters.filter((f) => isSet(f.value));
  const searching = Boolean(search?.value?.trim());
  const chips = [
    ...(searching ? [{ key: '__search', label: `Search: ${search.value.trim()}` }] : []),
    ...active.map((f) => {
      const value = chipValue(f);
      return { key: f.key, label: value ? `${f.label}: ${value}` : f.label };
    })
  ];
  const main = filters.filter((f) => !f.more).slice(0, SHOWN);
  const next = filters.filter((f) => !f.more)[SHOWN];
  if (next?.type === 'date' && main[main.length - 1]?.type === 'date') main.pop();
  const rest = filters.filter((f) => !main.includes(f));
  const moreActive = rest.filter((f) => isSet(f.value)).length;
  const clearChip = (key) => {
    if (key === '__search') search.onChange('');
    else {
      const f = filters.find((x) => x.key === key);
      f?.onChange(f.type === 'check' ? false : '');
    }
  };
  return (
    <div className="s3 dtb">
      <ListToolbar
        searchLabel={search?.label || 'Search'}
        placeholder={search?.placeholder}
        query={search?.value || ''}
        onQuery={search?.onChange || (() => {})}
        filterCount={active.length}
        panel={
          filters.length > 0 || extra ? (
            <>
              {main.map((f) => (
                <PanelField key={f.key} filter={f} />
              ))}
              {extra}
            </>
          ) : null
        }
        panelMore={
          rest.length > 0 ? (
            <>
              {rest.map((f) => (
                <PanelField key={f.key} filter={f} />
              ))}
            </>
          ) : null
        }
        moreActive={moreActive}
        views={views?.options}
        view={views?.value}
        onView={views?.onChange}
        viewsLabel={views?.label}
        chips={chips}
        onClearChip={clearChip}
        onClearAll={onClearAll}
        lead={lead}
      />
    </div>
  );
}
