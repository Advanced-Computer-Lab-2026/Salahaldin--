import './RankedList.css';

export default function RankedList({ label, items, getKey = (item) => item, render = (item) => item, onMove, onRemove, tone = '', emptyText }) {
  if (items.length === 0) return <span className="ranked-empty">{emptyText}</span>;

  return (
    <ol className={`ranked ${tone}`.trim()} aria-label={label}>
      {items.map((item, index) => {
        const text = render(item);
        return (
          <li key={getKey(item)}>
            <b aria-hidden="true">{index + 1}</b>
            <span className="ranked-text">{text}</span>
            {onMove && (
              <>
                <button type="button" className="btn sm" onClick={() => onMove(index, -1)} disabled={index === 0} aria-label={`Move ${text} up`}>
                  <i className="ic ic-up" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => onMove(index, 1)}
                  disabled={index === items.length - 1}
                  aria-label={`Move ${text} down`}
                >
                  <i className="ic ic-dn" aria-hidden="true" />
                </button>
              </>
            )}
            {onRemove && (
              <button type="button" className="btn sm" onClick={() => onRemove(index)} aria-label={`Remove ${text}`}>
                <i className="ic ic-x" aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}