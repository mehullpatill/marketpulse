import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark.jsx';
import { AccountSettingsModal } from '../features/auth/AccountSettingsModal.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useNotifications } from '../hooks/useNotifications.js';
import { getNavItemsForRole } from '../utils/navigation.js';

const SOCKET_STATUS_STYLES = {
  connected: { dot: 'bg-emerald-500', label: 'Realtime connected' },
  connecting: { dot: 'bg-amber-500', label: 'Connecting realtime...' },
  error: { dot: 'bg-rose-500', label: 'Realtime unavailable' },
  disconnected: { dot: 'bg-slate-400', label: 'Realtime disconnected' },
};

export function AppLayout() {
  const { user, logout, socketStatus, socketError } = useAuth();
  const { unreadCount } = useNotifications();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const navigate = useNavigate();

  const navItems = getNavItemsForRole(user?.role);
  const socketBadge = SOCKET_STATUS_STYLES[socketStatus] || SOCKET_STATUS_STYLES.disconnected;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = 'Insyra CRM';
    }
  }, []);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <span className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900">
            <BrandMark />
            <span>
              Insyra <span className="text-indigo-600">CRM</span>
            </span>
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close menu"
          >
            ✕
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/app/dashboard'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <span>{item.label}</span>
              {item.to === '/app/notifications' && unreadCount > 0 && (
                <span
                  aria-label={`${unreadCount} unread notifications`}
                  className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white"
                >
                  {unreadCount}
                </span>
              )}
              {!item.implemented && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Planned
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span className={`h-2 w-2 rounded-full ${socketBadge.dot}`} aria-hidden="true" />
              <span title={socketError || socketBadge.label}>{socketBadge.label}</span>
            </div>
            <div className="mt-2">
              <p className="truncate text-sm font-semibold text-slate-900">{user?.name}</p>
              <p className="truncate text-xs text-slate-500">{user?.role}</p>
            </div>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setShowSettingsModal(true);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              Account settings
            </button>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loggingOut ? 'Signing out...' : 'Sign out'}
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Menu
          </button>
          <span className="inline-flex items-center gap-2 text-base font-bold text-slate-900">
            <BrandMark className="h-6 w-6" />
            <span>Insyra CRM</span>
          </span>
          <span className="text-xs font-medium text-slate-500">{user?.role}</span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>

      {showSettingsModal && (
        <AccountSettingsModal onClose={() => setShowSettingsModal(false)} />
      )}
    </div>
  );
}
