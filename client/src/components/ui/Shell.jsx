import { Fragment, createContext, useContext, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext.jsx';
import {
  MENUS,
  RECORD_PATH,
  ROLE_LABELS,
  activeSub,
  crumbLabel,
  crumbTarget,
  getHomePath,
  getRoleKey,
  isMenuPage,
  itemActive
} from '../../config/navigation.js';
import { useUnreadNotifications } from '../../state/useUnreadNotifications.js';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { useMenuCounts } from '../../state/MenuCounts.jsx';
import { useRecentStudents } from '../../state/RecentStudents.jsx';
import { termName } from '../../utils/academicTerms.js';
import Floppy from './Floppy.jsx';
import FriendsMenu from '../friends/FriendsMenu.jsx';
import { FRIEND_ROLES } from '../../utils/friends.js';
import { useRecordSection } from '../../state/recordSection.js';

const OPEN_KEY = 'campusos-menu-open';
const PHONE = '(max-width: 860px)';
const TIP_MS = 12000;

const ShellContext = createContext({ back: null });

export function useShellBack() {
  return useContext(ShellContext).back;
}

function readRail() {
  try {
    return localStorage.getItem(OPEN_KEY) !== '1';
  } catch {
    return true;
  }
}

function useMedia(query) {
  const [hit, setHit] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return undefined;
    const onChange = () => setHit(list.matches);
    onChange();
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return Boolean(hit);
}

function Count({ n, label }) {
  if (!(n > 0)) return null;
  return (
    <span className="n am" title={label ? `${n} ${label}` : undefined}>
      {n}
    </span>
  );
}

const visited = new Map();

function crumbParts(roleKey, path) {
  const home = getHomePath(roleKey);
  return path.map((segment, index) => {
    if (segment && typeof segment === 'object') return segment;
    if (index === 0) return { label: String(segment).replace(/_/g, ' ').toUpperCase(), to: home };
    return { label: crumbLabel(roleKey, segment), to: crumbTarget(roleKey, segment) };
  });
}

function parentOf(roleKey, path, pathname) {
  const folders = crumbParts(roleKey, path).slice(0, -1);
  for (let i = folders.length - 1; i >= 0; i -= 1) {
    const to = folders[i].to;
    if (to && to.split(/[?#]/)[0] !== pathname) return to;
  }
  return null;
}

function Breadcrumb({ roleKey, path }) {
  const [full, setFull] = useState(false);
  const parts = crumbParts(roleKey, path);
  const last = parts[parts.length - 1];
  const folders = parts.slice(0, -1);
  return (
    <nav className={`bc ${full ? 'full' : ''}`.trim()} aria-label="You are here">
      <span className="drv mid">C:\</span>
      {folders.map((part, index) => (
        <Fragment key={`${part.label}-${index}`}>
          {part.to ? (
            <Link className="mid" to={part.to}>
              {part.label}
            </Link>
          ) : (
            <span className="mid">{part.label}</span>
          )}
          <span className="sep mid">\</span>
        </Fragment>
      ))}
      {folders.length > 0 && (
        <>
          <button type="button" className="more" aria-label="Show the full path" onClick={() => setFull(true)}>
            …
          </button>
          <span className="sep more-sep">\</span>
        </>
      )}
      {last && <b aria-current="page">{last.label}</b>}
    </nav>
  );
}

function Menu({ roleKey, counts, railed }) {
  const location = useLocation();
  const currentTerm = useCurrentTerm(roleKey === 'administrator');
  const { students, enabled: recentsOn } = useRecentStudents();
  const recordPath = RECORD_PATH[roleKey];
  const resolve = (to) => (to === 'current-term' ? (currentTerm ? `/admin/terms/${encodeURIComponent(currentTerm._id || currentTerm.id)}/edit` : null) : to);

  return (
    <div className="nav">
      {(MENUS[roleKey] || []).map((group) => {
        if (group.recents) {
          if (!recentsOn || railed || !recordPath || students.length === 0) return null;
          return (
            <Fragment key={group.group}>
              <span className="grp">{group.group}</span>
              {students.map((s) => {
                const to = recordPath(s.id);
                const here = location.pathname === to || location.pathname.startsWith(`${to}/`);
                const name = s.studentId ? `${s.name} · ${s.studentId}` : s.name;
                return (
                  <Link key={s.id} className={`rec ${here ? 'on' : ''}`.trim()} to={to} title={name} aria-label={name} aria-current={here ? 'page' : undefined}>
                    <i className="ic ic-user" aria-hidden="true" />
                    <span className="nm">{s.name}</span>
                  </Link>
                );
              })}
            </Fragment>
          );
        }
        return (
          <Fragment key={group.group}>
            <span className="grp">{group.group}</span>
            {group.items.map((item) => {
              const on = itemActive(item, location.pathname);
              const subOn = on ? activeSub(item, location) : null;
              return (
                <Fragment key={item.label}>
                  <Link className={on ? 'on' : ''} to={item.to} title={item.label} aria-current={on && subOn == null ? 'page' : undefined}>
                    <i className={`ic ic-${item.icon}`} aria-hidden="true" />
                    <span className="lb">{item.label}</span>
                    <Count n={item.count ? counts[item.count] : 0} label="waiting on you" />
                  </Link>
                  {(item.subs || []).map((sub, index) => {
                    const to = resolve(sub.to);
                    if (!to) return null;
                    const here = index === subOn;
                    if (sub.onlyHere && !here) return null;
                    return (
                      <Link
                        key={sub.label}
                        className={`subi ${here ? 'on' : ''}`.trim()}
                        to={sub.onlyHere ? location.pathname : to}
                        aria-current={here ? 'page' : undefined}
                      >
                        {sub.label}
                        <Count n={sub.count ? counts[sub.count] : 0} />
                      </Link>
                    );
                  })}
                </Fragment>
              );
            })}
          </Fragment>
        );
      })}
    </div>
  );
}

export default function Shell(props) {
  const section = useRecordSection();
  if (section) return props.children;
  return <ShellFrame {...props} />;
}

function ShellFrame({ path = [], showBack = true, backTo, onBack, help, children }) {
  const { user, logout } = useAuth();
  const unread = useUnreadNotifications(Boolean(user));
  const { counts } = useMenuCounts();
  const navigate = useNavigate();
  const location = useLocation();
  const roleKey = getRoleKey(user);
  const currentTerm = useCurrentTerm(Boolean(user));
  const termLabel = currentTerm ? termName(currentTerm).toUpperCase() : '';
  const phone = useMedia(PHONE);
  const [railPref, setRailPref] = useState(readRail);
  const railed = railPref && !phone;
  const [drawer, setDrawer] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpHeld, setHelpHeld] = useState(false);

  useEffect(() => {
    const idx = window.history.state?.idx;
    if (typeof idx === 'number') visited.set(idx, location.pathname + location.search);
  }, [location.pathname, location.search]);

  useEffect(() => {
    setDrawer(false);
    setHelpOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!location.hash) return undefined;
    const id = decodeURIComponent(location.hash.slice(1));
    const timer = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 60);
    return () => clearTimeout(timer);
  }, [location.hash, location.pathname]);

  useEffect(() => {
    if (!helpOpen || helpHeld) return undefined;
    const timer = setTimeout(() => setHelpOpen(false), TIP_MS);
    return () => clearTimeout(timer);
  }, [helpOpen, helpHeld]);

  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const toggleRail = () => {
    const next = !railPref;
    setRailPref(next);
    try {
      localStorage.setItem(OPEN_KEY, next ? '0' : '1');
    } catch {
      return;
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const isHome = location.pathname === getHomePath(roleKey);
  const parent = backTo || parentOf(roleKey, path, location.pathname);
  const topLevel = !backTo && isMenuPage(roleKey, location.pathname);
  const goBack = () => {
    const idx = window.history.state?.idx;
    const previous = typeof idx === 'number' ? visited.get(idx - 1) : null;
    if (previous && previous.split('?')[0] === parent.split(/[?#]/)[0]) navigate(-1);
    else navigate(parent);
  };
  const back = showBack && !isHome && !topLevel && parent ? () => (onBack ? onBack(goBack) : goBack()) : null;
  const bellLabel = unread > 0 ? `Notifications, ${unread} unread` : 'Notifications';

  return (
    <ShellContext.Provider value={{ back }}>
      <div className={`app ${railed ? 'rail' : ''} ${drawer ? 'drawer' : ''}`.replace(/\s+/g, ' ').trim()}>
        <header className="menubar">
          <button
            type="button"
            className="icon-btn mnu"
            aria-label={(phone ? drawer : !railed) ? 'Close the menu' : 'Open the menu'}
            aria-expanded={phone ? drawer : !railed}
            onClick={phone ? () => setDrawer((open) => !open) : toggleRail}
          >
            <span className="burger" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </button>
          <div className="logo">
            <span className="lg" />
            <span className="lt">CAMPUS/OS</span>
          </div>
          {termLabel && <div className="term">{termLabel}</div>}
          <Breadcrumb key={location.pathname} roleKey={roleKey} path={path} />
          {FRIEND_ROLES.includes(roleKey) && <FriendsMenu count={counts.friendRequests || 0} />}
          <Link className="icon-btn" to="/alerts" aria-label={bellLabel}>
            <i className="ic ic-bell" aria-hidden="true" />
            {unread > 0 && <span className="bd">{unread}</span>}
          </Link>
          <Link className="who who-link" to="/profile" aria-label={`My profile: ${user?.fullName || ''}`}>
            <b>{user?.fullName}</b>
            <span>{ROLE_LABELS[roleKey]}</span>
          </Link>
          <button type="button" className="btn" onClick={handleLogout}>
            <i className="ic ic-lock" aria-hidden="true" />
            Log out
          </button>
        </header>

        <aside className="side" aria-hidden={phone && !drawer ? true : undefined}>
          <nav className="win" aria-label="Main menu">
            <div className="win-t side-t">
              <span className="t">Menu</span>
              {phone && (
                <button type="button" className="tg" aria-label="Close the menu" onClick={() => setDrawer(false)}>
                  × Close
                </button>
              )}
            </div>
            <Menu roleKey={roleKey} counts={counts} railed={railed} />
          </nav>
          {help && (
            <div className="flopw">
              <button type="button" className="flop" aria-expanded={helpOpen} onClick={() => setHelpOpen((open) => !open)}>
                <Floppy size={40} />
                <span className="lb">Ask Floppy about this page</span>
              </button>
              {helpOpen && (
                <div
                  className="flop-tip"
                  role="note"
                  onMouseEnter={() => setHelpHeld(true)}
                  onMouseLeave={() => setHelpHeld(false)}
                  onFocus={() => setHelpHeld(true)}
                  onBlur={() => setHelpHeld(false)}
                >
                  <b>Floppy&apos;s tip</b>
                  <span>{help}</span>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setHelpOpen(false);
                      setHelpHeld(false);
                    }}
                  >
                    Got it
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="drw">
            <b>
              {user?.fullName} · {ROLE_LABELS[roleKey]}
            </b>
            {termLabel && <span>{termName(currentTerm)}</span>}
            <button type="button" className="btn" onClick={handleLogout}>
              <i className="ic ic-lock" aria-hidden="true" />
              Log out
            </button>
          </div>
        </aside>
        {drawer && <button type="button" className="scrim" aria-label="Close the menu" onClick={() => setDrawer(false)} />}

        <main className="main">{children}</main>
      </div>
    </ShellContext.Provider>
  );
}
