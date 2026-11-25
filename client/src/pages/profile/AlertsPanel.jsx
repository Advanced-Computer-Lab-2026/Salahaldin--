import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import FilterBar, { ResultCaption } from '../../components/ui/FilterBar.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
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
  const shown = notifications
    .filter((n) => show !== 'unread' || !n.isRead)
    .filter((n) => !category || n.category === category);

  const markRead = async (notification) => {
    setBusyId(notification._id);
    setError('');
    try {
      await notificationsApi.markRead(notification._id);
      setList((prev) => ({ ...prev, data: prev.data.map((n) => (n._id === notification._id ? { ...n, isRead: true } : n)) }));
      notifyNotificationsChanged();
    } catch (err) {
      setError(`That notification was not marked as read. ${err.message}`);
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
      setError(`Your notifications were not marked as read. ${err.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const columns = [
    {
      key: 'state',
      header: 'Status',
      width: '120px',
      render: (n) => <span className={`chip ${n.isRead ? '' : 'amber'}`.trim()}>{n.isRead ? 'Read' : 'Unread'}</span>
    },
    {
      key: 'message',
      header: 'Notification',
      width: 'minmax(0,1fr)',
      render: (n) => (
        <span>
          {n.message}
          <span className="sub">
            {n.label} · {CATEGORIES[n.category]}
          </span>
        </span>
      )
    },
    {
      key: 'when',
      header: 'Received',
      width: '190px',
      render: (n) => <span title={formatDateTime(n.createdAt)}>{formatRelative(n.createdAt)}</span>
    },
    {
      key: 'action',
      header: '',
      width: '230px',
      render: (n) => (
        <span className="row wrap alerts-actions">
          {n.to && (
            <Link className="btn sm" to={n.to} onClick={() => !n.isRead && notificationsApi.markRead(n._id).then(notifyNotificationsChanged, () => {})} aria-label={`Open: ${n.message}`}>
              Open
              <i className="ic ic-left alerts-next" aria-hidden="true" />
            </Link>
          )}
          {!n.isRead && (
            <button type="button" className="btn sm" onClick={() => markRead(n)} disabled={busyId !== null} aria-label={`Mark as read: ${n.message}`}>
              <i className="ic ic-check" aria-hidden="true" />
              {busyId === n._id ? 'Saving' : 'Mark read'}
            </button>
          )}
          {n.isRead && !n.to && <span className="mut">—</span>}
        </span>
      )
    }
  ];

  return (
    <>
      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load your notifications</b>
            <span>{list.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {list.status !== 'error' && (
        <Window
          label="My notifications"
          bodyClassName={null}
          footer={
            <>
              <span className="sp" />
              {list.status === 'ready' && unreadCount === 0 && (
                <ReasonBox id="alerts-mark-why">{notifications.length > 0 ? 'Everything is already read' : 'Nothing to mark yet'}</ReasonBox>
              )}
              <button
                type="button"
                className="btn pri"
                onClick={markAllRead}
                disabled={busyId !== null || unreadCount === 0}
                aria-describedby={list.status === 'ready' && unreadCount === 0 ? 'alerts-mark-why' : undefined}
              >
                <i className="ic ic-check" aria-hidden="true" />
                {busyId === 'all' ? 'Saving…' : 'Mark all as read'}
              </button>
            </>
          }
        >
          <FilterBar
            id="alerts"
            views={{
              label: 'Show',
              value: show,
              options: [
                { value: 'all', label: 'All', count: notifications.length },
                { value: 'unread', label: 'Unread', count: unreadCount }
              ],
              onChange: setShow
            }}
            filters={
              categories.length > 1
                ? [
                    {
                      key: 'category',
                      label: 'Type',
                      inline: true,
                      value: category,
                      options: categories.map((key) => ({ value: key, label: `${CATEGORIES[key]} (${notifications.filter((n) => n.category === key).length})` })),
                      chip: (value) => CATEGORIES[value],
                      onChange: setCategory
                    }
                  ]
                : []
            }
            onClearAll={() => setCategory('')}
          />
          {list.status !== 'loading' && <ResultCaption shown={shown.length} total={notifications.length} noun={notifications.length === 1 ? 'notification' : 'notifications'} extra={unreadCount ? `${unreadCount} unread` : null} />}

          {error && (
            <div className="win-b">
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div>{error}</div>
              </div>
            </div>
          )}

          <DataTable
            label="My notifications"
            className="alerts-table"
            columns={columns}
            rows={shown}
            getRowKey={(n) => n._id}
            loading={list.status === 'loading'}
            emptyTitle={category ? 'Nothing here' : show === 'unread' && notifications.length ? 'All caught up' : 'No notifications'}
            emptyMessage={
              category
                ? `No ${show === 'unread' ? 'unread ' : ''}${CATEGORIES[category].toLowerCase()} notifications. Clear the type to see the rest.`
                : show === 'unread' && notifications.length
                  ? 'You have read every notification. Switch to All to see them again.'
                  : 'Updates about your schedule, requests and deadlines will appear here.'
            }
          />
        </Window>
      )}

      <Toast message={toast} onClose={closeToast} />
    </>
  );
}
