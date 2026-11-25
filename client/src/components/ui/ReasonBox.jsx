export default function ReasonBox({ id, children }) {
  if (!children) return null;
  return (
    <span className="why" id={id}>
      <i className="ic ic-warn" aria-hidden="true" />
      {children}
    </span>
  );
}
