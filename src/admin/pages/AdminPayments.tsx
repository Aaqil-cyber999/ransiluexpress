import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Wallet, Download, RotateCcw, CheckCircle2, Banknote, Info } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useConfirm } from '../../components/ConfirmModal';
import { formatLkr } from '../../lib/format';
import type { UserProfile } from '../../types/booking';
import {
  downloadCsv,
  formatDateTime,
  paymentStatusMeta,
  providerLabel,
  type AdminPayment,
} from '../adminUtils';
import {
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  NoticeBanner,
  Pill,
  StatCard,
  btnDanger,
  btnPrimary,
  btnSecondary,
  inputCls,
  selectCls,
} from '../adminUi';

interface UnpaidBooking {
  id: string;
  booking_ref: string;
  customer_name: string | null;
  customer_phone: string | null;
  total_amount_lkr: number;
  status: string;
  payment_method: string | null;
  created_at: string;
  trips: { departure_time: string; routes: { origin: string; destination: string } | null } | null;
}

function colomboDateKey(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

function todayKey(): string {
  return colomboDateKey(new Date().toISOString());
}

function monthKey(): string {
  return todayKey().slice(0, 7);
}

export function AdminPayments({ profile }: { profile: UserProfile }) {
  const confirm = useConfirm();
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [unpaid, setUnpaid] = useState<UnpaidBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<'transactions' | 'unpaid' | 'refunds' | 'reports'>('transactions');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [providerFilter, setProviderFilter] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Record payment modal
  const [payTarget, setPayTarget] = useState<UnpaidBooking | null>(null);
  const [payProvider, setPayProvider] = useState('cash');
  const [payRef, setPayRef] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  const canWrite = profile.role === 'super_admin' || profile.role === 'admin' || profile.role === 'staff';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [payRes, bookRes] = await Promise.all([
      supabase
        .from('payments')
        .select('id, booking_id, provider, provider_tx_id, amount_lkr, currency, status, verified_at, created_at, raw_payload, bookings(booking_ref, customer_name, customer_phone, total_amount_lkr, status)')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase
        .from('bookings')
        .select('id, booking_ref, customer_name, customer_phone, total_amount_lkr, status, payment_method, created_at, trips!bookings_trip_id_fkey(departure_time, routes(origin, destination))')
        .in('status', ['confirmed', 'awaiting_payment', 'payment_verifying', 'held'])
        .order('created_at', { ascending: false })
        .limit(400),
    ]);
    if (payRes.error) setError(payRes.error.message);
    else setPayments((payRes.data || []) as unknown as AdminPayment[]);
    if (bookRes.data) setUnpaid(bookRes.data as unknown as UnpaidBooking[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const verifiedBookingIds = useMemo(() => {
    const s = new Set<string>();
    for (const p of payments) if (p.status === 'verified') s.add(p.booking_id);
    return s;
  }, [payments]);

  const unpaidList = useMemo(() => unpaid.filter((b) => !verifiedBookingIds.has(b.id)), [unpaid, verifiedBookingIds]);

  const verifiedPayments = useMemo(() => payments.filter((p) => p.status === 'verified'), [payments]);
  const refundedPayments = useMemo(() => payments.filter((p) => p.status === 'refunded'), [payments]);

  const totals = useMemo(() => {
    const today = todayKey();
    const month = monthKey();
    let todaySum = 0;
    let monthSum = 0;
    let allSum = 0;
    for (const p of verifiedPayments) {
      const key = colomboDateKey(p.verified_at || p.created_at);
      allSum += p.amount_lkr;
      if (key === today) todaySum += p.amount_lkr;
      if (key.slice(0, 7) === month) monthSum += p.amount_lkr;
    }
    const refundedSum = refundedPayments.reduce((s, p) => s + p.amount_lkr, 0);
    const unpaidAmount = unpaidList.reduce((s, b) => s + b.total_amount_lkr, 0);
    return { todaySum, monthSum, allSum, refundedSum, unpaidAmount };
  }, [verifiedPayments, refundedPayments, unpaidList]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (providerFilter !== 'all' && (p.provider || '').toLowerCase() !== providerFilter) return false;
      if (!q) return true;
      const hay = `${p.provider_tx_id || ''} ${p.bookings?.booking_ref || ''} ${p.bookings?.customer_name || ''} ${p.bookings?.customer_phone || ''} ${p.provider}`.toLowerCase();
      return hay.includes(q);
    });
  }, [payments, search, statusFilter, providerFilter]);

  const dailyReport = useMemo(() => {
    const map = new Map<string, { date: string; count: number; total: number; cash: number; online: number; refunded: number }>();
    for (const p of verifiedPayments) {
      const d = colomboDateKey(p.verified_at || p.created_at);
      const row = map.get(d) || { date: d, count: 0, total: 0, cash: 0, online: 0, refunded: 0 };
      row.count += 1;
      row.total += p.amount_lkr;
      if ((p.provider || '').toLowerCase() === 'cash') row.cash += p.amount_lkr;
      else row.online += p.amount_lkr;
      map.set(d, row);
    }
    for (const p of refundedPayments) {
      const d = colomboDateKey(p.verified_at || p.created_at);
      const row = map.get(d) || { date: d, count: 0, total: 0, cash: 0, online: 0, refunded: 0 };
      row.refunded += p.amount_lkr;
      map.set(d, row);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [verifiedPayments, refundedPayments]);

  const monthlyReport = useMemo(() => {
    const map = new Map<string, { month: string; count: number; total: number; cash: number; online: number; refunded: number }>();
    for (const p of verifiedPayments) {
      const m = colomboDateKey(p.verified_at || p.created_at).slice(0, 7);
      const row = map.get(m) || { month: m, count: 0, total: 0, cash: 0, online: 0, refunded: 0 };
      row.count += 1;
      row.total += p.amount_lkr;
      if ((p.provider || '').toLowerCase() === 'cash') row.cash += p.amount_lkr;
      else row.online += p.amount_lkr;
      map.set(m, row);
    }
    for (const p of refundedPayments) {
      const m = colomboDateKey(p.verified_at || p.created_at).slice(0, 7);
      const row = map.get(m) || { month: m, count: 0, total: 0, cash: 0, online: 0, refunded: 0 };
      row.refunded += p.amount_lkr;
      map.set(m, row);
    }
    return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
  }, [verifiedPayments, refundedPayments]);

  const recordPayment = async () => {
    if (!payTarget) return;
    setPayBusy(true);
    setError(null);
    const { error: err } = await supabase.rpc('admin_record_payment', {
      p_booking_id: payTarget.id,
      p_provider: payProvider,
      p_status: 'verified',
      p_amount_lkr: null,
      p_reference: payRef.trim(),
    });
    setPayBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setNotice(`Payment of ${formatLkr(payTarget.total_amount_lkr)} recorded for ${payTarget.booking_ref}.`);
    setPayTarget(null);
    setPayRef('');
    load();
  };

  const refundPayment = async (p: AdminPayment) => {
    const ok = await confirm({
      title: 'Track Refund?',
      message: `Track a refund of ${formatLkr(p.amount_lkr)} for booking ${p.bookings?.booking_ref || ''}? Issue the actual money return separately.`,
      confirmText: 'Mark refunded',
      cancelText: 'Cancel',
      variant: 'warning',
    });
    if (!ok) return;
    setBusyId(p.id);
    setError(null);
    const { error: err } = await supabase.rpc('admin_record_payment', {
      p_booking_id: p.booking_id,
      p_provider: 'refund',
      p_status: 'refunded',
      p_amount_lkr: null,
      p_reference: 'Refund marked from Payments page',
    });
    setBusyId(null);
    if (err) {
      setError(err.message);
      return;
    }
    setNotice('Refund recorded.');
    load();
  };

  const exportTransactionsCsv = () => {
    const rows: Array<Array<string | number | null | undefined>> = [
      ['Date', 'Booking', 'Customer', 'Phone', 'Amount LKR', 'Method', 'Reference', 'Status', 'Verified at'],
      ...filteredPayments.map((p) => [
        formatDateTime(p.created_at),
        p.bookings?.booking_ref || '',
        p.bookings?.customer_name || '',
        p.bookings?.customer_phone || '',
        p.amount_lkr,
        providerLabel(p.provider),
        p.provider_tx_id || '',
        p.status,
        p.verified_at ? formatDateTime(p.verified_at) : '',
      ]),
    ];
    downloadCsv(`ransilu-transactions-${todayKey()}.csv`, rows);
  };

  const exportReportCsv = () => {
    const rows: Array<Array<string | number | null | undefined>> = [
      ['Ransilu Express — Payment report', `Generated ${todayKey()}`],
      [],
      ['Daily report'],
      ['Date', 'Verified payments', 'Total LKR', 'Cash LKR', 'Online/other LKR', 'Refunded LKR'],
      ...dailyReport.map((r) => [r.date, r.count, r.total, r.cash, r.online, r.refunded]),
      [],
      ['Monthly report'],
      ['Month', 'Verified payments', 'Total LKR', 'Cash LKR', 'Online/other LKR', 'Refunded LKR'],
      ...monthlyReport.map((r) => [r.month, r.count, r.total, r.cash, r.online, r.refunded]),
    ];
    downloadCsv(`ransilu-payment-report-${todayKey()}.csv`, rows);
  };

  const tabs: Array<{ id: typeof tab; label: string; count?: number }> = [
    { id: 'transactions', label: 'All transactions', count: payments.length },
    { id: 'unpaid', label: 'Unpaid bookings', count: unpaidList.length },
    { id: 'refunds', label: 'Refund tracking', count: refundedPayments.length },
    { id: 'reports', label: 'Daily & monthly reports' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Payment Management</h2>
          <p className="text-xs text-slate-500">Transactions, cash/online methods, references, refunds and daily/monthly reports.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={exportTransactionsCsv} className={btnSecondary}><Download className="h-3.5 w-3.5" /> Export CSV</button>
          <button type="button" onClick={load} className={btnSecondary} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[11px] text-blue-800">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Online payment status is updated only through verified backend payment callbacks (<code className="font-mono">verify_payment_webhook</code>), never from the browser.
          Recording a payment here is for cash / bank receipts and is written to the audit log.
        </span>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Today's payments" value={formatLkr(totals.todaySum)} sub={todayKey()} icon={<Banknote className="h-4 w-4" />} tone="emerald" />
        <StatCard label="This month" value={formatLkr(totals.monthSum)} sub={monthKey()} icon={<Wallet className="h-4 w-4" />} tone="blue" />
        <StatCard label="Unpaid bookings" value={unpaidList.length} sub={`${formatLkr(totals.unpaidAmount)} outstanding`} icon={<RefreshCw className="h-4 w-4" />} tone="amber" />
        <StatCard label="Refunded" value={formatLkr(totals.refundedSum)} sub={`${refundedPayments.length} refund(s) · verified total ${formatLkr(totals.allSum)}`} icon={<RotateCcw className="h-4 w-4" />} tone="purple" />
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              tab === t.id ? 'bg-[#0B1F3A] text-white shadow' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === t.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {(tab === 'transactions' || tab === 'refunds') && (
        <Card padding="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className={`${inputCls} pl-9`} placeholder="Search reference, booking ID, customer…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {tab === 'transactions' && (
              <>
                <select className={`${selectCls} w-36`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="all">All statuses</option>
                  <option value="verified">Paid</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <select className={`${selectCls} w-36`} value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)}>
                  <option value="all">All methods</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="card">Card</option>
                  <option value="online">Online</option>
                </select>
              </>
            )}
          </div>
        </Card>
      )}

      {tab === 'transactions' && (
        <Card padding="p-0">
          {loading ? (
            <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100" />)}</div>
          ) : filteredPayments.length === 0 ? (
            <div className="p-5"><EmptyState icon={<Wallet className="h-7 w-7" />} title="No transactions found" text="Payments recorded through webhooks or the admin panel will appear here." /></div>
          ) : (
            <div className="max-h-[60vh] overflow-auto">
              <table className="w-full min-w-[950px] text-left text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50">
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                    <th className="px-5 py-3 font-semibold">Date</th>
                    <th className="px-3 py-3 font-semibold">Booking</th>
                    <th className="px-3 py-3 font-semibold">Customer</th>
                    <th className="px-3 py-3 font-semibold">Amount</th>
                    <th className="px-3 py-3 font-semibold">Method</th>
                    <th className="px-3 py-3 font-semibold">Reference</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    {canWrite && <th className="px-5 py-3 text-right font-semibold">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredPayments.map((p) => {
                    const pm = paymentStatusMeta(p.status);
                    return (
                      <tr key={p.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                        <td className="px-5 py-3 text-slate-600">{formatDateTime(p.verified_at || p.created_at)}</td>
                        <td className="px-3 py-3">
                          <p className="font-bold text-slate-800">{p.bookings?.booking_ref || '—'}</p>
                          <p className="text-[10px] text-slate-400">{p.bookings?.status || ''}</p>
                        </td>
                        <td className="px-3 py-3 text-slate-700">{p.bookings?.customer_name || '—'}<span className="block text-[10px] text-slate-400">{p.bookings?.customer_phone}</span></td>
                        <td className="px-3 py-3 font-semibold text-slate-800">{formatLkr(p.amount_lkr)}</td>
                        <td className="px-3 py-3 text-slate-600">{providerLabel(p.provider)}</td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-500">{p.provider_tx_id || '—'}</td>
                        <td className="px-3 py-3"><Pill label={pm.label} cls={pm.cls} /></td>
                        {canWrite && (
                          <td className="px-5 py-3 text-right">
                            {p.status === 'verified' && (
                              <button type="button" onClick={() => refundPayment(p)} disabled={busyId === p.id} className={btnDanger}>
                                <RotateCcw className="h-3.5 w-3.5" /> {busyId === p.id ? '…' : 'Refund'}
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'unpaid' && (
        <Card padding="p-0">
          {unpaidList.length === 0 ? (
            <div className="p-5"><EmptyState icon={<CheckCircle2 className="h-7 w-7 text-emerald-500" />} title="All bookings are paid" text="There are no confirmed bookings with an outstanding payment." /></div>
          ) : (
            <div className="max-h-[60vh] overflow-auto">
              <table className="w-full min-w-[850px] text-left text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50">
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                    <th className="px-5 py-3 font-semibold">Booking</th>
                    <th className="px-3 py-3 font-semibold">Customer</th>
                    <th className="px-3 py-3 font-semibold">Journey</th>
                    <th className="px-3 py-3 font-semibold">Amount due</th>
                    <th className="px-3 py-3 font-semibold">Preferred method</th>
                    <th className="px-3 py-3 font-semibold">Booked</th>
                    {canWrite && <th className="px-5 py-3 text-right font-semibold">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {unpaidList.map((b) => (
                    <tr key={b.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                      <td className="px-5 py-3 font-bold text-slate-800">{b.booking_ref}<span className="block text-[10px] font-normal text-slate-400">{b.status}</span></td>
                      <td className="px-3 py-3 text-slate-700">{b.customer_name || '—'}<span className="block text-[10px] text-slate-400">{b.customer_phone}</span></td>
                      <td className="px-3 py-3 text-slate-600">{b.trips?.routes ? `${b.trips.routes.origin} → ${b.trips.routes.destination}` : '—'}<span className="block text-[10px] text-slate-400">{b.trips ? formatDateTime(b.trips.departure_time) : ''}</span></td>
                      <td className="px-3 py-3 font-bold text-amber-700">{formatLkr(b.total_amount_lkr)}</td>
                      <td className="px-3 py-3 text-slate-600">{providerLabel(b.payment_method)}</td>
                      <td className="px-3 py-3 text-slate-500">{formatDateTime(b.created_at)}</td>
                      {canWrite && (
                        <td className="px-5 py-3 text-right">
                          <button type="button" onClick={() => { setError(null); setPayProvider('cash'); setPayRef(''); setPayTarget(b); }} className={btnPrimary}>
                            <Banknote className="h-3.5 w-3.5" /> Record payment
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'refunds' && (
        <Card padding="p-0">
          {refundedPayments.length === 0 ? (
            <div className="p-5"><EmptyState icon={<RotateCcw className="h-7 w-7" />} title="No refunds recorded" text="Refunds tracked from cancelled paid bookings will appear here." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
                    <th className="px-5 py-3 font-semibold">Booking</th>
                    <th className="px-3 py-3 font-semibold">Customer</th>
                    <th className="px-3 py-3 font-semibold">Refunded amount</th>
                    <th className="px-3 py-3 font-semibold">Original method</th>
                    <th className="px-3 py-3 font-semibold">Reference</th>
                    <th className="px-3 py-3 font-semibold">Paid at</th>
                  </tr>
                </thead>
                <tbody>
                  {refundedPayments.map((p) => (
                    <tr key={p.id} className="border-b border-slate-50 last:border-0">
                      <td className="px-5 py-3 font-bold text-slate-800">{p.bookings?.booking_ref || '—'}</td>
                      <td className="px-3 py-3 text-slate-700">{p.bookings?.customer_name || '—'}<span className="block text-[10px] text-slate-400">{p.bookings?.customer_phone}</span></td>
                      <td className="px-3 py-3 font-bold text-purple-700">{formatLkr(p.amount_lkr)}</td>
                      <td className="px-3 py-3 text-slate-600">{providerLabel(p.provider)}</td>
                      <td className="px-3 py-3 font-mono text-[11px] text-slate-500">{p.provider_tx_id || '—'}</td>
                      <td className="px-3 py-3 text-slate-500">{formatDateTime(p.verified_at || p.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'reports' && (
        <div className="space-y-4">
          <Card
            title="Daily payment report"
            subtitle="Verified payments per day (Colombo time)"
            padding="p-0"
            actions={<button type="button" onClick={exportReportCsv} className={btnSecondary}><Download className="h-3.5 w-3.5" /> Export CSV</button>}
          >
            {dailyReport.length === 0 ? (
              <div className="p-5"><EmptyState title="No payment data yet" /></div>
            ) : (
              <div className="max-h-80 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                      <th className="px-5 py-2.5 font-semibold">Date</th>
                      <th className="px-3 py-2.5 font-semibold">Payments</th>
                      <th className="px-3 py-2.5 font-semibold">Total</th>
                      <th className="px-3 py-2.5 font-semibold">Cash</th>
                      <th className="px-3 py-2.5 font-semibold">Online / other</th>
                      <th className="px-3 py-2.5 font-semibold">Refunded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dailyReport.map((r) => (
                      <tr key={r.date} className="border-b border-slate-50 last:border-0">
                        <td className="px-5 py-2.5 font-semibold text-slate-700">{r.date}</td>
                        <td className="px-3 py-2.5 text-slate-600">{r.count}</td>
                        <td className="px-3 py-2.5 font-bold text-slate-800">{formatLkr(r.total)}</td>
                        <td className="px-3 py-2.5 text-slate-600">{formatLkr(r.cash)}</td>
                        <td className="px-3 py-2.5 text-slate-600">{formatLkr(r.online)}</td>
                        <td className="px-3 py-2.5 text-purple-700">{r.refunded ? formatLkr(r.refunded) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Monthly payment report" subtitle="Verified payments per month" padding="p-0">
            {monthlyReport.length === 0 ? (
              <div className="p-5"><EmptyState title="No payment data yet" /></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
                      <th className="px-5 py-2.5 font-semibold">Month</th>
                      <th className="px-3 py-2.5 font-semibold">Payments</th>
                      <th className="px-3 py-2.5 font-semibold">Total</th>
                      <th className="px-3 py-2.5 font-semibold">Cash</th>
                      <th className="px-3 py-2.5 font-semibold">Online / other</th>
                      <th className="px-3 py-2.5 font-semibold">Refunded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyReport.map((r) => (
                      <tr key={r.month} className="border-b border-slate-50 last:border-0">
                        <td className="px-5 py-2.5 font-semibold text-slate-700">{r.month}</td>
                        <td className="px-3 py-2.5 text-slate-600">{r.count}</td>
                        <td className="px-3 py-2.5 font-bold text-slate-800">{formatLkr(r.total)}</td>
                        <td className="px-3 py-2.5 text-slate-600">{formatLkr(r.cash)}</td>
                        <td className="px-3 py-2.5 text-slate-600">{formatLkr(r.online)}</td>
                        <td className="px-3 py-2.5 text-purple-700">{r.refunded ? formatLkr(r.refunded) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Record payment modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Record payment"
        subtitle={payTarget ? `${payTarget.booking_ref} · ${payTarget.customer_name || '—'} · due ${formatLkr(payTarget.total_amount_lkr)}` : ''}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setPayTarget(null)} className={btnSecondary}>Cancel</button>
            <button type="button" onClick={recordPayment} disabled={payBusy} className={btnPrimary}>{payBusy ? 'Saving…' : 'Mark as paid'}</button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Payment method">
            <select className={selectCls} value={payProvider} onChange={(e) => setPayProvider(e.target.value)}>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="card">Card (counter terminal)</option>
              <option value="online">Online</option>
            </select>
          </Field>
          <Field label="Payment reference (optional)" hint="Receipt number or bank transaction reference for reconciliation.">
            <input className={inputCls} value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="e.g. REC-1042" />
          </Field>
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            The full booking total of {payTarget ? formatLkr(payTarget.total_amount_lkr) : '—'} will be marked as verified and the booking confirmed.
          </p>
        </div>
      </Modal>
    </div>
  );
}
