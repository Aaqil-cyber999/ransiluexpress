import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Users, Eye, Ban, ShieldCheck, Mail, Phone } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useConfirm } from '../../components/ConfirmModal';
import { formatLkr } from '../../lib/format';
import type { UserProfile } from '../../types/booking';
import {
  bookingStatusMeta,
  formatDateTime,
  type AdminProfile,
} from '../adminUtils';
import {
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  NoticeBanner,
  Pill,
  btnDanger,
  btnIcon,
  btnPrimary,
  btnSecondary,
  inputCls,
  selectCls,
} from '../adminUi';

interface CustomerBooking {
  id: string;
  user_id: string | null;
  booking_ref: string;
  customer_phone: string | null;
  customer_email: string | null;
  status: string;
  total_amount_lkr: number;
  created_at: string;
  trips: { departure_time: string; routes: { origin: string; destination: string } | null } | null;
}

function digits(s: string | null | undefined): string {
  return (s || '').replace(/\D/g, '');
}

export function AdminCustomers({ profile }: { profile: UserProfile }) {
  const confirm = useConfirm();
  const [customers, setCustomers] = useState<AdminProfile[]>([]);
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'customer' | 'all'>('customer');
  const [details, setDetails] = useState<AdminProfile | null>(null);
  const [blockTarget, setBlockTarget] = useState<AdminProfile | null>(null);
  const [blockReason, setBlockReason] = useState('');
  const [busy, setBusy] = useState(false);

  const canWrite = profile.role === 'super_admin' || profile.role === 'admin' || profile.role === 'staff';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [profRes, bookRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email, phone, role, is_blocked, blocked_reason, blocked_at, permissions, created_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('bookings')
        .select('id, user_id, booking_ref, customer_phone, customer_email, status, total_amount_lkr, created_at, trips!bookings_trip_id_fkey(departure_time, routes(origin, destination))')
        .order('created_at', { ascending: false })
        .limit(1000),
    ]);
    if (profRes.error) setError(profRes.error.message);
    else setCustomers((profRes.data || []) as AdminProfile[]);
    if (bookRes.data) setBookings(bookRes.data as unknown as CustomerBooking[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const bookingsFor = useCallback(
    (c: AdminProfile): CustomerBooking[] => {
      const phone = digits(c.phone);
      const email = (c.email || '').toLowerCase();
      return bookings.filter((b) => {
        if (b.user_id === c.id) return true;
        if (b.user_id) return false;
        if (phone && digits(b.customer_phone) === phone && phone.length >= 7) return true;
        if (email && (b.customer_email || '').toLowerCase() === email) return true;
        return false;
      });
    },
    [bookings]
  );

  const statsFor = useCallback(
    (c: AdminProfile) => {
      const list = bookingsFor(c);
      const confirmed = list.filter((b) => b.status === 'confirmed');
      const cancelled = list.filter((b) => b.status === 'cancelled');
      const spent = confirmed.reduce((s, b) => s + (b.total_amount_lkr || 0), 0);
      return { list, total: list.length, confirmed: confirmed.length, cancelled: cancelled.length, spent };
    },
    [bookingsFor]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = digits(q);
    return customers.filter((c) => {
      if (roleFilter === 'customer' && c.role !== 'customer') return false;
      if (!q) return true;
      const nameMatch = (c.full_name || '').toLowerCase().includes(q);
      const emailMatch = (c.email || '').toLowerCase().includes(q);
      const phoneMatch = qDigits.length >= 3 ? digits(c.phone).includes(qDigits) : (c.phone || '').includes(q);
      return nameMatch || emailMatch || phoneMatch;
    });
  }, [customers, search, roleFilter]);

  const blockCustomer = async () => {
    if (!blockTarget) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.rpc('admin_block_customer', {
      p_user_id: blockTarget.id,
      p_blocked: true,
      p_reason: blockReason.trim(),
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setNotice(`${blockTarget.full_name || blockTarget.email} has been blocked.`);
    setBlockTarget(null);
    setBlockReason('');
    load();
  };

  const unblockCustomer = async (c: AdminProfile) => {
    const ok = await confirm({
      title: 'Unblock Customer?',
      message: `Allow ${c.full_name || c.email} to book tickets again?`,
      confirmText: 'Unblock',
      cancelText: 'Cancel',
      variant: 'info',
    });
    if (!ok) return;
    setError(null);
    setNotice(null);
    const { error: err } = await supabase.rpc('admin_block_customer', {
      p_user_id: c.id,
      p_blocked: false,
      p_reason: '',
    });
    if (err) setError(err.message);
    else {
      setNotice(`${c.full_name || c.email} has been unblocked.`);
      load();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Customer Management</h2>
          <p className="text-xs text-slate-500">Registered customers, contact details, booking history and account blocking.</p>
        </div>
        <button type="button" onClick={load} className={btnSecondary} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      <Card padding="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className={`${inputCls} pl-9`}
              placeholder="Search customers by name or phone…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className={`${selectCls} w-40`} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'customer' | 'all')}>
            <option value="customer">Customers only</option>
            <option value="all">All accounts (incl. staff)</option>
          </select>
          <span className="ml-auto text-xs font-medium text-slate-500">{filtered.length} customer{filtered.length === 1 ? '' : 's'}</span>
        </div>
      </Card>

      <Card padding="p-0">
        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2].map((i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-100" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-5"><EmptyState icon={<Users className="h-7 w-7" />} title="No customers found" text="Try a different search term." /></div>
        ) : (
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-3 py-3 font-semibold">Contact details</th>
                  <th className="px-3 py-3 font-semibold">Registered</th>
                  <th className="px-3 py-3 font-semibold">Bookings</th>
                  <th className="px-3 py-3 font-semibold">Cancellations</th>
                  <th className="px-3 py-3 font-semibold">Total spent</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const st = statsFor(c);
                  return (
                    <tr key={c.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-extrabold text-slate-600">
                            {(c.full_name || c.email || '?').slice(0, 1).toUpperCase()}
                          </span>
                          <div>
                            <p className="font-bold text-slate-800">{c.full_name || '—'}</p>
                            <p className="text-[10px] text-slate-400">{c.email || '—'}{c.role !== 'customer' ? ` · ${c.role}` : ''}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{c.phone || '—'}</td>
                      <td className="px-3 py-3 text-slate-500">{formatDateTime(c.created_at)}</td>
                      <td className="px-3 py-3 font-semibold text-slate-700">{st.total}<span className="block text-[10px] font-normal text-slate-400">{st.confirmed} confirmed</span></td>
                      <td className="px-3 py-3 text-slate-600">{st.cancelled}</td>
                      <td className="px-3 py-3 font-semibold text-slate-700">{formatLkr(st.spent)}</td>
                      <td className="px-3 py-3">
                        <Pill
                          label={c.is_blocked ? 'Blocked' : 'Active'}
                          cls={c.is_blocked ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}
                        />
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => setDetails(c)} className={btnIcon} title="View booking history & details"><Eye className="h-3.5 w-3.5" /></button>
                          {canWrite && (c.is_blocked ? (
                            <button type="button" onClick={() => unblockCustomer(c)} className={btnIcon} title="Unblock account"><ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /></button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => { setError(null); setBlockReason(''); setBlockTarget(c); }}
                              className={`${btnIcon} hover:border-red-200 hover:bg-red-50 hover:text-red-600`}
                              title="Block account for abuse"
                              disabled={c.role !== 'customer' && profile.role !== 'super_admin' && profile.role !== 'admin'}
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Customer details modal */}
      <Modal
        open={Boolean(details)}
        onClose={() => setDetails(null)}
        title={details ? details.full_name || details.email : 'Customer'}
        subtitle={details ? `Registered ${formatDateTime(details.created_at)}` : ''}
        size="lg"
        footer={
          details && canWrite && (
            details.is_blocked ? (
              <button type="button" onClick={() => { unblockCustomer(details); setDetails(null); }} className={btnPrimary}>
                <ShieldCheck className="h-3.5 w-3.5" /> Unblock account
              </button>
            ) : (
              <button type="button" onClick={() => { setBlockReason(''); setBlockTarget(details); setDetails(null); }} className={btnDanger}>
                <Ban className="h-3.5 w-3.5" /> Block account
              </button>
            )
          )
        }
      >
        {details && (() => {
          const st = statsFor(details);
          return (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-bold text-slate-800"><Mail className="h-3.5 w-3.5 text-slate-400" /> Email</p>
                  <p className="mt-1 break-all text-slate-600">{details.email || '—'}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-bold text-slate-800"><Phone className="h-3.5 w-3.5 text-slate-400" /> Phone</p>
                  <p className="mt-1 text-slate-600">{details.phone || '—'}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 text-xs">
                  <p className="font-bold text-slate-800">Account status</p>
                  <div className="mt-1.5">
                    <Pill label={details.is_blocked ? 'Blocked' : 'Active'} cls={details.is_blocked ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'} />
                    {details.is_blocked && details.blocked_reason && <p className="mt-1 text-[11px] text-red-600">Reason: {details.blocked_reason}</p>}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 py-2.5"><p className="text-lg font-extrabold text-slate-900">{st.total}</p><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Bookings</p></div>
                <div className="rounded-xl bg-emerald-50 py-2.5"><p className="text-lg font-extrabold text-emerald-700">{st.confirmed}</p><p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600">Confirmed</p></div>
                <div className="rounded-xl bg-red-50 py-2.5"><p className="text-lg font-extrabold text-red-700">{st.cancelled}</p><p className="text-[10px] font-semibold uppercase tracking-wide text-red-500">Cancelled</p></div>
                <div className="rounded-xl bg-blue-50 py-2.5"><p className="text-sm font-extrabold leading-7 text-blue-700">{formatLkr(st.spent)}</p><p className="text-[10px] font-semibold uppercase tracking-wide text-blue-500">Spent</p></div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Booking history</p>
                {st.list.length === 0 ? (
                  <EmptyState title="No bookings yet" text="This customer has not made any bookings." />
                ) : (
                  <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50">
                        <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                          <th className="px-3 py-2 font-semibold">Booking</th>
                          <th className="px-3 py-2 font-semibold">Journey</th>
                          <th className="px-3 py-2 font-semibold">Booked on</th>
                          <th className="px-3 py-2 font-semibold">Amount</th>
                          <th className="px-3 py-2 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {st.list.map((b) => {
                          const sm = bookingStatusMeta(b.status);
                          return (
                            <tr key={b.id} className="border-b border-slate-50 last:border-0">
                              <td className="px-3 py-2 font-bold text-slate-800">{b.booking_ref}</td>
                              <td className="px-3 py-2 text-slate-600">
                                {b.trips?.routes ? `${b.trips.routes.origin} → ${b.trips.routes.destination}` : '—'}
                                <span className="block text-[10px] text-slate-400">{b.trips ? formatDateTime(b.trips.departure_time) : ''}</span>
                              </td>
                              <td className="px-3 py-2 text-slate-500">{formatDateTime(b.created_at)}</td>
                              <td className="px-3 py-2 font-semibold text-slate-700">{formatLkr(b.total_amount_lkr)}</td>
                              <td className="px-3 py-2"><Pill label={sm.label} cls={sm.cls} /></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Block modal */}
      <Modal
        open={Boolean(blockTarget)}
        onClose={() => setBlockTarget(null)}
        title="Block customer account"
        subtitle={blockTarget ? `${blockTarget.full_name || '—'} · ${blockTarget.email || ''}` : ''}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setBlockTarget(null)} className={btnSecondary}>Cancel</button>
            <button type="button" onClick={blockCustomer} disabled={busy} className={btnDanger}>{busy ? 'Blocking…' : 'Block account'}</button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Reason (shown to the customer on sign-in)">
            <select className={`${selectCls} mb-2`} onChange={(e) => setBlockReason(e.target.value)} defaultValue="">
              <option value="" disabled>Quick reason…</option>
              <option value="Repeated no-shows after booking">Repeated no-shows after booking</option>
              <option value="Abusive behaviour">Abusive behaviour</option>
              <option value="Fraudulent payment activity">Fraudulent payment activity</option>
              <option value="Violation of terms and conditions">Violation of terms and conditions</option>
            </select>
            <input className={inputCls} value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="Describe the reason…" />
          </Field>
          <p className="rounded-xl bg-red-50 px-3 py-2 text-[11px] text-red-700">
            Blocked customers are signed out immediately and cannot sign in to book tickets.
          </p>
        </div>
      </Modal>
    </div>
  );
}
