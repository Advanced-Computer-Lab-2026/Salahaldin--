import Stamp from './Stamp.jsx';

export default function RequestForm({ title, copy, rows = [], sign, stamp, children, label }) {
  return (
    <div className="cform" role="group" aria-label={label || title}>
      {stamp && <Stamp drop status={stamp} />}
      <div className="cf-head">
        <b>{title}</b>
        {copy && <span>{copy}</span>}
      </div>
      {rows.filter(Boolean).map(([key, value]) => (
        <div key={key} className="cf-row">
          <span className="cf-k">{key}</span>
          <span className={value == null || value === '' ? 'cf-v cf-empty' : 'cf-v'}>{value == null || value === '' ? 'Not given' : value}</span>
        </div>
      ))}
      {children}
      {sign && (
        <div className="cf-sign">
          <span>
            <span className="cf-k">Requested by</span>
            <span className="cf-v sig">{sign.by}</span>
          </span>
          <span>
            <span className="cf-k">Date</span>
            <span className="cf-v">{sign.date}</span>
          </span>
          <span>
            <span className="cf-k">Decision</span>
            {sign.decision ? (
              <span className="cf-v cf-st">
                <Stamp status={sign.decision} />
              </span>
            ) : (
              <span className="cf-v cf-empty">{sign.waiting || 'Stamp goes here'}</span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
