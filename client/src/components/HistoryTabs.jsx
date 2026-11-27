import { Link } from 'react-router-dom';

const TABS = [
  { key: 'schedule', label: 'Schedule history', icon: 'clock', path: '' },
  { key: 'finance', label: 'Financial records', icon: 'coin', path: '/finance' }
];

export default function HistoryTabs({ base, current }) {
  return (
    <nav className="tabs" aria-label="History & finance">
      {TABS.map(({ key, label, icon, path }) => (
        <Link key={key} to={`${base}${path}`} className={`tab ${key === current ? 'on' : ''}`.trim()} aria-current={key === current ? 'page' : undefined}>
          <i className={`ic ic-${icon}`} aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
