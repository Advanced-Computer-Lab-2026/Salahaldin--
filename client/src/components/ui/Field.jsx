/*
 * Shared form field (THEME.md 7.4): label above, control, help text, inline error.
 *
 * <Field id="email" label="GUC email" type="email" value={email} onChange={...}
 *        help="Students: @student.guc.edu.eg" error={errors.email} />
 * <Field id="season" label="Season" as="select" value={season} onChange={...}>
 *   <option value="Winter">Winter</option>
 * </Field>
 * <Field id="note" label="Reason" as="textarea" ... />
 *
 * `addon` renders next to the control, e.g. a Show/Hide button for passwords.
 * Every other prop goes straight to the <input>/<select>/<textarea>.
 */
export default function Field({ id, label, as: Control = 'input', help, error, addon, className = '', children, ...controlProps }) {
  const helpId = help ? `${id}-help` : null;
  const errorId = error ? `${id}-err` : null;
  const describedBy = [helpId, errorId].filter(Boolean).join(' ') || undefined;

  const control = (
    <Control id={id} aria-invalid={!!error} aria-describedby={describedBy} {...controlProps}>
      {children}
    </Control>
  );

  return (
    <div className={`field ${error ? 'err' : ''} ${className}`.trim()}>
      <label htmlFor={id}>{label}</label>
      {addon ? (
        <div className="row" style={{ gap: 8 }}>
          {control}
          {addon}
        </div>
      ) : (
        control
      )}
      {help && (
        <span id={helpId} className="help">
          {help}
        </span>
      )}
      {error && (
        <span id={errorId} className="msg-err">
          <i className="ic ic-warn" aria-hidden="true" />
          {error}
        </span>
      )}
    </div>
  );
}
