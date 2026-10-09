import { useEffect, useState } from 'react';
import { notificationsApi } from '../services/notificationsApi.js';

// req 5: the unread count on the top-bar bell and the "Alerts & profile" menu item, on every page.
// Shell uses this hook; the Alerts tab calls notifyNotificationsChanged() after marking something read,
// so the bell updates straight away instead of on the next page.

const CHANGED = 'usms:notifications-changed';

export function notifyNotificationsChanged() {
  window.dispatchEvent(new Event(CHANGED));
}

export function useUnreadNotifications(enabled = true) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let controller;
    const load = () => {
      controller?.abort();
      controller = new AbortController();
      notificationsApi
        .unreadCount({ signal: controller.signal })
        .then((data) => setUnread(Number.isInteger(data?.unreadCount) ? data.unreadCount : 0))
        // A missing count must never break the page around it.
        .catch(() => {});
    };
    load();
    window.addEventListener(CHANGED, load);
    return () => {
      window.removeEventListener(CHANGED, load);
      controller?.abort();
    };
  }, [enabled]);

  return unread;
}
