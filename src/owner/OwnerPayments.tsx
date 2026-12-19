import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Search, Wallet } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatLkr } from '../lib/format';
import type { UserProfile } from '../types/booking';
import {
  formatDateTime,
  paymentStatusMeta,
  providerLabel,
  type AdminPayment,
} from '../admin/adminUtils';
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
  mBtnGhost,
  mCard,
  mInput,
  mLabel,
  mSelect,
} from './OwnerUi';

interface UnpaidBooking {
  id: string;
  booking_ref: string;
  customer_name: string;
  customer_phone: string;
  total_amount_lkr: number;
  status: string;
  created_at: string;
  trips: { departure_time: string; routes: { origin: string; destination: string } | null } | null;
  payments: Array<{ status: string }> | null;
}

const PAYMENT_SELECT =
  'id, booking_id, provider, provider_tx_id, amount_lkr, currency, status, verified_at, created_at, bookings(booking_ref, customer_name, customer_phone, total_amount_lkr, status)';

function colomboDay(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

function providerTone(provider: string): 'green' | 'blue' | 'purple' | 'slate' {
  const p = (provider || '').toLowerCase();
  if (p === 'cash') return 'green';
  if (p === 'card' || p === 'online') return 'blue';
  if (p === 'bank_transfer' || p === 'bank') return 'purple';
  return 'slate';
}

export function OwnerPayments({ profile }: { profile: UserProfile }) {
  void profile;
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [unpaid, setUnpaid] = useState<UnpaidBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<'transactions' | 'unpaid'>('transactions');
  const [search, setSearch] = useState('');

  const [payTarget, setPayTarget] = useState<UnpaidBooking | null>(null);
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    const [payRes, bookRes] = await Promise.all([
      supabase.from('payments').select(PAYMENT_SELECT).order('created_at', { ascending: false }).limit(150),
      supabase
        .from('bookings')
        .select(
          'id, booking_ref, customer_name, customer_phone, total_amount_lkr, status, created_at, trips!bookings_trip_id_fkey(departure_time, routes(origin, destination)), payments(status)'
        )
        .in('status', ['confirmed', 'awaiting_payment', 'payment_verifying'])
        .order('created_at', { ascending: false })
        .limit(120),
    ]);
    if (payRes.error) setError(payRes.error.message);
    else setPayments((payRes.data || []) as unknown as AdminPayment[]);
    if (bookRes.error) setError(bookRes.error.message);
    else {
      const rows = (bookRes.data || []) as unknown as UnpaidBooking[];
      setUnpaid(rows.filter((b) => !(b.payments || []).some((p) => p.status === 'verified')));
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel('mobile-admin-payments')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => load(true))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  const summary = useMemo(() => {
    const today = colomboDay(new Date().toISOString());
    const month = today.slice(0, 7);
    let todayTotal = 0;
    let monthTotal = 0;
    for (const p of payments) {
      if (p.status !== 'verified') continue;
      const d = colomboDay(p.verified_at || p.created_at);
      const amt = p.amount_lkr || 0;
      if (d === today) todayTotal += amt;
      if (d.slice(0, 7) === month) monthTotal += amt;
    }
    const outstanding = unpaid.reduce((s, b) => s + (b.total_amount_lkr || 0), 0);
    return { todayTotal, monthTotal, outstanding, unpaidCount: unpaid.length };
  }, [payments, unpaid]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter((p) =>
      `${p.bookings?.booking_ref || ''} ${p.bookings?.customer_name || ''} ${p.bookings?.customer_phone || ''} ${p.provider_tx_id || ''} ${providerLabel(p.provider)}`
        .toLowerCase()
        .includes(q)
    );
  }, [payments, search]);

  const filteredUnpaid = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return unpaid;
    return unpaid.filter((b) => `${b.booking_ref} ${b.customer_name} ${b.customer_phone}`.toLowerCase().includes(q));
  }, [unpaid, search]);

  const openRecord = (b: UnpaidBooking) => {
    setPayTarget(b);
    setMethod('cash');
    setReference('');
    setSheetError(null);
  };

  const record = async () => {
    if (!payTarget) return;
    setBusy(true);
    setSheetError(null);
    const { error: rpcError } = await supabase.rpc('admin_record_payment', {
      p_booking_id: payTarget.id,
      p_provider: method,
      p_status: 'verified',
      p_amount_lkr: payTarget.total_amount_lkr,
      p_reference: reference.trim(),
    });
    setBusy(false);
    if (rpcError) {
      setSheetError(rpcError.message);
      return;
    }
    setNotice(`${formatLkr(payTarget.total_amount_lkr)} recorded as paid for ${payTarget.booking_ref}.`);
    setPayTarget(null);
    await load(true);
  };

  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-3 gap-2.5">
        <div className={mCard}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Today</p>
          <p className="mt-1 text-base font-extrabold tracking-tight text-slate-900">{formatLkr(summary.todayTotal)}</p>
          <p className="text-[10px] text-slate-400">received</p>
        </div>
        <div className={mCard}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">This month</p>
          <p className="mt-1 text-base font-extrabold tracking-tight text-slate-900">{formatLkr(summary.monthTotal)}</p>
          <p className="text-[10px] text-slate-400">verified</p>
        </div>
        <div className={mCard}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Due</p>
          <p className="mt-1 text-base font-extrabold tracking-tight text-amber-600">{formatLkr(summary.outstanding)}</p>
          <p className="text-[10px] text-slate-400">{summary.unpaidCount} unpaid</p>
        </div>
      </div>

      <p className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-sky-800">
        Online payment status updates only via verified backend callbacks. Recording here is for cash / bank / counter receipts and is written to the audit log.
      </p>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className={`${mInput} pl-10`}
            placeholder="Search ref, booking, customer or txn"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <MRefresh onClick={() => load(true)} busy={refreshing} />
      </div>

      <div className="flex gap-2">
        <MChip active={tab === 'transactions'} onClick={() => setTab('transactions')}>
          Transactions {payments.length}
        </MChip>
        <MChip active={tab === 'unpaid'} onClick={() => setTab('unpaid')}>
          Unpaid {unpaid.length}
        </MChip>
      </div>

      <MError message={error} />
      <MNotice message={notice} />

      {loading ? (
        <MSkeleton />
      ) : tab === 'transactions' ? (
        filteredPayments.length === 0 ? (
          <MEmpty icon={<CreditCard className="h-8 w-8" />} title="No transactions found" text="Recorded payments and verified callbacks will appear here." />
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {filteredPayments.map((p) => {
              const st = paymentStatusMeta(p.status);
              return (
                <div key={p.id} className={mCard}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold tracking-tight text-slate-900">{formatLkr(p.amount_lkr)}</p>
                      <p className="mt-0.5 truncate text-xs font-semibold text-slate-700">
                        {p.bookings?.booking_ref || '—'} · {p.bookings?.customer_name || '—'}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">{p.bookings?.customer_phone || '—'}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                      <MBadge tone={providerTone(p.provider)}>{providerLabel(p.provider)}</MBadge>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[10px] text-slate-400">
                    <span className="truncate">{p.provider_tx_id ? `Ref ${p.provider_tx_id}` : 'No reference'}</span>
                    <span className="shrink-0">{formatDateTime(p.verified_at || p.created_at)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : filteredUnpaid.length === 0 ? (
        <MEmpty icon={<Wallet className="h-8 w-8" />} title="Nothing outstanding" text="All active bookings have a verified payment." />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {filteredUnpaid.map((b) => (
            <div key={b.id} className={mCard}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-[13px] font-bold tracking-tight text-slate-900">{b.booking_ref}</p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-slate-700">{b.customer_name || '—'}</p>
                  <p className="truncate text-[11px] text-slate-400">{b.customer_phone || '—'}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-extrabold text-slate-900">{formatLkr(b.total_amount_lkr)}</p>
                  <MBadge tone="red">Unpaid</MBadge>
                </div>
              </div>
              <div className="mt-2 flex items-end justify-between gap-2 border-t border-slate-100 pt-2.5">
                <div className="min-w-0 text-[11px] text-slate-500">
                  <p className="truncate font-semibold text-slate-600">
                    {b.trips?.routes ? `${b.trips.routes.origin} → ${b.trips.routes.destination}` : '—'}
                  </p>
                  <p className="text-slate-400">{b.trips ? formatDateTime(b.trips.departure_time) : formatDateTime(b.created_at)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => openRecord(b)}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 text-xs font-semibold text-white transition hover:bg-[#16325B] active:scale-95"
                >
                  <Wallet className="h-3.5 w-3.5" /> Record payment
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Sheet
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Record payment"
        subtitle={payTarget ? `${payTarget.booking_ref} · ${payTarget.customer_name || '—'}` : undefined}
      >
        {payTarget && (
          <div className="space-y-3.5">
            <MError message={sheetError} />
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Amount received</p>
              <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900">{formatLkr(payTarget.total_amount_lkr)}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                {payTarget.trips?.routes ? `${payTarget.trips.routes.origin} → ${payTarget.trips.routes.destination} · ` : ''}
                {payTarget.trips ? formatDateTime(payTarget.trips.departure_time) : ''}
              </p>
            </div>
            <div>
              <label className={mLabel}>Payment method</label>
              <select className={mSelect} value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="card">Card (counter)</option>
              </select>
            </div>
            <div>
              <label className={mLabel}>Reference (optional)</label>
              <input className={mInput} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Receipt / slip number" />
            </div>
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              This marks the booking as fully paid and is recorded in the audit log against your account.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setPayTarget(null)} className={mBtnGhost} disabled={busy}>
                Cancel
              </button>
              <button type="button" onClick={record} className={mBtn} disabled={busy}>
                {busy ? 'Saving…' : 'Mark as paid'}
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
