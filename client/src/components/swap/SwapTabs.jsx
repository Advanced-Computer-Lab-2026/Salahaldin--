import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import '../requests/InboxTabs.css';

const TABS = [
  { key: 'groups', label: 'Swap groups', icon: 'list', to: '/student/swap' },
  { key: 'requests', label: 'My swap requests', icon: 'file', to: '/student/swap/requests' },
  { key: 'accept', label: 'Requests to accept', icon: 'inbox', to: '/student/swap/accept' }
];

export default function SwapTabs({ current, acceptCount = 0 }) {
  const navRef = useRef(null);
  useEffect(() => {
    const nav = navRef.current;
    const reveal = () => {
      const on = nav?.querySelector('.tab.on');
      if (!on || nav.scrollWidth <= nav.clientWidth) return;
      nav.scrollLeft += on.getBoundingClientRect().right - nav.getBoundingClientRect().right + 8;
    };
    reveal();
    document.fonts?.ready.then(reveal);
  }, [current]);
  return (
    <nav ref={navRef} className="tabs inbox-tabs" aria-label="Group swap">
      {TABS.map((tab) => (
        <Link key={tab.key} to={tab.to} className={`tab ${tab.key === current ? 'on' : ''}`.trim()} aria-current={tab.key === current ? 'page' : undefined}>
          <i className={`ic ic-${tab.icon}`} aria-hidden="true" />
          {tab.label}
          {tab.key === 'accept' && acceptCount > 0 && (
            <span className="n" aria-label={`${acceptCount} to accept`}>
              {acceptCount}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
