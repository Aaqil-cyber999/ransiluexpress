import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Printer, XCircle, Phone, AlertTriangle, ArrowLeft } from 'lucide-react';
import { getBookingSessionToken, invokeEdgeFunction, supabase } from '../lib/supabase';
import { formatColomboDate, formatColomboTime, formatLkr } from '../lib/format';
import { BookingStepper } from '../components/BookingStepper';
import { BusLoader } from '../components/BusLoader';
import type { BookingDetails } from '../types/booking';

export default function TicketPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const sessionToken = useMemo(() => getBookingSessionToken(), []);

  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadBooking = async () => {
    if (!bookingId) return;
    setLoading(true);
    const { data, error: rpcErr } = await supabase.rpc('get_booking_details', {
      p_booking_id: bookingId,
      p_session_token: sessionToken,
    });
    setLoading(false);
    if (rpcErr) {
      setError(rpcErr.message);
    } else if (!data) {
      setError('Booking not found.');
    } else {
      setBooking(data as BookingDetails);
    }
  };

  useEffect(() => {
    loadBooking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  const handleCancel = async () => {
    if (!booking || !window.confirm('Are you sure you want to cancel this reservation?')) return;
    setCancelling(true);
    const res = await invokeEdgeFunction('cancel-booking', {
      bookingId: booking.id,
      sessionToken,
      reason: 'Cancelled by customer',
    });
    setCancelling(false);
    if (res.error) {
      setError(res.error);
    } else {
      await loadBooking();
    }
  };

  if (loading) {
    return <BusLoader message="Loading your e-ticket…" fullScreen />;
  }

  if (error || !booking) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <p className="text-base font-semibold text-[#171717]">{error || 'Unable to load booking'}</p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0F172A] px-5 py-2.5 text-sm font-medium text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Search
        </Link>
      </div>
    );
  }

  const isConfirmed = booking.status === 'confirmed';

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 animate-fade-in">
      {isConfirmed && <BookingStepper currentStep={7} />}

      <div className="mt-4 rounded-2xl border border-[#E5E5E5] bg-white p-6 sm:p-8 shadow-xs">
        {/* Status Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E5E5] pb-5">
          <div className="flex items-start gap-3">
            {isConfirmed ? (
              <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" />
            ) : booking.status === 'cancelled' || booking.status === 'expired' ? (
              <XCircle className="h-7 w-7 shrink-0 text-red-600" />
            ) : (
              <AlertTriangle className="h-7 w-7 shrink-0 text-amber-600" />
            )}
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#737373]">
                Ransilu Express E-Ticket
              </span>
              <h1 className="text-xl font-bold text-[#171717]">
                {isConfirmed
                  ? 'Reservation Confirmed'
                  : booking.status === 'cancelled'
                    ? 'Booking Cancelled'
                    : booking.status === 'expired'
                      ? 'Seat Hold Expired'
                      : `Status: ${booking.status.replace('_', ' ')}`}
              </h1>
              <p className="mt-0.5 text-sm text-[#525252]">
                Reference: <span className="font-mono font-bold text-[#171717]">{booking.booking_ref}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 no-print">
            {isConfirmed && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E5E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5]"
              >
                <Printer className="h-4 w-4" />
                <span>Print Ticket</span>
              </button>
            )}
            {isConfirmed && (
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancel}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <span>{cancelling ? 'Cancelling…' : 'Cancel Booking'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Journey Info */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium text-[#737373]">Route</p>
            <p className="mt-0.5 text-base font-bold text-[#171717]">
              {booking.trip.origin} → {booking.trip.destination}
            </p>
            <p className="text-xs text-[#525252]">
              {booking.trip.bus_name} ({booking.trip.bus_type}) · {booking.trip.registration_number}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#737373]">Departure</p>
            <p className="mt-0.5 text-base font-bold text-[#171717]">
              {formatColomboDate(booking.trip.departure_time)}
            </p>
            <p className="text-xs text-[#525252]">
              Departs {formatColomboTime(booking.trip.departure_time)}
            </p>
          </div>
          {booking.boarding_stop && (
            <div>
              <p className="text-xs font-medium text-[#737373]">Boarding Point</p>
              <p className="mt-0.5 text-sm font-semibold text-[#171717]">{booking.boarding_stop}</p>
            </div>
          )}
          {booking.dropping_stop && (
            <div>
              <p className="text-xs font-medium text-[#737373]">Dropping Point</p>
              <p className="mt-0.5 text-sm font-semibold text-[#171717]">{booking.dropping_stop}</p>
            </div>
          )}
        </div>

        {/* Passengers */}
        <div className="mt-6 border-t border-[#E5E5E5] pt-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#737373]">
            Passengers & Seats
          </h2>
          <div className="mt-3 divide-y divide-[#E5E5E5] rounded-xl border border-[#E5E5E5]">
            {booking.seats.map((s) => (
              <div key={s.seat_number} className="flex items-center justify-between px-4 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-8 min-w-[36px] items-center justify-center rounded-lg bg-[#0F172A] px-2 text-xs font-bold text-white">
                    #{s.seat_number}
                  </span>
                  <div>
                    <p className="font-semibold text-[#171717]">
                      {s.passenger_name || booking.customer_name || 'Passenger'}
                    </p>
                    <p className="text-xs text-[#737373]">
                      {s.passenger_gender === 'female' ? (
                        <span className="text-[#9D174D] font-medium">Female ♀</span>
                      ) : (
                        <span className="text-[#1E40AF] font-medium">Male ♂</span>
                      )}
                    </p>
                  </div>
                </div>
                <span className="font-semibold text-[#171717]">{formatLkr(s.price_lkr)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Boarding Verification Pass */}
        {isConfirmed && (
          <div className="mt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">Boarding Verification</p>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Present booking reference <span className="font-mono font-bold text-[#0F172A]">{booking.booking_ref}</span> and valid NIC / Passport to the conductor 15 minutes before departure.
              </p>
            </div>
            <div className="shrink-0 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-center">
              <span className="block text-[10px] font-semibold uppercase text-[#64748B]">Pass Code</span>
              <span className="font-mono text-sm font-bold tracking-wider text-[#0B1F3A]">{booking.booking_ref}</span>
            </div>
          </div>
        )}

        {/* Total */}
        <div className="mt-5 flex items-center justify-between rounded-xl bg-[#FAFAFA] px-4 py-3.5">
          <div>
            <p className="text-xs text-[#737373]">Contact: {booking.customer_name} · {booking.customer_phone}</p>
            <p className="text-xs text-[#737373]">Includes service fee ({formatLkr(booking.service_fee_lkr)})</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-[#737373]">Total Amount</p>
            <p className="text-lg font-bold text-[#171717]">{formatLkr(booking.total_amount_lkr)}</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E5E5] pt-4 text-xs text-[#737373]">
          <span className="flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 text-[#0F172A]" />
            Need help? Call Ransilu Express Support: +94 11 234 5678
          </span>
          <Link to="/" className="font-semibold text-[#0F172A] hover:underline no-print">
            Book Another Journey →
          </Link>
        </div>
      </div>
    </div>
  );
}
