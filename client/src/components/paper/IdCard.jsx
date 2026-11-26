export default function IdCard({ name, initials, role, rows, label = 'Student card', wide = false }) {
  return (
    <div className={wide ? 'idc' : 'idc sm'} role="group" aria-label={label}>
      <div className="idc-top">
        <span>German University in Cairo</span>
        <span>{role}</span>
      </div>
      <div className="idc-b">
        <span className="idc-ph" aria-hidden="true">
          {initials}
        </span>
        <div className="idc-f">
          <b className="idc-n">{name}</b>
          {rows.map(([key, value, sub]) => (
            <span key={key}>
              <span className="k">{key}</span>
              {value}
              {sub && <span className="s2">{sub}</span>}
            </span>
          ))}
        </div>
      </div>
      <div className="idc-bar" aria-hidden="true" />
    </div>
  );
}

export const initialsOf = (name = '') =>
  name
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
