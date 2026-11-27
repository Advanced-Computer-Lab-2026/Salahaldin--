export default function TicketStrip({ left, right, sep = '→' }) {
  if (!right) {
    return (
      <div className="tk1 solo">
        <span className={`tk-a ${left.tone || ''}`.trim()}>
          <small>{left.label}</small>
          <b>{left.value}</b>
          {left.sub && <span className="sm2">{left.sub}</span>}
        </span>
      </div>
    );
  }
  const rightTone = right.tone && right.tone !== 'get' ? right.tone : '';
  return (
    <div className="tk1">
      <span className="tk-a">
        <small>{left.label}</small>
        <b>{left.value}</b>
        {left.sub && <span className="sm2">{left.sub}</span>}
      </span>
      <span className="tk-x" aria-hidden="true">
        {sep}
      </span>
      <span className={`tk-a get ${rightTone}`.trim()}>
        <small>{right.label}</small>
        <b>{right.value}</b>
        {right.sub && <span className="sm2">{right.sub}</span>}
      </span>
    </div>
  );
}
