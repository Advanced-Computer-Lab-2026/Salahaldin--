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

function SectionHead({ title, actions, chip, box, section }) {
  const { open, toggle, summary, bodyId } = section;
  return (
    <>
      <div className={`fhr rec-shd ${open ? 'open' : 'shut'}`}>
        <button type="button" className="fh" aria-expanded={open} aria-controls={bodyId} onClick={toggle}>
          <span className="fbx" aria-hidden="true">
            {open ? '−' : '+'}
          </span>
          <span className="ftx">
            <h2>{title}</h2>
            {summary && <span className="fsum">{summary}</span>}
          </span>
        </button>
        {chip && <span className="ph-chip">{chip}</span>}
        {open && actions && <div className="rec-acts">{actions}</div>}
      </div>
      {open && box && <div className="rec-box">{box}</div>}
    </>
  );
}

export default function PageHead(props) {
  const section = useRecordSection();
  if (section) return <SectionHead {...props} title={section.title} section={section} />;
  return <FullHead {...props} />;
}

function FullHead({ title, subtitle, actions, chip, box, tabs, subInline }) {
  const back = useShellBack();
  const compact = useCompact();
  const inlineSub = Boolean(tabs && subtitle && (subInline || actions === undefined));
  return (
    <div className={['ph', compact && 'compact', tabs && 'tabbed'].filter(Boolean).join(' ')}>
      <div className="r1">
        {back && (
          <button type="button" className="btn bk" aria-label="Back" onClick={back}>
            <i className="ic ic-left" aria-hidden="true" />
            <span className="bk-t">Back</span>
          </button>
        )}
        <h1 className="h1">{title}</h1>
        {inlineSub && <span className="h1sub">{subtitle}</span>}
        {chip && <span className="ph-chip">{chip}</span>}
        <div className="acts">{actions}</div>
      </div>
      {((subtitle && !inlineSub) || box) && (
        <div className="r2">
          {subtitle && !inlineSub && <span className="sub">{subtitle}</span>}
          {box}
        </div>
      )}
      {tabs && <div className="ph-tabs">{tabs}</div>}
    </div>
  );
}
