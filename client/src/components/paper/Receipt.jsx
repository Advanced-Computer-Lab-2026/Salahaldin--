export default function Receipt({ title, number, rows, signature, stamp }) {
  return (
    <div className="rcp">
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
      {stamp && <span className={`stamp2 ${stamp.tone}`}>{stamp.text}</span>}
    </div>
  );
}
