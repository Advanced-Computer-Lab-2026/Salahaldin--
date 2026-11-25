export const noteMissing = (value, required) => Boolean(required) && !String(value ?? '').trim();

export default function NoteField({ id, label = 'Note', required = false, value = '', onChange, placeholder, maxLength = 1000, rows = 4, disabled = false }) {
  const done = Boolean(String(value).trim());
  const over = maxLength != null && value.length > maxLength;
  return (
    <div className={`field rnote ${required ? 'req' : 'opt'} ${done ? 'done' : ''} ${over ? 'err' : ''}`.replace(/\s+/g, ' ').trim()}>
      <label htmlFor={id}>
        {label}
        <span className="rq">{required ? 'Required' : 'Optional'}</span>
      </label>
      <textarea
        id={id}
        rows={rows}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        aria-required={required || undefined}
        aria-invalid={over || undefined}
        aria-describedby={maxLength != null ? `${id}-n` : undefined}
        onChange={(event) => onChange?.(event.target.value)}
      />
      {maxLength != null && (
        <span className={`rnote-n ${over ? 'over' : ''}`.trim()} id={`${id}-n`}>
          {value.length} / {maxLength}
        </span>
      )}
    </div>
  );
}
