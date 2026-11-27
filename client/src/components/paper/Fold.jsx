import { useId } from 'react';
import { setAllFolds, useFold, useFoldPage } from '../../state/folds.js';

function FoldView({ title, summary, open, onToggle, right, level = 'h3', children }) {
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

export function Section({ title, summary, right, level = 'h3', children }) {
  const Heading = level;
  return (
    <div className="fsec">
      <div className="fhr open">
        <div className="fh fix">
          <span className="ftx">
            <Heading>{title}</Heading>
            {summary && <span className="fsum">{summary}</span>}
          </span>
        </div>
        {right && <span className="fright">{right}</span>}
      </div>
      {children}
    </div>
  );
}

function RememberedFold({ id, defaultOpen = true, ...props }) {
  const [open, toggle] = useFold(id, defaultOpen);
  return <FoldView {...props} open={open} onToggle={toggle} />;
}

export default function Fold({ id, defaultOpen, ...props }) {
  if (id) return <RememberedFold id={id} defaultOpen={defaultOpen} {...props} />;
  return <FoldView {...props} />;
}

function AllButton({ anyOpen, onToggle, bar }) {
  const button = (
    <button type="button" className="disc" aria-expanded={anyOpen} onClick={onToggle}>
      <span className="bx" aria-hidden="true">
        {anyOpen ? '−' : '+'}
      </span>
      {anyOpen ? 'Collapse all' : 'Expand all'}
    </button>
  );
  return bar ? <div className="fabar">{button}</div> : button;
}

export function FoldAll({ bar = true, min = 3 }) {
  const { ids, anyOpen } = useFoldPage();
  if (ids.length < min) return null;
  return <AllButton bar={bar} anyOpen={anyOpen} onToggle={() => setAllFolds(!anyOpen)} />;
}

export function CollapseAll({ anyOpen, onToggle, count = 3, bar = true }) {
  if (count < 3) return null;
  return <AllButton bar={bar} anyOpen={anyOpen} onToggle={onToggle} />;
}

export { useFold };
