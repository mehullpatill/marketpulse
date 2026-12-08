import { describe, expect, it, vi } from 'vitest';
import {
  applyIncomingNotificationState,
  applyNotificationReadState,
} from '../../src/context/NotificationsContext.jsx';
import { canViewActivities, listActivities } from '../../src/services/activitiesApi.js';
import { apiClient } from '../../src/services/apiClient.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../src/services/notificationsApi.js';
import { ROLES, getNavItemsForRole } from '../../src/utils/navigation.js';

describe('Batch 1 CRM features — Notifications, Activities & Dashboard nav', () => {
  it('enforces activity read visibility rule and sends clean query params', async () => {
    expect(canViewActivities(ROLES.ADMIN)).toBe(true);
    expect(canViewActivities(ROLES.SALES_MANAGER)).toBe(true);
    expect(canViewActivities(ROLES.SALES_REP)).toBe(true);
    expect(canViewActivities(ROLES.MARKETING_MANAGER)).toBe(false);

    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: { items: [{ id: 'a1', eventType: 'pricing_page_visit' }] },
      meta: { pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } },
    });

    const result = await listActivities({ companyId: 'c1', visitorId: '' });
    expect(getSpy).toHaveBeenCalledWith('/activities', { params: { companyId: 'c1' } });
    expect(result.items).toHaveLength(1);
    getSpy.mockRestore();
  });

  it('calls notification endpoints cleanly and avoids negative unreadCount in socket state updates', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: { items: [{ id: 'n1', title: 'High Intent', readAt: null }] },
      meta: {
        pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
        unreadCount: 1,
      },
    });
    const patchSpy = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValueOnce({ data: { notification: { id: 'n1', readAt: '2026-12-09T00:00:00.000Z' } } })
      .mockResolvedValueOnce({ data: { markedCount: 1 } });

    const listRes = await listNotifications({ unreadOnly: 'true', type: '' });
    expect(getSpy).toHaveBeenCalledWith('/notifications', { params: { unreadOnly: 'true' } });
    expect(listRes.unreadCount).toBe(1);

    await markNotificationRead('n1');
    await markAllNotificationsRead();
    expect(patchSpy).toHaveBeenNthCalledWith(1, '/notifications/n1/read', {});
    expect(patchSpy).toHaveBeenNthCalledWith(2, '/notifications/read-all', {});

    getSpy.mockRestore();
    patchSpy.mockRestore();

    let state = { items: [], pagination: null, unreadCount: 0 };
    const incoming = { id: 'n2', title: 'Lead Assigned', readAt: null };
    state = applyIncomingNotificationState(state, incoming);
    // Duplicate socket event does not double-count
    state = applyIncomingNotificationState(state, incoming);
    expect(state.items).toHaveLength(1);
    expect(state.unreadCount).toBe(1);

    // Mark read twice safely clamps at 0
    state = applyNotificationReadState(state, { id: 'n2', readAt: '2026-12-09T01:00:00.000Z' });
    state = applyNotificationReadState(state, { id: 'n2', readAt: '2026-12-09T01:00:00.000Z' });
    expect(state.unreadCount).toBe(0);
    expect(state.items[0].readAt).toBe('2026-12-09T01:00:00.000Z');
  });

  it('includes /app/notifications for all four CRM roles', () => {
    for (const role of Object.values(ROLES)) {
      const nav = getNavItemsForRole(role);
      expect(nav.find((item) => item.to === '/app/notifications')?.implemented).toBe(true);
    }
  });
});
