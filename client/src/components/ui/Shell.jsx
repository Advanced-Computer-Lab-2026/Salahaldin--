import { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext.jsx';
import { NAVIGATION, ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { useUnreadNotifications } from '../../state/useUnreadNotifications.js';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { termName } from '../../utils/academicTerms.js';
import { tickerFor } from '../../utils/ticker.js';
import Floppy from './Floppy.jsx';

export default function Shell({
  path = [],
  showBack = true,
  backTo,
  onBack,
  tip,
  ticker,
  term,
  unread: unreadProp,
  navCounts: pageCounts = {},
  keybar = [],
  children
}) {
  const { user, logout } = useAuth();
  // req 5: the bell and the Alerts menu item show the user's unread notifications on every page,
  // unless the page passes its own count.
  const fetchedUnread = useUnreadNotifications(Boolean(user) && unreadProp === undefined);
  const unread = unreadProp ?? fetchedUnread;
  const navCounts = { '/alerts': unread, ...pageCounts };
  const navigate = useNavigate();
  const roleKey = getRoleKey(user);
  const currentTerm = useCurrentTerm(Boolean(user));
  const termLabel = term || (currentTerm ? termName(currentTerm).toUpperCase() : '');
  const tickerText = ticker || tickerFor(currentTerm, roleKey);
  const links = NAVIGATION[roleKey] || [];
  const parents = path.slice(0, -1);
  const current = path[path.length - 1];

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const canGoBack = Boolean(backTo) || !openedDirectly;
  const goBack = () => (backTo ? navigate(backTo) : navigate(-1));
  const handleBack = () => (onBack ? onBack(goBack) : goBack());

  return (
    <div className="app">
      <header className="menubar">
        <div className="logo">
          <span className="lg" />
          CAMPUS/OS
        </div>
        {termLabel && <div className="term">{termLabel}</div>}
        {tickerText ? (
          <div className="ticker" aria-hidden="true">
            <span>{tickerText}</span>
          </div>
        ) : (
          <span className="sp" />
        )}
        <NavLink className="icon-btn" to="/alerts" aria-label={`Notifications, ${unread} unread`}>
          <i className="ic ic-bell" aria-hidden="true" />
          {unread > 0 && <span className="bd">{unread}</span>}
        </NavLink>
        <Link className="who who-link" to="/profile" aria-label={`My profile: ${user?.fullName || ''}`}>
          <b>{user?.fullName}</b>
          <span>{ROLE_LABELS[roleKey]}</span>
        </Link>
        <button type="button" className="btn" onClick={handleLogout}>
          <i className="ic ic-lock" aria-hidden="true" />
          Log out
        </button>
      </header>

      <aside className="side">
        <nav className="win" aria-label="Main menu">
          <div className="win-t">
            <span className="t">Menu</span>
          </div>
          <div className="nav">
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} className={({ isActive }) => (isActive ? 'on' : '')}>
                <i className={`ic ic-${link.icon}`} aria-hidden="true" />
                {link.label}
                {navCounts[link.to] > 0 && <span className="n">{navCounts[link.to]}</span>}
              </NavLink>
            ))}
          </div>
        </nav>
        {tip && (
          <div className="col" style={{ gap: 22 }}>
            <div className="bubble">{tip}</div>
            <Floppy size={64} />
          </div>
        )}
      </aside>

      <main className="main">
        <div className="crumb">
          {showBack && canGoBack && (
            <button type="button" className="btn" onClick={handleBack}>
              <i className="ic ic-left" aria-hidden="true" />
              Back
            </button>
          )}
          <div className="path">
            C:\CAMPUS\{parents.map((segment) => `${segment}\\`).join('')}
            <b>{current}</b>
          </div>
        </div>
        {children}
      </main>

      <footer className="keybar">
        {keybar.map((item) => (
          <span key={item.label}>
            <b>{item.label}</b>
            {item.value}
          </span>
        ))}
      </footer>
    </div>
  );
}