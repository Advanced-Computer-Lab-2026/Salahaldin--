import { useId } from 'react';

export default function Fold({ title, summary, open, onToggle, right, level = 'h3', children }) {
  const bodyId = useId();
  const Heading = level;
  return (
    <div className="fsec">
      <div className={`fhr ${open ? 'open' : 'shut'}`}>
        <button type="button" className="fh" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
          <span className="fbx" aria-hidden="true">
            {open ? '−' : '+'}
          </span>
          <span className="ftx">
            <Heading>{title}</Heading>
            {summary && <span className="fsum">{summary}</span>}
          </span>
        </button>
        {right && <span className="fright">{right}</span>}
      </div>
      {open && <div id={bodyId}>{children}</div>}
    </div>
  );
}

export function CollapseAll({ anyOpen, onToggle }) {
  return (
    <div className="fabar">
      <button type="button" className="disc" onClick={onToggle}>
        <span className="bx" aria-hidden="true">
          {anyOpen ? '−' : '+'}
        </span>
        {anyOpen ? 'Collapse all' : 'Expand all'}
      </button>
    </div>
  );
}
