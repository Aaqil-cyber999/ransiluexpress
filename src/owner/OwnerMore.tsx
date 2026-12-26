import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bus,
  CalendarDays,
  ChevronRight,
  LogOut,
  MapPin,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useConfirm } from '../components/ConfirmModal';
import type { BusLayoutConfig, UserProfile } from '../types/booking';
import { formatDateTime } from '../admin/adminUtils';
import { AdminSeatMap, type AdminSeatInfo } from '../admin/AdminSeatMap';
import { OwnerConductorsSheet } from './OwnerConductorsSheet';
import { OwnerBoardingPointsSheet } from './OwnerBoardingPointsSheet';
import {
  MBadge,
  MChip,
  MEmpty,
  MError,
  MNotice,
  MRefresh,
  MSkeleton,
  Sheet,
  mBtn,
  mBtnDanger,
  mBtnGhost,
  mCard,
  mInput,
  mLabel,
  mSelect,
  mTextarea,
} from './OwnerUi';

type MoreSheet = 'emergency' | 'conductors' | 'boarding' | 'seats' | 'customers' | 'notifications' | null;
type MoreTab = 'bookings' | 'trips' | 'more' | 'buses';

interface Props {
  profile: UserProfile;
  onSignOut: () => Promise<void> | void;
  onOpenTab: (tab: MoreTab) => void;
}

interface SeatTrip {
  id: string;
  departure_time: string;
  status: string;
  blocked_seats: string[] | null;
  routes: { origin: string; destination: string } | null;
  buses: { name: string; registration_number: string; layout_config: BusLayoutConfig | null } | null;
}

interface SeatResRow {
  booking_id: string | null;
  seat_number: string;
  status: string;
  passenger_name: string | null;
  passenger_gender: string | null;
  expires_at: string | null;
  bookings: {
    booking_ref: string;
    customer_name: string;
    customer_phone: string;
    status: string;
  } | null;
}

interface MobileCustomer {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  is_blocked: boolean;
  blocked_reason: string | null;
  created_at: string;
}

const BLOCK_REASONS = ['Abusive behaviour', 'Spam bookings', 'Repeated no-shows', 'Payment fraud', 'Other'];

