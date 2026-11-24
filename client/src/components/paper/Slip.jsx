const TONES = ['rep', 'plain', 'dim'];

export default function Slip({ head, right, children, by, tone = '' }) {
  const cls = ['slip', ...String(tone).split(/\s+/).filter((word) => TONES.includes(word))].join(' ');
  return (
    <div className={cls}>
      <div className="sh">
        <span>{head}</span>
        <span>{right}</span>
      </div>
      <div className="sb">{children}</div>
      {by && (
        <span className="by">
          <b>{by.name}</b>
          {by.rest}
        </span>
      )}
    </div>
  );
}
