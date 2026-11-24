export default function PageHead({ title, subtitle, actions, chip, box }) {
  if (!chip && !box) {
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
  return (
    <div className="pagehead pagehead-2">
      <div className="ph-r1l">
        <h1 className="h1">{title}</h1>
        {chip}
      </div>
      <div className="ph-r1r">{actions}</div>
      <div className="ph-r2l">{subtitle && <span className="mut">{subtitle}</span>}</div>
      <div className="ph-r2r">{box}</div>
    </div>
  );
}