export function OwnerMore({ profile, onSignOut, onOpenTab }: Props) {
  const [sheet, setSheet] = useState<MoreSheet>(null);

  return (
    <div className="space-y-3.5">
      <div className={`${mCard} flex items-center gap-3`}>
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0B1F3A] text-base font-extrabold text-white">
          {(profile.full_name || profile.email || 'A').slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold text-slate-900">{profile.full_name || 'Admin'}</p>
          <p className="truncate text-xs text-slate-500">{profile.email || '—'}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <MBadge tone="blue">
              <ShieldCheck className="h-3 w-3" />
              {profile.role === 'super_admin' ? 'Super Admin' : 'Admin'} · Owner dashboard
            </MBadge>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setSheet('emergency')}
          className={`${mCard} flex w-full items-center gap-3 text-left transition hover:border-red-300 active:scale-[0.99]`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-200">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-[#022B3A]">Emergency Message</span>
            <span className="block text-[11px] text-[#1F7A8C]">Show a live alert banner on the front page of the website</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#1F7A8C]/60" />
        </button>

        <button
          type="button"
          onClick={() => onOpenTab('buses')}
          className={`${mCard} flex w-full items-center gap-3 text-left transition active:scale-[0.99]`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <CalendarDays className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-800">Buses · On / Off Days</span>
            <span className="block text-[11px] text-slate-500">Switch each bus on or off for Monday to Sunday</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
        </button>

        <button
          type="button"
          onClick={() => setSheet('conductors')}
          className={`${mCard} flex w-full items-center gap-3 text-left transition hover:border-[#1F7A8C]/60 active:scale-[0.99]`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#BFDBF7] bg-[#E1E5F2] text-[#022B3A]">
            <QrCode className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-[#022B3A]">Conductors</span>
            <span className="block text-[11px] text-[#1F7A8C]">Create username &amp; email logins for each bus</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#1F7A8C]/60" />
        </button>

        <button
          type="button"
          onClick={() => setSheet('boarding')}
          className={`${mCard} flex w-full items-center gap-3 text-left transition hover:border-emerald-300 active:scale-[0.99]`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700">
            <MapPin className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-[#022B3A]">Boarding &amp; Dropping Points</span>
            <span className="block text-[11px] text-[#1F7A8C]">Select a bus to add, edit or remove stops</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#1F7A8C]/60" />
        </button>

        <button
          type="button"
          onClick={() => setSheet('seats')}
          className={`${mCard} flex w-full items-center gap-3 text-left transition active:scale-[0.99]`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Bus className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-800">Seat Management</span>
            <span className="block text-[11px] text-slate-500">Block or unblock seats on upcoming trips</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
        </button>

        <button
          type="button"
          onClick={() => setSheet('customers')}
          className={`${mCard} flex w-full items-center gap-3 text-left transition active:scale-[0.99]`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Users className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-800">Customers</span>
            <span className="block text-[11px] text-slate-500">Search passengers and block abusive accounts</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
        </button>

        <button
          type="button"
          onClick={() => setSheet('notifications')}
          className={`${mCard} flex w-full items-center gap-3 text-left transition active:scale-[0.99]`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Bell className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-slate-800">Send Notification</span>
            <span className="block text-[11px] text-slate-500">Message all customers, trip passengers or admins</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
        </button>
      </div>

      <div className={mCard}>
        <p className="mb-2 text-[13px] font-bold text-slate-800">Go to</p>
        <div className="grid grid-cols-1 gap-2">
          <button type="button" onClick={() => onOpenTab('trips')} className={mBtnGhost}>
            Trips
          </button>
        </div>
      </div>

      <button type="button" onClick={() => onSignOut()} className={mBtnDanger}>
        <LogOut className="h-4 w-4" /> Sign out
      </button>

      <p className="pb-1 text-center text-[10px] text-slate-400">Ransilu Express · Owner dashboard</p>

      <EmergencySheet open={sheet === 'emergency'} onClose={() => setSheet(null)} profile={profile} />
      <OwnerConductorsSheet open={sheet === 'conductors'} onClose={() => setSheet(null)} />
      <OwnerBoardingPointsSheet open={sheet === 'boarding'} onClose={() => setSheet(null)} />
      <SeatsSheet open={sheet === 'seats'} onClose={() => setSheet(null)} />
      <CustomersSheet open={sheet === 'customers'} onClose={() => setSheet(null)} />
      <NotificationsSheet open={sheet === 'notifications'} onClose={() => setSheet(null)} />
    </div>
  );
}

function EmergencySheet({
  open,
  onClose,
  profile,
}: {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
}) {
  const [message, setMessage] = useState('');
  const [isActive, setIsActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadCurrent = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('emergency_notices')
      .select('message, is_active')
      .eq('id', 1)
      .maybeSingle();
    setLoading(false);
    if (err) {
      setError(err.message);
      return;
    }
    setMessage(data?.message || '');
    setIsActive(Boolean(data?.is_active));
  }, []);

  useEffect(() => {
    if (open) {
      setNotice(null);
      void loadCurrent();
    }
  }, [open, loadCurrent]);

  const saveNotice = async (nextActive: boolean, nextMessage: string) => {
    setError(null);
    setNotice(null);
    const trimmed = nextMessage.trim();
    if (nextActive && !trimmed) {
      setError('Please type an emergency message before publishing.');
      return;
    }
    setSaving(true);
    const { error: err } = await supabase
      .from('emergency_notices')
      .upsert(
        {
          id: 1,
          message: trimmed,
          is_active: nextActive,
          updated_at: new Date().toISOString(),
          updated_by: profile.id,
        },
        { onConflict: 'id' }
      );
    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    setMessage(trimmed);
    setIsActive(nextActive);
    setNotice(
      nextActive
        ? 'Emergency message is now LIVE on the front page!'
        : 'Emergency message hidden from the front page.'
    );
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Emergency Message"
      subtitle="Published messages show immediately on the website front page"
    >
      {loading ? (
        <div className="py-6 text-center text-xs font-semibold text-[#1F7A8C]">Loading current notice…</div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-[#BFDBF7] bg-[#E1E5F2]/50 px-3.5 py-2.5">
            <span className="text-xs font-bold text-[#022B3A]">Current Status</span>
            <MBadge tone={isActive && message.trim() ? 'red' : 'slate'}>
              {isActive && message.trim() ? 'LIVE ON FRONT PAGE' : 'HIDDEN'}
            </MBadge>
          </div>

          <div>
            <label className={mLabel}>Quick Emergency Templates</label>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {[
                {
                  label: 'Heavy Rain Delay',
                  text: 'Heavy rain causing traffic — buses are delayed by approximately 30 minutes. Call +94 11 234 5678 for updates.',
                },
                {
                  label: 'Road Closure',
                  text: 'Road closure reported — coach is taking an alternate route. Please allow extra travel time.',
                },
                {
                  label: 'Breakdown / Backup',
                  text: 'Minor mechanical delay — a backup coach has been dispatched. All confirmed seats remain valid.',
                },
                {
                  label: 'Trip Cancelled',
                  text: "Today's trip is cancelled due to safety/weather conditions. Please contact +94 11 234 5678 for refunds or rescheduling.",
                },
                {
                  label: 'Boarding Change',
                  text: 'Temporary boarding point change today. Please check your SMS or call support before arriving.',
                },
                {
                  label: 'Traffic Delay',
                  text: 'Heavy traffic on the Colombo corridor — expected arrival delayed by 20–40 minutes.',
                },
              ].map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    setMessage(tpl.text);
                    setError(null);
                  }}
                  className="rounded-full border border-[#BFDBF7] bg-[#E1E5F2]/60 px-2.5 py-1 text-[11px] font-bold text-[#022B3A] transition hover:border-[#1F7A8C] hover:bg-[#BFDBF7]/60"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <label className={mLabel}>Emergency Alert Text</label>
            <textarea
              rows={3}
              maxLength={280}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setError(null);
              }}
              placeholder="e.g. Heavy rain at Kadugannawa — Gampola → Colombo bus delayed by 30 minutes. Call 077 123 4567."
              className={mTextarea}
            />
            <p className="mt-1 text-right text-[10px] font-medium text-[#1F7A8C]">
              {message.length}/280 characters
            </p>
          </div>

          {message.trim() && (
            <div>
              <p className={mLabel}>Front Page Preview</p>
              <div className="flex items-start gap-2 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-[#7f1d1d] via-[#991b1b] to-[#b45309] px-3.5 py-2.5 text-white shadow-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-200" />
                <div className="min-w-0">
                  <p className="text-[9px] font-extrabold uppercase tracking-[0.18em] text-amber-200">
                    Important Notice
                  </p>
                  <p className="mt-0.5 text-xs font-bold leading-snug break-words">{message.trim()}</p>
                </div>
              </div>
            </div>
          )}

          <MError message={error} />
          <MNotice message={notice} />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveNotice(false, message)}
              className={mBtnGhost}
            >
              Hide from Front Page
            </button>
            <button
              type="button"
              disabled={saving || !message.trim()}
              onClick={() => void saveNotice(true, message)}
              className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#991b1b] to-[#b45309] px-4 text-sm font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.97] disabled:opacity-50"
            >
              <AlertTriangle className="h-4 w-4" />
              <span>{saving ? 'Publishing…' : 'Publish Live'}</span>
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function SeatsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const confirm = useConfirm();
  const [trips, setTrips] = useState<SeatTrip[]>([]);
  const [tripId, setTripId] = useState('');
  const [tripsLoading, setTripsLoading] = useState(false);
  const [seatInfo, setSeatInfo] = useState<Record<string, AdminSeatInfo>>({});
  const [seatBookingIds, setSeatBookingIds] = useState<Record<string, string>>({});
  const [seatsLoading, setSeatsLoading] = useState(false);
  const [tappedSeat, setTappedSeat] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadTrips = useCallback(async (preferredId?: string) => {
    setTripsLoading(true);
    const { data, error: dbError } = await supabase
      .from('trips')
      .select(
        'id, departure_time, status, blocked_seats, routes(origin, destination), buses(name, registration_number, layout_config)'
      )
      .gte('departure_time', new Date().toISOString())
      .in('status', ['scheduled', 'boarding'])
      .order('departure_time', { ascending: true })
      .limit(80);
    setTripsLoading(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    const rows = (data || []) as unknown as SeatTrip[];
    setTrips(rows);
    setTripId((prev) => {
      const want = preferredId || prev;
      if (want && rows.some((t) => t.id === want)) return want;
      return rows[0]?.id || '';
    });
  }, []);

  const loadSeats = useCallback(async (id: string, silent = false) => {
    if (!id) {
      setSeatInfo({});
      return;
    }
    if (!silent) setSeatsLoading(true);
    const [resvRes, tripRes] = await Promise.all([
      supabase
        .from('seat_reservations')
        .select('booking_id, seat_number, status, passenger_name, passenger_gender, expires_at, bookings(booking_ref, customer_name, customer_phone, status)')
        .eq('trip_id', id)
        .in('status', ['held', 'confirmed']),
      supabase.from('trips').select('blocked_seats').eq('id', id).maybeSingle(),
    ]);
    if (!silent) setSeatsLoading(false);
    if (resvRes.error) {
      setError(resvRes.error.message);
      return;
    }
    const map: Record<string, AdminSeatInfo> = {};
    const bIds: Record<string, string> = {};
    const blocked = ((tripRes.data as { blocked_seats: string[] | null } | null)?.blocked_seats || []);
    for (const s of blocked) map[s] = { status: 'blocked' };
    const now = Date.now();
    for (const r of (resvRes.data || []) as unknown as SeatResRow[]) {
      if (r.status === 'confirmed') {
        if (r.booking_id) bIds[r.seat_number] = r.booking_id;
        map[r.seat_number] = {
          status: 'confirmed',
          passenger_name: r.passenger_name,
          passenger_gender: r.passenger_gender,
          booking_ref: r.bookings?.booking_ref,
          customer_name: r.bookings?.customer_name,
          customer_phone: r.bookings?.customer_phone,
          booking_status: r.bookings?.status,
        };
      } else if (r.status === 'held' && (!r.expires_at || new Date(r.expires_at).getTime() > now)) {
        if (r.booking_id) bIds[r.seat_number] = r.booking_id;
        map[r.seat_number] = {
          status: 'held',
          passenger_name: r.passenger_name,
          passenger_gender: r.passenger_gender,
          booking_ref: r.bookings?.booking_ref,
          customer_name: r.bookings?.customer_name,
          customer_phone: r.bookings?.customer_phone,
          expires_at: r.expires_at,
        };
      }
    }
    setSeatInfo(map);
    setSeatBookingIds(bIds);
  }, []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    setTappedSeat(null);
    setTripId('');
    setSeatInfo({});
    loadTrips();
  }, [open, loadTrips]);

  useEffect(() => {
    if (!open || !tripId) return;
    setTappedSeat(null);
    loadSeats(tripId);
  }, [open, tripId, loadSeats]);

  useEffect(() => {
    if (!open || !tripId) return;
    const channel = supabase
      .channel(`mobile-more-seats-${tripId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'seat_reservations', filter: `trip_id=eq.${tripId}` },
        () => loadSeats(tripId, true)
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'trips', filter: `id=eq.${tripId}` },
        () => loadSeats(tripId, true)
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [open, tripId, loadSeats]);

  const activeTrip = useMemo(() => trips.find((t) => t.id === tripId) || null, [trips, tripId]);
  const layout = activeTrip?.buses?.layout_config || null;

  const toggleSeat = async (seatNumber: string) => {
    if (!activeTrip) return;
    const current = seatInfo[seatNumber]?.status || 'available';
    if (current === 'confirmed' || current === 'held') {
      setTappedSeat(seatNumber);
      setError(null);
      setNotice(null);
      return;
    }
    setError(null);
    setBusy(true);
    const blocked = activeTrip.blocked_seats || [];
    const next = current === 'blocked' ? blocked.filter((s) => s !== seatNumber) : [...blocked, seatNumber];
    const { error: dbError } = await supabase.from('trips').update({ blocked_seats: next }).eq('id', activeTrip.id);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    setTrips((prev) => prev.map((t) => (t.id === activeTrip.id ? { ...t, blocked_seats: next } : t)));
    setSeatInfo((prev) => {
      const copy = { ...prev };
      if (current === 'blocked') delete copy[seatNumber];
      else copy[seatNumber] = { status: 'blocked' };
      return copy;
    });
    setNotice(current === 'blocked' ? `Seat ${seatNumber} unblocked.` : `Seat ${seatNumber} blocked.`);
  };

  const removeBookedSeat = async (seatNumber: string) => {
    const info = seatInfo[seatNumber];
    const bookingId = seatBookingIds[seatNumber];
    if (!info || !bookingId) {
      setError(`Could not find booking record for Seat ${seatNumber}.`);
      return;
    }
    const passengerLabel = info.passenger_name || info.customer_name || 'Passenger';
    const refLabel = info.booking_ref || 'this booking';

    // Confirmation 1 of 2
    const firstOk = await confirm({
      title: `Remove Seat ${seatNumber}? (1/2)`,
      message: `Passenger: ${passengerLabel} (${info.customer_phone || '—'}) · Booking ${refLabel}. Continue to final confirmation?`,
      confirmText: 'Continue',
      cancelText: 'Keep seat',
      variant: 'warning',
    });
    if (!firstOk) return;

    // Confirmation 2 of 2
    const secondOk = await confirm({
      title: 'Final Confirmation (2/2)',
      message: `Are you completely sure? This will cancel booking ${refLabel} and immediately free Seat ${seatNumber} so others can book it.`,
      confirmText: 'Yes, remove seat',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!secondOk) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_cancel_booking', {
      p_booking_id: bookingId,
      p_reason: `Removed Seat ${seatNumber} by admin from seat map`,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setTappedSeat(null);
    // Instantly free every seat belonging to this booking (no waiting for refresh)
    const removedSeats = Object.entries(seatBookingIds)
      .filter(([, bId]) => bId === bookingId)
      .map(([sn]) => sn);
    if (!removedSeats.includes(seatNumber)) removedSeats.push(seatNumber);

    setSeatInfo((prev) => {
      const next = { ...prev };
      for (const sn of removedSeats) delete next[sn];
      return next;
    });
    setSeatBookingIds((prev) => {
      const next = { ...prev };
      for (const sn of removedSeats) delete next[sn];
      return next;
    });
    setNotice(
      removedSeats.length > 1
        ? `Seats ${removedSeats.join(', ')} (${refLabel}) removed and are now available.`
        : `Seat ${seatNumber} (${refLabel}) removed and is now available.`
    );
    window.dispatchEvent(new CustomEvent('ransilu:seats-updated', { detail: { tripId } }));
    void loadSeats(tripId, true);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Seat Management"
      subtitle={activeTrip?.routes ? `${activeTrip.routes.origin} → ${activeTrip.routes.destination}` : 'Upcoming trips'}
    >
      <div className="space-y-3">
        <MError message={error} />
        <MNotice message={notice} />

        {tripsLoading ? (
          <MSkeleton />
        ) : trips.length === 0 ? (
          <MEmpty icon={<Bus className="h-7 w-7" />} title="No upcoming trips" text="Seat management is available for scheduled and boarding trips." />
        ) : (
          <>
            <div>
              <label className={mLabel}>Trip</label>
              <div className="flex items-center gap-2">
                <select className={mSelect} value={tripId} onChange={(e) => setTripId(e.target.value)}>
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {(t.routes ? `${t.routes.origin} → ${t.routes.destination}` : 'Trip')} · {formatDateTime(t.departure_time)}
                    </option>
                  ))}
                </select>
                <MRefresh onClick={() => loadSeats(tripId, true)} busy={seatsLoading} />
              </div>
            </div>

            {seatsLoading ? (
              <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-slate-50" />
            ) : !layout ? (
              <MEmpty title="No seat layout for this bus" text="Configure a seat layout for this bus in the desktop console." />
            ) : (
              <>
                <p className="text-xs font-semibold text-slate-600">
                  Tap an available seat to block it, a blocked seat to unblock it, or a booked/held seat to view or remove it.
                </p>
                <AdminSeatMap
                  layout={layout}
                  seats={seatInfo}
                  selected={tappedSeat ? [tappedSeat] : []}
                  onSeatClick={(seatNumber) => {
                    if (!busy) toggleSeat(seatNumber);
                  }}
                />
                {tappedSeat && (seatInfo[tappedSeat]?.status === 'confirmed' || seatInfo[tappedSeat]?.status === 'held') && (
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div>
                      <p className="font-bold text-slate-800">
                        Seat {tappedSeat} — {seatInfo[tappedSeat].passenger_name || seatInfo[tappedSeat].customer_name || 'Passenger'}
                      </p>
                      <p className="mt-0.5 text-slate-500">
                        {seatInfo[tappedSeat].customer_phone || '—'} · Booking {seatInfo[tappedSeat].booking_ref || '—'} ·{' '}
                        <span className="font-semibold uppercase">{seatInfo[tappedSeat].status}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeBookedSeat(tappedSeat)}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-600 px-3 text-xs font-bold text-white shadow-sm transition hover:bg-red-700 active:scale-[0.98] disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove Seat Booking</span>
                    </button>
                  </div>
                )}
                <p className="text-[11px] text-slate-400">
                  {Object.values(seatInfo).filter((s) => s.status === 'confirmed').length} booked ·{' '}
                  {Object.values(seatInfo).filter((s) => s.status === 'blocked').length} blocked ·{' '}
                  {Object.values(seatInfo).filter((s) => s.status === 'held').length} held
                </p>
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}

function CustomersSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [customers, setCustomers] = useState<MobileCustomer[]>([]);
  const [bookCounts, setBookCounts] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<MobileCustomer | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    const [profRes, bookRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email, phone, is_blocked, blocked_reason, created_at')
        .eq('role', 'customer')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('bookings').select('user_id').not('user_id', 'is', null).limit(2000),
    ]);
    if (!silent) setLoading(false);
    if (profRes.error) {
      setError(profRes.error.message);
      return;
    }
    setCustomers((profRes.data || []) as MobileCustomer[]);
    const counts = new Map<string, number>();
    for (const b of (bookRes.data || []) as Array<{ user_id: string | null }>) {
      if (b.user_id) counts.set(b.user_id, (counts.get(b.user_id) || 0) + 1);
    }
    setBookCounts(counts);
  }, []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    setTarget(null);
    setReason('');
    setSearch('');
    load();
  }, [open, load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers.slice(0, 120);
    return customers
      .filter((c) => {
        const name = (c.full_name || '').toLowerCase();
        const email = (c.email || '').toLowerCase();
        const phone = (c.phone || '').toLowerCase();
        return name.includes(q) || email.includes(q) || phone.includes(q);
      })
      .slice(0, 120);
  }, [customers, search]);

  const confirmBlock = async () => {
    if (!target) return;
    const blocking = !target.is_blocked;
    if (blocking && !reason.trim()) {
      setError('Please choose or type a reason for blocking this customer.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_block_customer', {
      p_user_id: target.id,
      p_blocked: blocking,
      p_reason: blocking ? reason.trim() : '',
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setCustomers((prev) =>
      prev.map((c) =>
        c.id === target.id
          ? { ...c, is_blocked: blocking, blocked_reason: blocking ? reason.trim() : '' }
          : c
      )
    );
    setNotice(blocking ? `${target.full_name || 'Customer'} has been blocked.` : `${target.full_name || 'Customer'} has been unblocked.`);
    setTarget(null);
    setReason('');
  };

  const isBlocking = target ? !target.is_blocked : false;

  return (
    <Sheet open={open} onClose={onClose} title="Customers" subtitle={`${customers.length} registered customers`}>
      <div className="space-y-3">
        <MError message={error} />
        <MNotice message={notice} />

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className={`${mInput} pl-10`}
              placeholder="Search name, email or phone"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <MRefresh onClick={() => load(true)} busy={loading} />
        </div>

        {loading ? (
          <MSkeleton />
        ) : filtered.length === 0 ? (
          <MEmpty icon={<Users className="h-7 w-7" />} title="No customers found" text="Try a different search." />
        ) : (
          <div className="space-y-2">
            {filtered.map((c) => (
              <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-sm font-bold text-slate-800">
                      <UserIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      {c.full_name || 'Unnamed customer'}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">{c.email || '—'}</p>
                    <p className="text-[11px] text-slate-500">{c.phone || '—'} · {bookCounts.get(c.id) || 0} bookings</p>
                  </div>
                  <MBadge tone={c.is_blocked ? 'red' : 'green'}>{c.is_blocked ? 'Blocked' : 'Active'}</MBadge>
                </div>
                {c.is_blocked && c.blocked_reason && (
                  <p className="mt-1.5 text-[11px] text-red-600">Reason: {c.blocked_reason}</p>
                )}
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-400">Joined {formatDateTime(c.created_at)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setTarget(c);
                      setReason('');
                      setError(null);
                      setNotice(null);
                    }}
                    className={`inline-flex h-8 items-center justify-center rounded-lg px-3 text-[11px] font-semibold transition active:scale-95 ${
                      c.is_blocked
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                    }`}
                  >
                    {c.is_blocked ? 'Unblock' : 'Block'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {target && (
          <div className="space-y-3 rounded-2xl border border-slate-300 bg-slate-50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                {isBlocking ? 'Block' : 'Unblock'} {target.full_name || 'customer'}?
              </p>
              <button
                type="button"
                onClick={() => setTarget(null)}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-700"
              >
                Cancel
              </button>
            </div>
            {isBlocking ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {BLOCK_REASONS.map((r) => (
                    <MChip key={r} active={reason === r} onClick={() => setReason(r)}>
                      {r}
                    </MChip>
                  ))}
                </div>
                <input
                  className={mInput}
                  placeholder="Reason for blocking"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <p className="text-[11px] text-slate-500">
                  Blocked customers cannot sign in or make new bookings until unblocked.
                </p>
              </>
            ) : (
              <p className="text-[11px] text-slate-500">
                This customer will be able to sign in and book trips again.
              </p>
            )}
            <button type="button" onClick={confirmBlock} disabled={busy} className={isBlocking ? mBtnDanger : mBtn}>
              {busy ? 'Saving…' : isBlocking ? 'Confirm block' : 'Confirm unblock'}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

const AUDIENCES: Array<[string, string]> = [
  ['all_customers', 'All customers'],
  ['trip_bookings', 'Passengers on a trip'],
  ['admins', 'Admins'],
];

const CHANNELS: Array<[string, string]> = [
  ['in_app', 'In-app'],
  ['email', 'Email'],
  ['sms', 'SMS'],
  ['whatsapp', 'WhatsApp'],
];

function NotificationsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [trips, setTrips] = useState<SeatTrip[]>([]);
  const [audience, setAudience] = useState('all_customers');
  const [channel, setChannel] = useState('in_app');
  const [tripId, setTripId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    supabase
      .from('trips')
      .select('id, departure_time, status, blocked_seats, routes(origin, destination), buses(name, registration_number, layout_config)')
      .gte('departure_time', new Date().toISOString())
      .in('status', ['scheduled', 'boarding'])
      .order('departure_time', { ascending: true })
      .limit(80)
      .then(({ data }) => {
        const rows = (data || []) as unknown as SeatTrip[];
        setTrips(rows);
        setTripId((prev) => (prev && rows.some((t) => t.id === prev) ? prev : rows[0]?.id || ''));
      });
  }, [open]);

  const send = async () => {
    setError(null);
    setNotice(null);
    if (!subject.trim() || !body.trim()) {
      setError('Subject and message are required.');
      return;
    }
    if (audience === 'trip_bookings' && !tripId) {
      setError('Choose a trip to notify its passengers.');
      return;
    }
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc('admin_send_notification', {
      p_audience: audience,
      p_channel: channel,
      p_subject: subject.trim(),
      p_body: body.trim(),
      p_type: 'general',
      p_user_id: null,
      p_booking_id: null,
      p_trip_id: audience === 'trip_bookings' ? tripId : null,
      p_recipient: '',
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const payload = data as { recipients?: number; count?: number } | null;
    const count = payload?.recipients ?? payload?.count;
    setNotice(
      channel === 'in_app'
        ? `Notification sent${typeof count === 'number' ? ` to ${count} recipient(s)` : ''}.`
        : `Notification queued for delivery${typeof count === 'number' ? ` to ${count} recipient(s)` : ''}.`
    );
    setSubject('');
    setBody('');
  };

  return (
    <Sheet open={open} onClose={onClose} title="Send Notification" subtitle="Customer & admin notifications">
      <div className="space-y-3">
        <MError message={error} />
        <MNotice message={notice} />

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className={mLabel}>Audience</label>
            <select className={mSelect} value={audience} onChange={(e) => setAudience(e.target.value)}>
              {AUDIENCES.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={mLabel}>Channel</label>
            <select className={mSelect} value={channel} onChange={(e) => setChannel(e.target.value)}>
              {CHANNELS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
        </div>

        {audience === 'trip_bookings' && (
          <div>
            <label className={mLabel}>Trip</label>
            <select className={mSelect} value={tripId} onChange={(e) => setTripId(e.target.value)}>
              {trips.length === 0 && <option value="">No upcoming trips</option>}
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {(t.routes ? `${t.routes.origin} → ${t.routes.destination}` : 'Trip')} · {formatDateTime(t.departure_time)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className={mLabel}>Subject</label>
          <input
            className={mInput}
            placeholder="e.g. Schedule update for tomorrow's trips"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </div>

        <div>
          <label className={mLabel}>Message</label>
          <textarea
            className={mTextarea}
            rows={4}
            placeholder="Type your message…"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>

        <button type="button" onClick={send} disabled={busy} className={mBtn}>
          {busy ? 'Sending…' : `Send via ${CHANNELS.find(([v]) => v === channel)?.[1] || channel}`}
        </button>
        <p className="text-[11px] text-slate-400">
          Email, SMS and WhatsApp messages are queued for delivery; in-app messages appear immediately.
        </p>
      </div>
    </Sheet>
  );
}
