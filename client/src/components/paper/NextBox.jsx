export default function NextBox({ children, warn = false, turn = true }) {
  return (
    <div className={`nextbox ${warn ? 'why' : ''}`.trim()} role={warn ? 'note' : undefined}>
      <i className={`ic ${warn ? 'ic-warn' : 'ic-clock'}`} aria-hidden="true" />
      <span>
        {turn && !warn && <b className="yt">Your turn:</b>}
        {children}
      </span>
    </div>
  );
}

export function Empty({ children, action }) {
  return (
    <div className="emp3">
      <i className="ic ic-file lg" aria-hidden="true" />
      <span style={{ flex: 1 }}>{children}</span>
      {action}
    </div>
  );
}
