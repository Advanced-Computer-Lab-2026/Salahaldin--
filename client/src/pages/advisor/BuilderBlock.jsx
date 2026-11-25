import Fold from '../../components/paper/Fold.jsx';

export default function BuilderBlock({ id, title, summary, right, defaultOpen, footer, className = '', children }) {
  return (
    <section className={`win sbp-win ${className}`.trim()} aria-label={title}>
      <div className="sect">
        <Fold id={id} title={title} summary={summary} right={right} defaultOpen={defaultOpen}>
          <div className="col sb-section sb-blk">{children}</div>
        </Fold>
      </div>
      {footer && <div className="win-f">{footer}</div>}
    </section>
  );
}
