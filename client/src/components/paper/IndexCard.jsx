import Stamp from './Stamp.jsx';

function pairs(list) {
  const out = [];
  for (let i = 0; i < list.length; i += 2) out.push(list.slice(i, i + 2));
  return out;
}

export default function IndexCard({ title, subtitle, number, rows = [], wide = [], stamp, label, tail = true }) {
  return (
    <div className="icard" role="group" aria-label={label || title}>
      <div className="ic-top">
        <b>{title}</b>
        {subtitle && <span>{subtitle}</span>}
        {number && <span className="ic-no">{number}</span>}
      </div>
      {pairs(rows.filter(Boolean)).map((pair) => (
        <div key={pair.map(([k]) => k).join('|')} className="ic-row">
          {pair.map(([key, value]) => [
            <span key={`k-${key}`} className="ic-k">
              {key}
            </span>,
            <span key={`v-${key}`}>{value}</span>
          ])}
        </div>
      ))}
      {wide.filter(Boolean).map(([key, value]) => (
        <div key={key} className="ic-row ic-see">
          <span className="ic-k">{key}</span>
          <span>{value}</span>
        </div>
      ))}
      {tail && <div className="ic-row" aria-hidden="true" />}
      {stamp && <Stamp status={stamp} />}
    </div>
  );
}
