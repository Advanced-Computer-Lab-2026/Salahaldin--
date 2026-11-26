import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHead from '../../components/ui/PageHead.jsx';
import Dropdown from '../../components/ui/Dropdown.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import Toast from '../../components/ui/Toast.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { notificationsApi } from '../../services/notificationsApi.js';
import { notifyNotificationsChanged } from '../../state/useUnreadNotifications.js';
import { CATEGORIES, describeNotification } from '../../utils/notificationTypes.js';
import { formatDateTime, formatRelative } from '../../utils/formatDate.js';

export default function AlertsPanel() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [show, setShow] = useState('all');
  const [category, setCategory] = useState('');
  const [order, setOrder] = useState('new');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    notificationsApi
      .mine({ signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const notifications = useMemo(() => list.data.map((n) => ({ ...n, ...describeNotification(n, roleKey) })), [list.data, roleKey]);
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const categories = Object.keys(CATEGORIES).filter((key) => notifications.some((n) => n.category === key));
  const shown = notifications.filter((n) => show !== 'unread' || !n.isRead).filter((n) => !category || n.category === category);

  const markRead = async (notification) => {
    setBusyId(notification._id);
    setError('');
    try {
      await notificationsApi.markRead(notification._id);
      setList((prev) => ({ ...prev, data: prev.data.map((n) => (n._id === notification._id ? { ...n, isRead: true } : n)) }));
      notifyNotificationsChanged();
    } catch (err) {
      setError(`That notification was not marked as read. ${cleanMessage(err.message)}`);
    } finally {
      setBusyId(null);
    }
  };

  const markAllRead = async () => {
    setBusyId('all');
    setError('');
    try {
      const result = await notificationsApi.markAllRead();
      setList((prev) => ({ ...prev, data: prev.data.map((n) => ({ ...n, isRead: true })) }));
      notifyNotificationsChanged();
      const count = result?.markedAsRead ?? unreadCount;
      setToast(`${count} ${count === 1 ? 'notification' : 'notifications'} marked as read.`);
    } catch (err) {
      setError(`Your notifications were not marked as read. ${cleanMessage(err.message)}`);
    } finally {
      setBusyId(null);
    }
  };

  const ordered = [...shown].sort((x, y) => (Date.parse(y.createdAt) - Date.parse(x.createdAt)) * (order === 'old' ? -1 : 1));
  const openLink = (n) => () => {
    if (!n.isRead) notificationsApi.markRead(n._id).then(notifyNotificationsChanged, () => {});
  };

  return (
    <>
      <PageHead
        title="Alerts"
        subtitle="Your notifications"
        actions={
          <>
            {list.status === 'ready' && unreadCount === 0 && (
              <span className="why" id="alerts-mark-why">
                {notifications.length > 0 ? 'Everything is already read' : 'Nothing to mark yet'}
              </span>
            )}
            <button
              type="button"
              className="btn"
              onClick={markAllRead}
              disabled={busyId !== null || unreadCount === 0}
              aria-describedby={list.status === 'ready' && unreadCount === 0 ? 'alerts-mark-why' : undefined}
            >
              {busyId === 'all' ? 'Saving…' : 'Mark all read'}
            </button>
          </>
        }
      />

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load your notifications</b>
            <span>{cleanMessage(list.error)}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {list.status !== 'error' && (
        <section className="win" aria-label="My notifications">
          <div className="rescap row wrap al-cap">
            <div className="qseg" role="group" aria-label="Show">
              {[
                ['all', 'All', notifications.length],
                ['unread', 'Unread', unreadCount]
              ].map(([key, label, n]) => (
                <button key={key} type="button" className={show === key ? 'on' : ''} aria-pressed={show === key} onClick={() => setShow(key)}>
                  {label}
                  {n > 0 && <span className="c">{n}</span>}
                </button>
              ))}
            </div>
            {categories.length > 1 && (
              <Dropdown
                id="alerts-type"
                label="Type"
                prefix
                value={category}
                options={categories.map((key) => ({ value: key, label: CATEGORIES[key] }))}
                onChange={setCategory}
              />
            )}
            <span className="sp" />
            <span className="mut">Sort</span>
            <div className="qseg" role="group" aria-label="Sort">
              {[
                ['new', 'Newest first'],
                ['old', 'Oldest first']
              ].map(([key, label]) => (
                <button key={key} type="button" className={order === key ? 'on' : ''} aria-pressed={order === key} onClick={() => setOrder(key)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="alert al-in" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>{cleanMessage(error)}</div>
            </div>
          )}

          {list.status === 'loading' && (
            <p className="px al-in" role="status">
              Loading
              <span className="cur" />
            </p>
          )}

          {list.status === 'ready' && ordered.length === 0 && (
            <div className="empty al-in">
              <b className="px">{category ? 'Nothing here' : show === 'unread' && notifications.length ? 'All caught up' : 'No notifications'}</b>
              <br />
              {category
                ? 'Clear the type to see the rest.'
                : show === 'unread' && notifications.length
                  ? 'You have read every notification. Switch to All to see them again.'
                  : 'Updates about your schedule, requests and deadlines will appear here.'}
            </div>
          )}

          {ordered.length > 0 && (
            <div className="tapes">
              {ordered.map((n) => (
                <div key={n._id} className={n.isRead ? 'tape' : 'tape un'}>
                  <span className="tp-dot" aria-label={n.isRead ? 'Read' : 'Unread'} />
                  <div className="tp-b">
                    {n.to ? (
                      <Link className="tp-t" to={n.to} onClick={openLink(n)}>
                        {n.label} →
                      </Link>
                    ) : (
                      <b className="tp-t">{n.label}</b>
                    )}
                    <span>{n.message}</span>
                  </div>
                  <span className="tp-w" title={formatRelative(n.createdAt)}>
                    {formatDateTime(n.createdAt)}
                  </span>
                  {n.isRead ? (
                    <span />
                  ) : (
                    <span className="tp-a">
                      <button type="button" className="btn sm" onClick={() => markRead(n)} disabled={busyId !== null} aria-label={`Mark as read: ${n.message}`}>
                        {busyId === n._id ? 'Saving' : 'Mark read'}
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <Toast message={toast} onClose={closeToast} />
    </>
  );
}
