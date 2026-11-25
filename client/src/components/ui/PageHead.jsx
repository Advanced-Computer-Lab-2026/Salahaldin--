import { useEffect, useState } from 'react';
import { useShellBack } from './Shell.jsx';
import { useRecordSection } from '../../state/recordSection.js';

const SHRINK_AT = 80;
const GROW_AT = 24;
const PHONE = '(max-width: 860px)';

function useCompact() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const phone = window.matchMedia?.(PHONE);
    const onScroll = () => {
      if (phone?.matches) {
        setCompact(false);
        return;
      }
      const y = window.scrollY;
      setCompact((now) => (now ? y > GROW_AT : y > SHRINK_AT));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    phone?.addEventListener('change', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      phone?.removeEventListener('change', onScroll);
    };
  }, []);
  return compact;
}

function SectionHead({ title, actions, chip, box }) {
  return (
    <>
      <div className="shd rec-shd">
        <h2>{title}</h2>
        {chip && <span className="ph-chip">{chip}</span>}
        {actions && <div className="rec-acts">{actions}</div>}
      </div>
      {box && <div className="rec-box">{box}</div>}
    </>
  );
}

export default function PageHead(props) {
  const section = useRecordSection();
  if (section) return <SectionHead {...props} title={section.title} />;
  return <FullHead {...props} />;
}

function FullHead({ title, subtitle, actions, chip, box }) {
  const back = useShellBack();
  const compact = useCompact();
  return (
    <div className={`ph ${compact ? 'compact' : ''}`.trim()}>
      <div className="r1">
        {back && (
          <button type="button" className="btn" onClick={back}>
            <i className="ic ic-left" aria-hidden="true" />
            Back
          </button>
        )}
        <h1 className="h1">{title}</h1>
        {chip && <span className="ph-chip">{chip}</span>}
        <div className="acts">{actions}</div>
      </div>
      {(subtitle || box) && (
        <div className="r2">
          {subtitle && <span className="sub">{subtitle}</span>}
          {box}
        </div>
      )}
    </div>
  );
}
