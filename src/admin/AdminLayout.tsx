import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Bus,
  Route as RouteIcon,
  CalendarClock,
  Ticket,
  Armchair,
  Users,
  Wallet,
  BarChart3,
  Bell,
  ShieldCheck,
  Settings,
  LogOut,
  Menu,
  X,
  ExternalLink,
  type LucideIcon,
} from 'lucide-react';
import type { UserProfile } from '../types/booking';
import { canAccess } from './adminUtils';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  perm: string;
  end?: boolean;
}

const NAV_GROUPS: Array<{ heading: string; items: NavItem[] }> = [
  {
    heading: 'Main',
    items: [
      { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard', end: true },
      { to: '/admin/buses', label: 'Buses', icon: Bus, perm: 'manage_buses' },
      { to: '/admin/routes', label: 'Routes', icon: RouteIcon, perm: 'manage_routes' },
      { to: '/admin/trips', label: 'Schedules & Trips', icon: CalendarClock, perm: 'manage_trips' },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { to: '/admin/bookings', label: 'Bookings', icon: Ticket, perm: 'manage_bookings' },
      { to: '/admin/seats', label: 'Seat Management', icon: Armchair, perm: 'seat_management' },
      { to: '/admin/customers', label: 'Customers', icon: Users, perm: 'manage_customers' },
    ],
  },
  {
    heading: 'Finance',
    items: [
      { to: '/admin/payments', label: 'Payments', icon: Wallet, perm: 'view_payments' },
      { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3, perm: 'view_reports' },
    ],
  },
  {
    heading: 'Management',
    items: [
      { to: '/admin/notifications', label: 'Notifications', icon: Bell, perm: 'manage_notifications' },
      { to: '/admin/staff', label: 'Staff & Permissions', icon: ShieldCheck, perm: 'manage_staff' },
      { to: '/admin/settings', label: 'Settings', icon: Settings, perm: 'manage_settings' },
    ],
  },
];

export function AdminLayout({ profile, onSignOut, children }: { profile: UserProfile; onSignOut: () => void; children: ReactNode }) {
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const allItems = NAV_GROUPS.flatMap((g) => g.items);
  const current =
    allItems.find((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to))) || allItems[0];

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => canAccess(profile, i.perm)),
  })).filter((g) => g.items.length > 0);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0B1F3A] text-slate-300">
      <div className="flex items-center justify-between gap-2 px-5 pb-5 pt-5">
        <Link to="/admin" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FBBF24] text-[#0B1F3A]">
            <Bus className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-extrabold leading-tight tracking-tight text-white">Ransilu Express</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#FBBF24]">Admin Console</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {visibleGroups.map((group) => (
          <div key={group.heading}>
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">{group.heading}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `group flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all duration-150 ${
                        isActive
                          ? 'bg-white/12 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
                          : 'text-slate-400 hover:bg-white/6 hover:text-white'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#FBBF24]' : 'text-slate-500 group-hover:text-slate-300'}`} />
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
        {visibleGroups.length === 0 && (
          <p className="px-3 text-xs text-slate-400">No sections are assigned to your account yet. Contact an administrator.</p>
        )}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="mb-2 flex items-center gap-2.5 rounded-xl bg-white/5 px-3 py-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FBBF24] text-xs font-extrabold text-[#0B1F3A]">
            {(profile.full_name || profile.email || 'A').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">{profile.full_name || 'Admin'}</p>
            <p className="truncate text-[10px] uppercase tracking-wide text-slate-400">{profile.role}</p>
          </div>
        </div>
        <Link
          to="/"
          className="mb-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-400 transition hover:bg-white/5 hover:text-white"
        >
          <ExternalLink className="h-3.5 w-3.5" /> View website
        </Link>
        <button
          type="button"
          onClick={onSignOut}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-400 transition hover:bg-red-500/10 hover:text-red-300"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Ransilu Express Admin</p>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900">{current?.label || 'Admin'}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-600 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              {profile.full_name || profile.email}
            </span>
            <button type="button" onClick={onSignOut} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 active:scale-95">
              Sign out
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6">
          <div className="mx-auto w-full max-w-[1400px] animate-fade-in">{children}</div>
        </main>
      </div>
    </div>
  );
}
