import './StepHead.css';

/*
 * The head of one step in a step-by-step form (My preferences, Import courses):
 * "STEP 2 OF 4", a numbered box with the title, and a grey line saying what is chosen so far.
 * `right`: anything to sit on the same row, on the right. Use the .step-nav row for the Back / Next footer.
 */
export default function StepHead({ at, total, title, summary, right, titleId }) {
  return (
    <div className="step-ph">
      <div className="step-pl">
        <span className="step-of">
          Step {at + 1} of {total}
        </span>
        <h2 className="step-pt" id={titleId}>
          <span className="step-num" aria-hidden="true">
            {at + 1}
          </span>
          {title}
        </h2>
        {summary && <span className="step-sum">{summary}</span>}
      </div>
      {right}
    </div>
  );
}
