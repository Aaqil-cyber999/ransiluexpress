import { useState } from 'react';
import { BarChart3, Bus, CalendarClock, CreditCard, MoreHorizontal, Ticket } from 'lucide-react';
import type { UserProfile } from '../types/booking';
import { MobileBookings } from './MobileBookings';
import { MobileTrips } from './MobileTrips';
import { MobilePayments } from './MobilePayments';
import { MobileStats } from './MobileStats';
import { MobileMore } from './MobileMore';

type TabId = 'bookings' | 'trips' | 'payments' | 'stats' | 'more';

const TABS: Array<{ id: TabId; label: string; icon: typeof Ticket }> = [
  { id: 'bookings', label: 'Bookings', icon: Ticket },
  { id: 'trips', label: 'Trips', icon: CalendarClock },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'more', label: 'More', icon: MoreHorizontal },
];

export function MobileAdminApp({ profile, onSignOut }: { profile: UserProfile; onSignOut: () => Promise<void> | void }) {
  const [tab, setTab] = useState<TabId>('bookings');
  const current = TABS.find((t) => t.id === tab) || TABS[0];
  const initial = (profile.full_name || profile.email || 'A').trim().slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col bg-slate-50 shadow-[0_0_60px_rgba(15,23,42,0.12)]">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 px-4 pb-3 pt-[max(0.85rem,env(safe-area-inset-top))] backdrop-blur-xl">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0B1F3A] text-[#FBBF24] shadow-sm">
                <Bus className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Ransilu Express Admin</p>
                <h1 className="text-[17px] font-extrabold leading-tight tracking-tight text-slate-900">{current.label}</h1>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTab('more')}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0B1F3A] text-sm font-bold text-white ring-2 ring-white transition active:scale-90"
              aria-label="Account and more"
            >
              {initial}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 pb-28 pt-4">
          {tab === 'bookings' && <MobileBookings profile={profile} />}
          {tab === 'trips' && <MobileTrips profile={profile} />}
          {tab === 'payments' && <MobilePayments profile={profile} />}
          {tab === 'stats' && <MobileStats />}
          {tab === 'more' && <MobileMore profile={profile} onSignOut={onSignOut} onOpenTab={(t) => setTab(t)} />}
        </main>

        {/* iPhone-style bottom tab bar */}
        <nav
          className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-md border-t border-slate-200/90 bg-white/[0.92] pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(15,23,42,0.06)] backdrop-blur-xl"
          aria-label="Admin sections"
        >
          <div className="grid grid-cols-5 px-1 pt-1.5">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-col items-center gap-0.5 rounded-xl px-1 pb-2 pt-1 transition active:scale-90 ${
                    active ? 'text-[#0B1F3A]' : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <span
                    className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200 ${
                      active ? 'bg-[#0B1F3A]/10' : ''
                    }`}
                  >
                    <Icon className={`h-[22px] w-[22px] transition-transform duration-200 ${active ? 'scale-105 stroke-[2.4]' : 'stroke-[1.9]'}`} />
                  </span>
                  <span className={`text-[10px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>{t.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
