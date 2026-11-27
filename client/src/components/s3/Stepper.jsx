/* Wizard stepper: finished steps are buttons that jump back. */
export default function Stepper({ steps, current, done = false, onJump }) {
  return (
    <ol className="steps wz-steps" aria-label="Steps">
      {steps.map((title, n) => {
        const finished = done || n < current;
        const cls = finished ? 'done' : n === current ? 'cur' : '';
        const inner = (
          <>
            <span className="dot">{finished ? <i className="ic ic-check" aria-hidden="true" /> : n + 1}</span>
            {title}
          </>
        );
        return (
          <li key={title} className={`st ${cls}`.trim()} aria-current={n === current ? 'step' : undefined}>
            {finished && onJump && !done ? (
              <button type="button" className="wz-jump" aria-label={`Go back to step ${n + 1}, ${title}`} onClick={() => onJump(n)}>
                {inner}
              </button>
            ) : (
              inner
            )}
          </li>
        );
      })}
    </ol>
  );
}
