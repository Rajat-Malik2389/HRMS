import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import clsx from 'clsx';
import { Building2, CalendarDays, Clock, IndianRupee, LayoutDashboard, LogOut, Menu, User, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { initials, ROLE_LABEL } from '../lib/format';
import type { Role } from '../types';

/** Sidebar links. `roles` limits who sees a link (the API enforces the same rules). */
const NAV: { to: string; label: string; icon: typeof Users; roles?: Role[] }[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/employees', label: 'Employees', icon: Users, roles: ['admin', 'hr', 'manager'] },
  { to: '/attendance', label: 'Attendance', icon: Clock },
  { to: '/leaves', label: 'Leaves', icon: CalendarDays },
  { to: '/payroll', label: 'Payroll', icon: IndianRupee },
  { to: '/departments', label: 'Departments', icon: Building2, roles: ['admin', 'hr'] },
  { to: '/profile', label: 'My profile', icon: User },
];

export const Layout = () => {
  const { user, logout, hasRole } = useAuth();
  const [open, setOpen] = useState(false); // mobile sidebar
  if (!user) return null;

  const links = NAV.filter((item) => !item.roles || hasRole(...item.roles));

  const sidebar = (
    <nav className="flex h-full flex-col gap-1 p-3" aria-label="Main">
      <div className="mb-4 flex items-center gap-2 px-2 pt-1">
        <img src="/favicon.svg" alt="" className="h-8 w-8" />
        <span className="text-lg font-bold tracking-tight text-slate-900">PeoplePortal</span>
      </div>
      {links.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            clsx(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )
          }
        >
          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
          {label}
        </NavLink>
      ))}

      <div className="mt-auto rounded-xl border border-slate-200 p-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
            {initials(user.name)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
            <p className="text-xs text-slate-500">{ROLE_LABEL[user.role]}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
        >
          <LogOut className="h-4 w-4" /> Log out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-full bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-slate-200 bg-white lg:block">{sidebar}</aside>

      {/* Mobile top bar + slide-in sidebar */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-lg p-1.5 hover:bg-slate-100">
          <Menu className="h-5 w-5" />
        </button>
        <span className="font-semibold">PeoplePortal</span>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white shadow-xl">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-2 top-3 rounded-lg p-1.5 hover:bg-slate-100">
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <main className="px-4 py-6 sm:px-6 lg:ml-60 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
};
