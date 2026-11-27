import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Toast from '../../components/ui/Toast.jsx';
import ListToolbar from '../../components/s3/ListToolbar.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import useFitRows from '../../components/s3/useFitRows.js';
import '../../components/s3/s3.css';
import './AlertsPanel.css';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { notificationsApi } from '../../services/notificationsApi.js';
import { notifyNotificationsChanged } from '../../state/useUnreadNotifications.js';
import { CATEGORIES, describeNotification } from '../../utils/notificationTypes.js';
import { formatDateTime, formatRelative } from '../../utils/formatDate.js';
import { fuzzyMatch } from '../../utils/s3search.js';

/* Board 24b: alerts in the section 3 list style. Rendered inside a `.s3` page. */
export default function AlertsPanel() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const roleKey = getRoleKey(user);
  const bodyRef = useRef(null);
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [show, setShow] = useState('');
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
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
  const base = notifications.filter((n) => (!q.trim() || fuzzyMatch(q, `${n.message} ${n.label}`)) && (!category || n.category === category));
  const shown = base.filter((n) => show !== 'unread' || !n.isRead);

  useFitRows(bodyRef, [shown.length, list.status]);

  const markRead = async (n) => {
    if (busyId) return;
    setBusyId(n._id);
    setError('');
    try {
      await notificationsApi.markRead(n._id);
      setList((prev) => ({ ...prev, data: prev.data.map((x) => (x._id === n._id ? { ...x, isRead: true } : x)) }));
      notifyNotificationsChanged();
    } catch (err) {
      setError(`That notification was not marked as read. ${err.message}`);
    } finally {
      setBusyId(null);
    }
  };

  /* Shown in the toolbar only while something is unread. */
  const markAllRead = async () => {
    if (busyId || unreadCount === 0) return;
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

  // The whole row is the action: it opens the alert's page (and marks it read), or just marks it read.
  const open = (n) => {
    if (!n.to) {
      if (!n.isRead) markRead(n);
      return;
    }
    if (!n.isRead) notificationsApi.markRead(n._id).then(notifyNotificationsChanged, () => {});
    navigate(n.to);
  };

  const chips = [];
  if (q.trim()) chips.push({ key: 'q', label: `Search: ${q.trim()}` });
  if (category) chips.push({ key: 'category', label: `Type: ${CATEGORIES[category]}` });

  let body;
  if (list.status === 'error') {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        }
      >
        Your notifications could not load. {list.error}
      </S3State>
    );
  } else if (list.status === 'loading') {
    body = (
      <p className="cap" role="status">
        <span>Loading notifications…</span>
      </p>
    );
  } else if (notifications.length === 0) {
    body = <S3State mood="asleep">No notifications yet. Updates about your schedule, requests and deadlines will appear here.</S3State>;
  } else if (shown.length === 0) {
    body =
      show === 'unread' && !q.trim() && !category ? (
        <S3State mood="happy">All caught up: you have read every notification.</S3State>
      ) : (
        <S3State
          mood="asleep"
          action={
            <button
              type="button"
              className="btn"
              onClick={() => {
                setQ('');
                setCategory('');
                setShow('');
              }}
            >
              Clear all
            </button>
          }
        >
          No notification matches these filters.
        </S3State>
      );
  } else {
    body = (
      <div className="tbl tt al">
        <div className="th" role="row">
          <span>Notification</span>
          <span>Received</span>
          <span />
        </div>
        <div className="tt-body" ref={bodyRef} tabIndex={0} role="region" aria-label="Notifications, scrolls">
          {shown.map((n) => {
            const clickable = Boolean(n.to) || !n.isRead;
            const label = n.to ? `Open: ${n.message}` : `Mark as read: ${n.message}`;
            const inner = (
              <>
                <div className="tt-nm">
                  <b>
                    {!n.isRead && <span className="al-dot" aria-label="Unread" />}
                    {n.message}
                  </b>
                  {n.label && <span>{n.label}</span>}
                </div>
                <div className="tt-dl c-wh">
                  <span className="tt-k">Received</span>
                  <span title={formatDateTime(n.createdAt)}>{formatRelative(n.createdAt)}</span>
                </div>
                {n.to ? (
                  <span className="gobox" aria-hidden="true">
                    ›
                  </span>
                ) : (
                  <span />
                )}
              </>
            );
            return clickable ? (
              <button
                type="button"
                key={n._id}
                className={`tr al-row${n.isRead ? ' al-read' : ''}`}
                onClick={() => open(n)}
                aria-label={label}
                disabled={busyId === n._id}
              >
                {inner}
              </button>
            ) : (
              <div className="tr al-read" key={n._id}>
                {inner}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <>
      <section className="win" aria-label="Notifications">
        {list.status !== 'error' && (
          <>
            <ListToolbar
              searchLabel="Search notifications"
              placeholder="Search, e.g. swap or deadline"
              query={q}
              onQuery={setQ}
              filterCount={category ? 1 : 0}
              panel={
                categories.length > 1 ? (
                  <div className="field">
                    <label htmlFor="al-type">Type</label>
                    <select id="al-type" value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="">Any type</option>
                      {categories.map((key) => (
                        <option key={key} value={key}>
                          {CATEGORIES[key]}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null
              }
              views={[
                { value: '', label: 'All', count: base.length },
                { value: 'unread', label: 'Unread', count: base.filter((n) => !n.isRead).length }
              ]}
              view={show}
              onView={setShow}
              viewsLabel="Show notifications"
              chips={chips}
              onClearChip={(k) => (k === 'q' ? setQ('') : setCategory(''))}
              onClearAll={() => {
                setQ('');
                setCategory('');
              }}
              right={
                list.status === 'ready' && unreadCount > 0 ? (
                  <button type="button" className="btn sm al-all" onClick={markAllRead} disabled={busyId === 'all'}>
                    <i className="ic ic-check" aria-hidden="true" />
                    {busyId === 'all' ? 'Saving…' : 'Mark all as read'}
                  </button>
                ) : null
              }
            />
          </>
        )}
        {error && (
          <div className="notice" role="alert">
            <i className="ic ic-warn" aria-hidden="true" />
            {error}
          </div>
        )}
        {body}
      </section>

      <Toast message={toast} onClose={closeToast} />
    </>
  );
}
