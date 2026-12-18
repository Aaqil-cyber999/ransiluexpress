import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ticket, ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatColomboDate, formatColomboTime, formatLkr } from '../lib/format';
import { BusLoader } from '../components/BusLoader';

interface CustomerBookingRow {
  id: string;
  booking_ref: string;
  status: string;
  total_amount_lkr: number;
  created_at: string;
  trips: {
    departure_time: string;
    routes: { origin: string; destination: string };
    buses: { name: string; bus_type: string };
  };
}

export default function MyBookingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [bookings, setBookings] = useState<CustomerBookingRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }

    supabase
      .from('bookings')
      .select(`
        id, booking_ref, status, total_amount_lkr, created_at,
        trips (
          departure_time,
          routes ( origin, destination ),
          buses ( name, bus_type )
        )
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => {
        setBookings((data as unknown as CustomerBookingRow[]) || []);
        setLoading(false);
      });
  }, [user, authLoading]);

  if (authLoading || loading) {
    return <BusLoader message="Loading your bookings…" fullScreen />;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5F5F5] text-[#0F172A]">
          <Ticket className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#171717]">Sign in to view your bookings</h1>
        <p className="mt-1.5 text-sm text-[#737373]">
          Access your upcoming tickets, past journeys, and instant cancellations securely.
        </p>
        <Link
          to="/auth"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white"
        >
          <span>Sign In / Register</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 animate-fade-in">
      <h1 className="text-2xl font-bold tracking-tight text-[#171717]">My Bookings</h1>
      <p className="mt-1 text-sm text-[#737373]">Your verified Ransilu Express reservations.</p>

      {bookings.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[#E5E5E5] bg-white p-10 text-center">
          <p className="text-sm font-semibold text-[#171717]">No bookings yet</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white"
          >
            Search Buses
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {bookings.map((b) => (
            <Link
              key={b.id}
              to={`/ticket/${b.id}`}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E5E5E5] bg-white p-4 sm:flex-row sm:items-center hover:border-[#0F172A] transition-colors"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#0F172A]">{b.booking_ref}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      b.status === 'confirmed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : b.status === 'cancelled' || b.status === 'expired'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>
                <p className="mt-1 text-sm font-bold text-[#171717]">
                  {b.trips?.routes?.origin} → {b.trips?.routes?.destination}
                </p>
                <p className="text-xs text-[#737373]">
                  {b.trips?.departure_time
                    ? `${formatColomboDate(b.trips.departure_time)} · ${formatColomboTime(b.trips.departure_time)}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center justify-between sm:flex-col sm:items-end">
                <span className="text-base font-bold text-[#171717]">{formatLkr(b.total_amount_lkr)}</span>
                <span className="text-xs font-semibold text-[#0F172A]">View Ticket →</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
