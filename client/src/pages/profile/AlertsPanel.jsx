import { useCallback, useEffect, useState } from 'react';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { notificationsApi } from '../../services/notificationsApi.js';
import { notifyNotificationsChanged } from '../../state/useUnreadNotifications.js';
import { formatDateTime, formatRelative } from '../../utils/formatDate.js';

// req 5: my in-app notifications (every role), newest first, and marking them as read one by one or all at once.
// The server only ever returns and changes the logged-in user's own notifications.

// "ScheduleReadyForReview" -> "Schedule ready for review"
const typeLabel = (type = '') => {
  const words = type.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export default function AlertsPanel() {
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [show, setShow] = useState('all');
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

  const notifications = list.data;
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const shown = show === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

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
          <span className="sub">{typeLabel(n.type)}</span>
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
      width: '150px',
      render: (n) =>
        n.isRead ? (
          <span className="mut">—</span>
        ) : (
          <button type="button" className="btn sm" onClick={() => markRead(n)} disabled={busyId !== null} aria-label={`Mark as read: ${n.message}`}>
            <i className="ic ic-check" aria-hidden="true" />
            {busyId === n._id ? 'Saving' : 'Mark read'}
          </button>
        )
    }
  ];

  return (
    <>
      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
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
          title="INBOX.DB"
          icon="bell"
          bodyClassName="win-b col"
          footer={
            <>
              <span className="mut" aria-live="polite">
                {list.status === 'loading'
                  ? 'Loading…'
                  : `${notifications.length} ${notifications.length === 1 ? 'notification' : 'notifications'} · ${unreadCount} unread`}
              </span>
              <span className="sp" />
              {list.status === 'ready' && unreadCount === 0 && (
                <span className="help">{notifications.length > 0 ? 'Everything is already read.' : 'Nothing to mark yet.'}</span>
              )}
              <button type="button" className="btn pri" onClick={markAllRead} disabled={busyId !== null || unreadCount === 0}>
                <i className="ic ic-check" aria-hidden="true" />
                {busyId === 'all' ? 'Saving…' : 'Mark all as read'}
              </button>
            </>
          }
        >
          <div className="seg" role="group" aria-label="Show">
            <button type="button" className={show === 'all' ? 'on' : ''} aria-pressed={show === 'all'} onClick={() => setShow('all')}>
              All ({notifications.length})
            </button>
            <button type="button" className={show === 'unread' ? 'on' : ''} aria-pressed={show === 'unread'} onClick={() => setShow('unread')}>
              Unread ({unreadCount})
            </button>
          </div>

          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>{error}</div>
            </div>
          )}

          <DataTable
            label="My notifications"
            className="alerts-table"
            columns={columns}
            rows={shown}
            getRowKey={(n) => n._id}
            loading={list.status === 'loading'}
            emptyTitle={show === 'unread' && notifications.length ? 'All caught up' : 'No notifications'}
            emptyMessage={
              show === 'unread' && notifications.length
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
