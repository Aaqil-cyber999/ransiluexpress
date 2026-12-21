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
  MoreHorizontal,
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

const PRIMARY_NAV: NavItem[] = [
  { to: '/admin', label: 'Home', icon: LayoutDashboard, perm: 'dashboard', end: true },
  { to: '/admin/bookings', label: 'Bookings', icon: Ticket, perm: 'manage_bookings' },
  { to: '/admin/trips', label: 'Trips', icon: CalendarClock, perm: 'manage_trips' },
  { to: '/admin/payments', label: 'Payments', icon: Wallet, perm: 'view_payments' },
  { to: '/admin/reports', label: 'Stats', icon: BarChart3, perm: 'view_reports' },
];

const SECONDARY_GROUPS: Array<{ heading: string; items: NavItem[] }> = [
  {
    heading: 'Fleet',
    items: [
      { to: '/admin/buses', label: 'Buses', icon: Bus, perm: 'manage_buses' },
      { to: '/admin/routes', label: 'Routes', icon: RouteIcon, perm: 'manage_routes' },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { to: '/admin/seats', label: 'Seat Management', icon: Armchair, perm: 'seat_management' },
      { to: '/admin/customers', label: 'Customers', icon: Users, perm: 'manage_customers' },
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
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const visiblePrimary = PRIMARY_NAV.filter((i) => canAccess(profile, i.perm));
  const visibleSecondaryGroups = SECONDARY_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => canAccess(profile, i.perm)),
  })).filter((g) => g.items.length > 0);
  const secondaryItems = visibleSecondaryGroups.flatMap((g) => g.items);
  const allItems = [...PRIMARY_NAV, ...SECONDARY_GROUPS.flatMap((g) => g.items)];

  const current =
    allItems.find((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to))) || allItems[0];
  const isMoreActive = secondaryItems.some((i) => location.pathname.startsWith(i.to));

  const pillBase = 'relative flex flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1.5 text-[9px] font-bold transition-all duration-200 active:scale-90 sm:min-w-[68px] sm:px-3.5 sm:text-[10px]';
  const pillActive = 'bg-[#BFDBF7] text-[#022B3A] shadow-[0_4px_14px_rgba(191,219,247,0.38)]';
  const pillIdle = 'text-[#E1E5F2] hover:bg-white/10 hover:text-white';

  return (
    <div
      className="min-h-screen text-[#022B3A]"
      style={{ background: 'linear-gradient(160deg, #FFFFFF 0%, #E1E5F2 50%, #BFDBF7 100%)' }}
    >
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[#BFDBF7]/40 bg-gradient-to-r from-[#022B3A] to-[#1F7A8C] px-4 text-white shadow-[0_6px_20px_rgba(2,43,58,0.18)] backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/admin" className="flex shrink-0 items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#BFDBF7] text-[#022B3A]">
                <Bus className="h-5 w-5" />
              </span>
              <span className="hidden leading-tight sm:block">
                <span className="block text-sm font-extrabold tracking-tight text-white">Ransilu Express</span>
                <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-[#BFDBF7]">Admin Console</span>
              </span>
            </Link>
            <span className="hidden h-8 w-px bg-white/25 sm:block" />
            <h1 className="truncate text-base font-extrabold tracking-tight text-white">{current?.label || 'Admin'}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-[#BFDBF7]/40 bg-white/15 px-3 py-1 text-[11px] font-semibold text-white md:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 text-[#BFDBF7]" />
              {profile.full_name || profile.email}
            </span>
            <Link
              to="/"
              className="hidden items-center gap-1.5 rounded-xl border border-[#BFDBF7]/50 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95 sm:inline-flex"
            >
              <ExternalLink className="h-3.5 w-3.5" /> View website
            </Link>
            <button
              type="button"
              onClick={onSignOut}
              className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#022B3A] transition hover:bg-[#E1E5F2] active:scale-95"
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 pb-36 pt-5 sm:px-6 sm:pb-32 sm:pt-6">
          <div className="mx-auto w-full max-w-[1400px] animate-fade-in">{children}</div>
        </main>
      </div>

      {moreOpen && <div className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-[2px]" onClick={() => setMoreOpen(false)} />}

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="pointer-events-auto relative">
          {moreOpen && (
            <div className="animate-fade-in absolute bottom-full left-1/2 mb-3 w-[min(92vw,34rem)] -translate-x-1/2 rounded-3xl border border-slate-200 bg-white p-4 shadow-[0_24px_60px_rgba(2,6,23,0.28)]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-sm font-extrabold tracking-tight text-slate-900">All sections</p>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close menu"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 active:scale-90"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[60vh] space-y-3 overflow-y-auto">
                {visibleSecondaryGroups.map((group) => (
                  <div key={group.heading}>
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{group.heading}</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            className={({ isActive }) =>
                              `flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left text-xs font-bold transition active:scale-[0.97] ${
                                isActive
                                  ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                              }`
                            }
                          >
                            {({ isActive }) => (
                              <>
                                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#FBBF24]' : 'text-slate-400'}`} />
                                <span className="truncate">{item.label}</span>
                              </>
                            )}
                          </NavLink>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {visibleSecondaryGroups.length === 0 && (
                  <p className="text-xs text-slate-500">No additional sections are assigned to your account.</p>
                )}
              </div>
            </div>
          )}

          <nav
            aria-label="Admin sections"
            className="flex items-center gap-0.5 rounded-full border border-white/10 bg-[#0B1F3A]/95 p-1.5 text-slate-300 shadow-[0_18px_50px_rgba(2,6,23,0.38),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl"
          >
            {visiblePrimary.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `${pillBase} ${isActive ? pillActive : pillIdle}`}>
                  {({ isActive }) => (
                    <>
                      <Icon className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" strokeWidth={isActive ? 2.5 : 2} />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}

            {secondaryItems.length > 0 && (
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                className={`${pillBase} ${moreOpen || isMoreActive ? pillActive : pillIdle}`}
              >
                {moreOpen ? <X className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" strokeWidth={2.5} /> : <MoreHorizontal className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" strokeWidth={isMoreActive ? 2.5 : 2} />}
                <span>More</span>
              </button>
            )}
          </nav>
        </div>
      </div>
    </div>
  );
}
