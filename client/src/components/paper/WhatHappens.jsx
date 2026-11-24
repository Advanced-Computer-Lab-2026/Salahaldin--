const MARK = { y: '✓', n: '✕', d: '•' };

export default function WhatHappens({ title = 'What happens', items, footnote }) {
  return (
    <div className="ckl" role="group" aria-label={title}>
      <div className="ckl-h">{title}</div>
      {items.map((item) => (
        <div key={item.text} className="ck2">
          <i className={item.kind} aria-hidden="true">
            {MARK[item.kind]}
          </i>
          <span>{item.text}</span>
        </div>
      ))}
      {footnote && (
        <div className="ck2 ft">
          <span>{footnote}</span>
        </div>
      )}
    </div>
  );
}
