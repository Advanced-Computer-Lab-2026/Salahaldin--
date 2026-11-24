import { Link } from 'react-router-dom';
import '../requests/InboxTabs.css';

// The Normal Student's "Group swap" tabs: the groups they can swap with (req 34), their own swap requests
// (req 38) and other students' open requests they can complete (req 36-37). Each tab has its own address, so Back and a reload keep the tab.

const TABS = [
  { key: 'groups', label: 'Swap groups', icon: 'list', to: '/student/swap' },
  { key: 'requests', label: 'My swap requests', icon: 'file', to: '/student/swap/requests' },
  { key: 'accept', label: 'Requests to accept', icon: 'inbox', to: '/student/swap/accept' }
];

export default function SwapTabs({ current, acceptCount = 0 }) {
  return (
    <nav className="tabs inbox-tabs" aria-label="Group swap">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          to={tab.to}
          className={`tab ${tab.key === current ? 'on' : ''}`.trim()}
          aria-current={tab.key === current ? 'page' : undefined}
        >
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
