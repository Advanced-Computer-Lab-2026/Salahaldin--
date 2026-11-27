import Stamp from './Stamp.jsx';

export default function Receipt({ title, number, rows, signature, stamp }) {
  return (
    // A stamp with no signature beside it gets its own space under the rows instead of covering them.
    <div className={stamp && !signature ? 'rcp rcp-stamp' : 'rcp'}>
      <div className="rcp-h">
        <span>{title}</span>
        {number && <span>{number}</span>}
      </div>
      {rows.map(([label, value]) => (
        <div key={label} className="rl">
          <span className="k">{label}</span>
          <span className="ld" />
          <span className="v">{value}</span>
        </div>
      ))}
      {signature && (
        <div className="sig">
          <span>
            <span className="nm2">{signature.name}</span>
            <small>{signature.role}</small>
          </span>
        </div>
      )}
      {stamp && (
        <Stamp drop tone={stamp.tone} status={stamp.status}>
          {stamp.text}
        </Stamp>
      )}
    </div>
  );
}

export function ReceiptSign({ left, right, note, stamp }) {
  return (
    <div className="rc-sign">
      {[left, right].filter(Boolean).map((part) => (
        <span key={part.label}>
          <span className="cf-k">{part.label}</span>
          <span className="sig">{part.name}</span>
        </span>
      ))}
      {note && <span className="rc-n">{note}</span>}
      {stamp && <Stamp status={stamp} />}
    </div>
  );
}

export function TillReceipt({ label, columns, rows, total, sign, stamp, className = '' }) {
  const template = columns.map((c) => c.width || 'minmax(0,1fr)').join(' ');
  return (
    <div className={`tbl receipt ${className}`.trim()} role="table" aria-label={label}>
      <div className="th" role="row" style={{ gridTemplateColumns: template }}>
        {columns.map((c) => (
          <span key={c.key} role="columnheader" className={c.align === 'right' ? 'num' : c.align === 'center' ? 'mid' : undefined}>
            {c.header}
          </span>
        ))}
      </div>
      {rows.map((row, index) => (
        <div key={row.key ?? index} className="tr" role="row" style={{ gridTemplateColumns: template }}>
          {columns.map((c) => (
            <span key={c.key} role="cell" className={c.align === 'right' ? 'num' : c.align === 'center' ? 'mid' : undefined}>
              {c.render ? c.render(row) : row[c.key]}
            </span>
          ))}
        </div>
      ))}
      {total && (
        <div className="tr totr" role="row" style={{ gridTemplateColumns: template }}>
          {columns.map((c, index) => (
            <span key={c.key} role="cell" className={c.align === 'right' ? 'num' : c.align === 'center' ? 'mid' : undefined}>
              {index === 0 ? total.label || 'Total' : (total[c.key] ?? '')}
            </span>
          ))}
        </div>
      )}
      {sign && <ReceiptSign {...sign} stamp={sign.stamp ?? stamp} />}
      {!sign && stamp && <Stamp drop status={stamp} />}
    </div>
  );
}
