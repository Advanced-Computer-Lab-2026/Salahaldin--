export default function PageHead({ title, subtitle, actions }) {
  return (
    <div className="pagehead">
      <div className="ttl">
        <h1 className="h1">{title}</h1>
        {subtitle && <span className="mut">{subtitle}</span>}
      </div>
      {actions}
    </div>
  );
}