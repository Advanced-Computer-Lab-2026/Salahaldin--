import { useEffect, useRef, useState } from 'react';
import { useShellBack } from './Shell.jsx';
import { useRecordSection } from '../../state/recordSection.js';

const SHRINK_AT = 80;
const GROW_AT = 24;
const PHONE = '(max-width: 860px)';

function useCompact(headRef) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const phone = window.matchMedia?.(PHONE);
    const sizes = { full: 0, small: 0 };
    const onScroll = () => {
      if (phone?.matches) {
        setCompact(false);
        return;
      }
      const head = headRef.current;
      if (head) sizes[head.classList.contains('compact') ? 'small' : 'full'] = head.offsetHeight;
      const y = window.scrollY;
      setCompact((now) => {
        if (now) return y > GROW_AT;
        // Shrinking the head moves everything under it up by the height it loses, and the browser (scroll
        // anchoring) pulls the scroll back by the same amount; on a page only a little taller than the window the
        // page also gets shorter. Either can land the scroll under GROW_AT, the head grows back and the two flicker
        // in a loop. So shrink only when the scroll stays past GROW_AT after losing that height, on both counts.
        const loss = sizes.full - (sizes.small || sizes.full * 0.4);
        if (y <= Math.max(SHRINK_AT, GROW_AT + loss + 16)) return false;
        const room = document.documentElement.scrollHeight - window.innerHeight - loss;
        return room > GROW_AT + 16;
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    phone?.addEventListener('change', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      phone?.removeEventListener('change', onScroll);
    };
  }, [headRef]);
  return compact;
}

function SectionHead({ title, actions, chip, box, section }) {
  const { open, toggle, summary, bodyId } = section;
  return (
    <>
      <div className={`fhr rec-shd ${open ? 'open' : 'shut'}`}>
        {toggle ? (
          <button type="button" className="fh" aria-expanded={open} aria-controls={bodyId} onClick={toggle}>
            <span className="fbx" aria-hidden="true">
              {open ? '−' : '+'}
            </span>
            <span className="ftx">
              <h2>{title}</h2>
              {summary && <span className="fsum">{summary}</span>}
            </span>
          </button>
        ) : (
          // a section that cannot fold (RecordSection alwaysOpen): just its title
          <span className="ftx">
            <h2>{title}</h2>
            {summary && <span className="fsum">{summary}</span>}
          </span>
        )}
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
  const head = useRef(null);
  const compact = useCompact(head);
  const inlineSub = Boolean(tabs && subtitle && (subInline || actions === undefined));
  return (
    <div ref={head} className={['ph', compact && 'compact', tabs && 'tabbed'].filter(Boolean).join(' ')}>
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
