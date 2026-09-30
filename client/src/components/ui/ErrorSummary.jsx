import { forwardRef } from 'react';

/*
 * Shared error summary (THEME.md 7.5): the red "There is a problem" box at the top of a form.
 *
 * const summaryRef = useRef(null);
 * <ErrorSummary ref={summaryRef}
 *   fieldErrors={[{ id: 'email', text: 'Enter your GUC email.' }]}  // links jump to the field
 *   messages={[serverError]} />                                     // errors not tied to one field
 *
 * After a failed submit, move focus to it: requestAnimationFrame(() => summaryRef.current?.focus()).
 * Renders nothing when there are no errors.
 */
const ErrorSummary = forwardRef(function ErrorSummary({ title = 'There is a problem', fieldErrors = [], messages = [] }, ref) {
  const shownMessages = messages.filter(Boolean);
  if (fieldErrors.length === 0 && shownMessages.length === 0) return null;

  const jumpTo = (event, id) => {
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    target.focus();
  };

  return (
    <div className="alert" role="alert" tabIndex={-1} ref={ref}>
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div>
        <b className="px">{title}</b>
        <ul>
          {fieldErrors.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`} onClick={(event) => jumpTo(event, item.id)}>
                {item.text}
              </a>
            </li>
          ))}
          {shownMessages.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </div>
    </div>
  );
});

export default ErrorSummary;
