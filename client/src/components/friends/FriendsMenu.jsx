import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import EmptyState from '../ui/EmptyState.jsx';
import { friendsApi } from '../../services/friendsApi.js';
import { useMenuCounts } from '../../state/MenuCounts.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { friendLine, requestsWaiting } from '../../utils/friends.js';
import './FriendsMenu.css';

// The friends button in the top bar, next to the bell (students only): a badge with the friend requests received,
// and a panel with all my friends. Each friend opens their page; the Friends page has the requests.
export default function FriendsMenu({ count = 0 }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ status: 'loading', friends: [], incoming: 0, error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();
  const location = useLocation();
  const { refreshCounts } = useMenuCounts();

  const close = useCallback((focusButton) => {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) close(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') close(true);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setView((current) => ({ ...current, status: 'loading', error: '' }));
    friendsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const friends = Array.isArray(data?.friends) ? data.friends : [];
        const incoming = data?.counts?.incoming ?? (Array.isArray(data?.incoming) ? data.incoming.length : 0);
        setView({ status: 'ready', friends, incoming, error: '' });
        if (incoming !== count) refreshCounts();
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setView({ status: 'error', friends: [], incoming: 0, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [open, loadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const label = count > 0 ? `Friends, ${requestsWaiting(count)}` : 'Friends';

  return (
    <div className="frm" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`icon-btn ${open ? 'on' : ''}`.trim()}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <i className="ic ic-users" aria-hidden="true" />
        {count > 0 && <span className="bd">{count}</span>}
      </button>

      {open && (
        <section id={panelId} className="win frm-p" aria-label="My friends">
          <div className="win-t">
            <span className="t">
              <i className="ic ic-users" aria-hidden="true" />
              My friends
            </span>
            <button type="button" className="btn sm u-ml-auto" aria-label="Close" onClick={() => close(true)}>
              <i className="ic ic-x" aria-hidden="true" />
            </button>
          </div>

          {view.status === 'loading' && (
            <p className="px frm-loading" role="status">
              Loading
              <span className="cur" />
            </p>
          )}

          {view.status === 'error' && (
            <div className="alert frm-alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col frm-alert-t">
                <b className="px">Could not load your friends</b>
                <span>{view.error}</span>
                <div>
                  <button type="button" className="btn sm" onClick={() => setLoadKey((k) => k + 1)}>
                    Try again
                  </button>
                </div>
              </div>
            </div>
          )}

          {view.status === 'ready' && (
            <>
              {view.incoming > 0 && (
                <Link className="frm-wait" to="/friends#requests-received">
                  <span>{requestsWaiting(view.incoming)}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
              {view.friends.length === 0 ? (
                <EmptyState
                  className="frm-es"
                  mood="asleep"
                  title="No friends yet"
                  action={
                    <Link className="btn sm" to="/friends">
                      Friends page →
                    </Link>
                  }
                />
              ) : (
                <ul className="frm-list" aria-label={`${view.friends.length} ${view.friends.length === 1 ? 'friend' : 'friends'}`}>
                  {view.friends.map((row) => (
                    <li key={row.id}>
                      <Link className="frm-row" to={`/friends/${encodeURIComponent(row.friend._id)}`}>
                        <span className="frm-who">
                          <b className="nm">{row.friend.fullName}</b>
                          <span className="sub">{friendLine(row.friend)}</span>
                        </span>
                        <span className="go" aria-hidden="true">
                          <i className="ic ic-up" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {view.friends.length > 0 && (
                <div className="frm-foot">
                  <Link className="btn sm" to="/friends">
                    Friends page →
                  </Link>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
