export default function RangeFields({ id, from, to, onFrom, onTo }) {
  return (
    <>
      <div className={`field ${from ? 'set' : ''}`.trim()}>
        <label htmlFor={`${id}-from`}>From</label>
        <input id={`${id}-from`} type="date" value={from} max={to || undefined} onChange={(event) => onFrom(event.target.value)} />
      </div>
      <div className={`field ${to ? 'set' : ''}`.trim()}>
        <label htmlFor={`${id}-to`}>To (included)</label>
        <input id={`${id}-to`} type="date" value={to} min={from || undefined} onChange={(event) => onTo(event.target.value)} />
      </div>
    </>
  );
}
