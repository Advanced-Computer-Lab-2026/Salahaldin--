import { useId } from 'react';

export default function Window({ id, title, label, icon, controls = true, footer, bodyClassName = 'win-b', className = '', children }) {
  const titleId = useId();
  return (
    <section id={id} className={`win ${className}`.trim()} aria-labelledby={title ? titleId : undefined} aria-label={title ? undefined : label}>
      {title && (
        <div className="win-t">
          <span className="t" id={titleId}>
            {icon && <i className={`ic ic-${icon}`} aria-hidden="true" />}
            {title}
          </span>
          {controls && (
            <span className="ctl" aria-hidden="true">
              <i />
              <i />
            </span>
          )}
        </div>
      )}
      {bodyClassName ? <div className={bodyClassName}>{children}</div> : children}
      {footer && <div className="win-f">{footer}</div>}
    </section>
  );
}
