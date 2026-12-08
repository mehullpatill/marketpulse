import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark.jsx';
import { useAuth } from '../hooks/useAuth.js';

const PUBLIC_NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/product', label: 'Product' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/brochure', label: 'Brochure' },
  { to: '/contact', label: 'Contact' },
];

export function PublicLayout() {
  const { isAuthenticated } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = 'Insyra — B2B Sales & Marketing Intelligence';
    }
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 selection:bg-indigo-100 selection:text-indigo-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 transition-opacity hover:opacity-90"
          >
            <BrandMark />
            <span>Insyra</span>
          </Link>

          <nav aria-label="Public navigation" className="hidden items-center gap-1.5 md:flex">
            {PUBLIC_NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            {isAuthenticated ? (
              <Link
                to="/app/dashboard"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
              >
                Open CRM
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  Sign in
                </Link>
                <Link
                  to="/contact"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:bg-indigo-700 hover:shadow"
                >
                  Request Demo
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle public navigation"
            aria-expanded={mobileOpen}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 md:hidden"
          >
            {mobileOpen ? 'Close' : 'Menu'}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 shadow-lg md:hidden">
            <nav aria-label="Mobile public navigation" className="flex flex-col gap-1.5">
              {PUBLIC_NAV_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-100'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <Link
                to={isAuthenticated ? '/app/dashboard' : '/login'}
                onClick={() => setMobileOpen(false)}
                className="mt-2 rounded-lg bg-indigo-600 px-3 py-2.5 text-center text-sm font-semibold text-white"
              >
                {isAuthenticated ? 'Open CRM' : 'CRM Sign in'}
              </Link>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid gap-8 md:grid-cols-12">
            <div className="md:col-span-6">
              <Link
                to="/"
                className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900"
              >
                <BrandMark />
                <span>Insyra</span>
              </Link>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-600">
                Insyra — B2B Sales &amp; Marketing Intelligence Platform unifying public visitor
                engagement signals with CRM execution.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-6 text-sm md:col-span-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Platform
                </p>
                <ul className="mt-3 space-y-2 text-slate-600">
                  <li>
                    <Link to="/product" className="transition-colors hover:text-indigo-600">
                      Product Overview
                    </Link>
                  </li>
                  <li>
                    <Link to="/pricing" className="transition-colors hover:text-indigo-600">
                      Pricing Approach
                    </Link>
                  </li>
                  <li>
                    <Link to="/brochure" className="transition-colors hover:text-indigo-600">
                      Platform Brochure
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Workspace
                </p>
                <ul className="mt-3 space-y-2 text-slate-600">
                  <li>
                    <Link to="/contact" className="transition-colors hover:text-indigo-600">
                      Contact Sales
                    </Link>
                  </li>
                  <li>
                    <Link
                      to={isAuthenticated ? '/app/dashboard' : '/login'}
                      className="transition-colors hover:text-indigo-600"
                    >
                      {isAuthenticated ? 'Open CRM' : 'CRM Sign in'}
                    </Link>
                  </li>
                  {!isAuthenticated && (
                    <li>
                      <Link to="/register" className="transition-colors hover:text-indigo-600">
                        Request Access
                      </Link>
                    </li>
                  )}
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-6 text-xs text-slate-500">
            <p>Insyra B2B Sales &amp; Marketing Intelligence</p>
            <p>Single-origin CRM · Role-scoped workflows</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
