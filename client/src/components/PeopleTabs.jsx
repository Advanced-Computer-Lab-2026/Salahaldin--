import { NavLink } from 'react-router-dom';
import { useAuth } from '../state/AuthContext.jsx';
import { getRoleKey } from '../config/navigation.js';
import './PeopleTabs.css';

const TABS = {
  coordinator: [
    { label: 'Students', to: '/coordinator/people', icon: 'user', end: true },
    { label: 'Advisors', to: '/coordinator/people/advisors', icon: 'id', end: false }
  ],
  administrator: [
    { label: 'Students', to: '/admin/people', icon: 'grad', end: true },
    { label: 'Staff accounts', to: '/admin/people/staff', icon: 'user', end: false }
  ]
};

export default function PeopleTabs() {
  const { user } = useAuth();
  const tabs = TABS[getRoleKey(user)];
  if (!tabs) return null;

  return (
    <nav className="tabs people-tabs" aria-label="People">
      {tabs.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => `tab ${isActive ? 'on' : ''}`.trim()}>
          <i className={`ic ic-${tab.icon}`} aria-hidden="true" />
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
