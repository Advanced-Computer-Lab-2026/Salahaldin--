import EmptyState from '../ui/EmptyState.jsx';

export default function NextBox({ children, warn = false, turn = true, icon }) {
  return (
    <div className={`nextbox ${warn ? 'why' : ''}`.trim()} role={warn ? 'note' : undefined}>
      <i className={`ic ${warn ? 'ic-warn' : icon ? `ic-${icon}` : 'ic-clock'}`} aria-hidden="true" />
      <span>
        {turn && !warn && <b className="yt">Your turn:</b>}
        {children}
      </span>
    </div>
  );
}

export function Empty({ title, children, action }) {
  return (
    <EmptyState title={title} action={action}>
      {children}
    </EmptyState>
  );
}
