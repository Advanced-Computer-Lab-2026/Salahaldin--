import { api } from './api.js';

/*
 * In-app notifications (req 5), for every role. A user only ever sees and changes their own.
 *
 * GET   /api/notifications/mine                -> [{ _id, recipient, type, message, isRead, createdAt, updatedAt }]
 *                                                  newest first. `type` is a trigger event, e.g. "ScheduleReadyForReview".
 * PATCH /api/notifications/mine/read-all       -> { markedAsRead: <how many were unread> }
 * PATCH /api/notifications/:id/read            -> the notification, now read (already-read ones are returned as they are)
 *   403 for someone else's notification, 404 for an unknown id.
 */
export const notificationsApi = {
  mine: (options) => api.get('/notifications/mine', options),
  unreadCount: (options) => api.get('/notifications/mine/unread-count', options),
  markRead: (id, options) => api.patch(`/notifications/${id}/read`, undefined, options),
  markAllRead: (options) => api.patch('/notifications/mine/read-all', undefined, options)
};