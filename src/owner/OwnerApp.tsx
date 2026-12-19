import { useState } from 'react';
import { BarChart3, Bus, CalendarClock, CreditCard, Home, MoreHorizontal, Ticket } from 'lucide-react';
import type { UserProfile } from '../types/booking';
import { OwnerHome } from './OwnerHome';
import { OwnerBookings } from './OwnerBookings';
import { OwnerTrips } from './OwnerTrips';
import { OwnerPayments } from './OwnerPayments';
import { OwnerStats } from './OwnerStats';
import { OwnerMore } from './OwnerMore';
import { OwnerBuses } from './OwnerBuses';

type TabId = 'home' | 'bookings' | 'trips' | 'payments' | 'stats' | 'more' | 'buses';

const TABS: Array<{ id: TabId; label: string; icon: typeof Ticket }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'bookings', label: 'Bookings', icon: Ticket },
  { id: 'trips', label: 'Trips', icon: CalendarClock },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'more', label: 'More', icon: MoreHorizontal },
];

export function OwnerApp({ profile, onSignOut }: { profile: UserProfile; onSignOut: () => Promise<void> | void }) {
  const [tab, setTab] = useState<TabId>('home');
  const current = TABS.find((t) => t.id === tab) || TABS[0];
  const headerLabel = tab === 'buses' ? 'Buses' : current.label;
  const initial = (profile.full_name || profile.email || 'A').trim().slice(0, 1).toUpperCase();

  const pillBase = 'relative flex flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1.5 text-[9px] font-bold transition-all duration-200 active:scale-90 sm:min-w-[68px] sm:px-3.5 sm:text-[10px]';

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen flex-col bg-slate-50">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#0B1F3A] text-[#FBBF24] shadow-sm">
                <Bus className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Ransilu Express · Owner</p>
                <h1 className="truncate text-[17px] font-extrabold leading-tight tracking-tight text-slate-900">{headerLabel}</h1>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-600 sm:inline-flex">
                {profile.full_name || profile.email}
              </span>
              <button
                type="button"
                onClick={() => setTab('more')}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0B1F3A] text-sm font-bold text-white ring-2 ring-white transition active:scale-90"
                aria-label="Account and more"
              >
                {initial}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-36 pt-4 sm:px-6 sm:pt-5">
          {tab === 'home' && <OwnerHome onOpenTab={(t) => setTab(t)} />}
          {tab === 'bookings' && <OwnerBookings profile={profile} />}
          {tab === 'trips' && <OwnerTrips profile={profile} />}
          {tab === 'payments' && <OwnerPayments profile={profile} />}
          {tab === 'stats' && <OwnerStats />}
          {tab === 'more' && <OwnerMore profile={profile} onSignOut={onSignOut} onOpenTab={(t) => setTab(t)} />}
          {tab === 'buses' && <OwnerBuses profile={profile} onBack={() => setTab('more')} />}
        </main>

        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <nav
            aria-label="Owner sections"
            className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-white/10 bg-[#0B1F3A]/95 p-1.5 text-slate-300 shadow-[0_18px_50px_rgba(2,6,23,0.38),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl"
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id || (t.id === 'more' && tab === 'buses');
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`${pillBase} ${active ? 'bg-[#FBBF24] text-[#0B1F3A] shadow-[0_4px_14px_rgba(251,191,36,0.35)]' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
                >
                  <Icon className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" strokeWidth={active ? 2.5 : 2} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </div>
  );
}
