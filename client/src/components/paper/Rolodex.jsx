import { useState } from 'react';

export default function Rolodex({ label, cards = [], empty = 'No cards yet.' }) {
  const [index, setIndex] = useState(0);
  if (cards.length === 0) return <p className="mut">{empty}</p>;
  const at = Math.min(index, cards.length - 1);
  const card = cards[at];
  return (
    <div className="rdx" role="group" aria-label={label}>
      <div className="rdx-cards">
        {cards.length > 1 && <span className="rdx-edge" aria-hidden="true" />}
        {cards.length > 2 && <span className="rdx-edge e2" aria-hidden="true" />}
        <div className="rdx-card" aria-live="polite">
          {card.tab && <span className="rdx-tab">{card.tab}</span>}
          <b>{card.title}</b>
          {(card.lines || []).filter(Boolean).map((line, i) => (
            <span key={i}>{line}</span>
          ))}
          {card.when && <span className="rdx-when">{card.when}</span>}
          {card.action}
        </div>
      </div>
      {cards.length > 1 && (
        <div className="rdx-nav">
          <button type="button" className="btn sm" onClick={() => setIndex(at - 1)} disabled={at === 0}>
            ◂ Newer
          </button>
          <span className="rdx-n">
            Card {at + 1} of {cards.length}
          </span>
          <button type="button" className="btn sm" onClick={() => setIndex(at + 1)} disabled={at === cards.length - 1}>
            Older ▸
          </button>
        </div>
      )}
    </div>
  );
}
