import { apiClient } from './apiClient.js';

export const NOTIFICATION_TYPE_LABELS = Object.freeze({
  high_intent: 'High intent account',
  lead_assigned: 'Lead assigned',
  task_reminder: 'Task reminder',
  lead_status_changed: 'Lead status changed',
  campaign_target_reached: 'Campaign target reached',
  ownerless_website_lead: 'Ownerless website lead',
});

export async function listNotifications(params = {}) {
  const cleaned = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      cleaned[key] = value;
    }
  }
  const payload = await apiClient.get('/notifications', { params: cleaned });
  return {
    items: payload.data.items || [],
    pagination: payload.meta?.pagination || null,
    unreadCount: payload.meta?.unreadCount ?? 0,
  };
}

export async function markNotificationRead(id) {
  const payload = await apiClient.patch(`/notifications/${id}/read`, {});
  return payload.data.notification;
}

export async function markAllNotificationsRead() {
  const payload = await apiClient.patch('/notifications/read-all', {});
  return payload.data;
}
