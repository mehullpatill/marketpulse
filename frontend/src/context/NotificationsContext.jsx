import { createContext, useCallback, useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationsApi.js';
import { subscribeSocketNotifications } from '../services/socketClient.js';

export const NotificationsContext = createContext(null);

export function applyIncomingNotificationState(state, notification) {
  if (!notification?.id) return state;
  const exists = state.items.some((item) => item.id === notification.id);
  if (exists) return state;
  const unreadIncrement = notification.readAt ? 0 : 1;
  return {
    ...state,
    items: [notification, ...state.items].slice(0, 20),
    unreadCount: state.unreadCount + unreadIncrement,
  };
}

export function applyNotificationReadState(state, { id, readAt }) {
  if (!id) return state;
  let decremented = 0;
  const items = state.items.map((item) => {
    if (item.id !== id) return item;
    if (!item.readAt && readAt) {
      decremented = 1;
    }
    return { ...item, readAt: readAt || item.readAt };
  });
  return {
    ...state,
    items,
    unreadCount: Math.max(0, state.unreadCount - decremented),
  };
}

export function NotificationsProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [state, setState] = useState({
    items: [],
    pagination: null,
    unreadCount: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isActiveUser = Boolean(isAuthenticated && user?.status === 'Active');

  const refresh = useCallback(async () => {
    if (!isActiveUser) {
      setState({ items: [], pagination: null, unreadCount: 0 });
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await listNotifications({
        page,
        pageSize: 20,
        unreadOnly: unreadOnly || undefined,
        type: typeFilter || undefined,
      });
      setState({
        items: res.items,
        pagination: res.pagination,
        unreadCount: res.unreadCount,
      });
    } catch (err) {
      setError(err?.message || 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [isActiveUser, page, unreadOnly, typeFilter]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const updateUnreadOnly = useCallback((nextValue) => {
    setPage(1);
    setUnreadOnly(nextValue);
  }, []);

  const updateTypeFilter = useCallback((nextValue) => {
    setPage(1);
    setTypeFilter(nextValue);
  }, []);

  const resetFilters = useCallback(() => {
    setPage(1);
    setUnreadOnly('');
    setTypeFilter('');
  }, []);

  useEffect(() => {
    if (!isActiveUser) return undefined;
    return subscribeSocketNotifications({
      onNotificationNew(notification) {
        if (unreadOnly === 'false') return;
        if (typeFilter && notification?.type !== typeFilter) return;
        setState((prev) => applyIncomingNotificationState(prev, notification));
      },
      onNotificationRead(payload) {
        setState((prev) => applyNotificationReadState(prev, payload || {}));
      },
      onNotificationsReadAll(payload) {
        const readAt = payload?.readAt || new Date().toISOString();
        setState((prev) => ({
          ...prev,
          items:
            unreadOnly === 'true'
              ? []
              : prev.items.map((item) => ({ ...item, readAt: item.readAt || readAt })),
          unreadCount: 0,
        }));
      },
    });
  }, [isActiveUser, unreadOnly, typeFilter]);

  const markAsRead = useCallback(async (id) => {
    const updated = await markNotificationRead(id);
    setState((prev) => applyNotificationReadState(prev, updated));
    return updated;
  }, []);

  const markAllAsRead = useCallback(async () => {
    const res = await markAllNotificationsRead();
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      items:
        unreadOnly === 'true'
          ? []
          : prev.items.map((item) => ({ ...item, readAt: item.readAt || nowIso })),
      unreadCount: 0,
    }));
    return res;
  }, [unreadOnly]);

  return (
    <NotificationsContext.Provider
      value={{
        items: state.items,
        pagination: state.pagination,
        unreadCount: state.unreadCount,
        loading,
        error,
        page,
        unreadOnly,
        typeFilter,
        setPage,
        setUnreadOnly: updateUnreadOnly,
        setTypeFilter: updateTypeFilter,
        resetFilters,
        refresh,
        markAsRead,
        markAllAsRead,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}
