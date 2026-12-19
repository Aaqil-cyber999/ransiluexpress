import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, RefreshCw, Send, Megaphone, AlertTriangle, Clock, CalendarClock, Ticket } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatColomboTime, formatColomboDate } from '../../lib/format';
import type { UserProfile } from '../../types/booking';
import { formatDateTime, todayColomboIso } from '../adminUtils';
import {
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  NoticeBanner,
  Pill,
  btnPrimary,
  btnSecondary,
  inputCls,
  selectCls,
  textareaCls,
} from '../adminUi';

interface NotificationRow {
  id: string;
  user_id: string | null;
  booking_id: string | null;
  channel: string;
  recipient: string;
  subject: string;
  body: string;
  status: string;
  type: string | null;
  audience: string | null;
  created_at: string;
}

interface NotifyTrip {
  id: string;
  departure_time: string;
  routes: { origin: string; destination: string } | null;
  buses: { name: string; registration_number: string } | null;
}

interface NotifyCustomer {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  is_blocked: boolean;
}

type AudienceId = 'all_customers' | 'trip_bookings' | 'customer' | 'admins';
type ChannelId = 'in_app' | 'email' | 'sms' | 'whatsapp';

const TYPE_OPTIONS = [
  { id: 'general', label: 'General announcement' },
  { id: 'booking', label: 'Booking notification' },
  { id: 'trip_change', label: 'Trip change alert' },
  { id: 'cancellation', label: 'Cancellation notice' },
  { id: 'departure_reminder', label: 'Departure reminder' },
  { id: 'payment', label: 'Payment notice' },
  { id: 'admin_alert', label: 'Admin alert' },
];

const CHANNEL_OPTIONS: Array<{ id: ChannelId; label: string; note: string }> = [
  { id: 'in_app', label: 'In-app', note: 'Delivered instantly to the customer inbox / log' },
  { id: 'email', label: 'Email', note: 'Queued for email delivery' },
  { id: 'sms', label: 'SMS', note: 'Queued for SMS gateway' },
  { id: 'whatsapp', label: 'WhatsApp', note: 'Queued for WhatsApp gateway' },
];

const TYPE_STYLE: Record<string, string> = {
  new_booking: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  payment_failure: 'border-red-200 bg-red-50 text-red-700',
  payment_refund: 'border-amber-200 bg-amber-50 text-amber-800',
  trip_change: 'border-sky-200 bg-sky-50 text-sky-700',
  cancellation: 'border-rose-200 bg-rose-50 text-rose-700',
  departure_reminder: 'border-violet-200 bg-violet-50 text-violet-700',
  booking: 'border-blue-200 bg-blue-50 text-blue-700',
  payment: 'border-amber-200 bg-amber-50 text-amber-800',
  admin_alert: 'border-slate-200 bg-slate-100 text-slate-700',
  general: 'border-slate-200 bg-slate-50 text-slate-600',
};

function typeLabel(t: string | null): string {
  const found = TYPE_OPTIONS.find((o) => o.id === t);
  if (found) return found.label;
  if (t === 'new_booking') return 'New booking alert';
  if (t === 'payment_failure') return 'Payment failure alert';
  if (t === 'payment_refund') return 'Refund alert';
  return (t || 'general').replace(/_/g, ' ');
}

export function AdminNotifications({ profile }: { profile: UserProfile }) {
  void profile;
  const [log, setLog] = useState<NotificationRow[]>([]);
  const [trips, setTrips] = useState<NotifyTrip[]>([]);
  const [customers, setCustomers] = useState<NotifyCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [logFilter, setLogFilter] = useState<'all' | 'alerts' | 'customer'>('all');

  const [type, setType] = useState('general');
  const [audience, setAudience] = useState<AudienceId>('all_customers');
  const [channel, setChannel] = useState<ChannelId>('in_app');
  const [tripId, setTripId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [notifRes, tripRes, custRes] = await Promise.all([
      supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(150),
      supabase
        .from('trips')
        .select('id, departure_time, routes(origin, destination), buses(name, registration_number)')
        .gte('departure_time', new Date().toISOString())
        .order('departure_time', { ascending: true })
        .limit(200),
      supabase
        .from('profiles')
        .select('id, full_name, email, phone, is_blocked')
        .eq('role', 'customer')
        .order('full_name', { ascending: true })
        .limit(500),
    ]);
    if (notifRes.error) setError(notifRes.error.message);
    else setLog((notifRes.data || []) as NotificationRow[]);
    setTrips((tripRes.data || []) as unknown as NotifyTrip[]);
    setCustomers((custRes.data || []) as NotifyCustomer[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Realtime: new notifications appear without polling
  useEffect(() => {
    const channelRef = supabase
      .channel('admin-notifications-log')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, (payload) => {
        const row = payload.new as NotificationRow;
        setLog((prev) => (prev.some((n) => n.id === row.id) ? prev : [row, ...prev].slice(0, 200)));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channelRef);
    };
  }, []);

  const selectedTrip = useMemo(() => trips.find((t) => t.id === tripId) || null, [trips, tripId]);
  const selectedCustomer = useMemo(() => customers.find((c) => c.id === customerId) || null, [customers, customerId]);

  const tripLabel = useCallback((t: NotifyTrip) => {
    const route = t.routes ? `${t.routes.origin} → ${t.routes.destination}` : 'Trip';
    return `${route} · ${formatColomboDate(t.departure_time)} ${formatColomboTime(t.departure_time)}`;
  }, []);

  const applyTemplate = (tpl: 'trip_change' | 'cancellation' | 'departure_reminder' | 'booking') => {
    setType(tpl);
    if (!selectedTrip) {
      setNotice('Select a trip first to use this template.');
      return;
    }
    const route = selectedTrip.routes ? `${selectedTrip.routes.origin} → ${selectedTrip.routes.destination}` : 'your trip';
    const when = `${formatColomboDate(selectedTrip.departure_time)} at ${formatColomboTime(selectedTrip.departure_time)}`;
    const bus = selectedTrip.buses ? `${selectedTrip.buses.name} (${selectedTrip.buses.registration_number})` : 'your bus';
    if (tpl === 'trip_change') {
      setSubject(`Trip update — ${route} on ${formatColomboDate(selectedTrip.departure_time)}`);
      setBody(
        `Dear passenger,\n\nPlease note that there has been a change to your scheduled journey on ${route} (${when}). ` +
          `Your bus is now ${bus}. We apologise for any inconvenience and will keep you updated with any further changes.\n\n— Ransilu Express`
      );
    } else if (tpl === 'cancellation') {
      setSubject(`Trip cancelled — ${route} on ${formatColomboDate(selectedTrip.departure_time)}`);
      setBody(
        `Dear passenger,\n\nWe regret to inform you that the ${route} service scheduled for ${when} has been cancelled. ` +
          `Our team will contact you regarding refunds or rebooking on the next available departure.\n\n— Ransilu Express`
      );
    } else if (tpl === 'departure_reminder') {
      setSubject(`Departure reminder — ${route} on ${formatColomboDate(selectedTrip.departure_time)}`);
      setBody(
        `Dear passenger,\n\nThis is a reminder that your bus on ${route} departs on ${when}. ` +
          `Please be at your boarding point at least 15 minutes before departure with your ticket.\n\n— Ransilu Express`
      );
    } else {
      setSubject(`Booking confirmed — ${route}`);
      setBody(
        `Dear passenger,\n\nYour seat on ${route} (${when}) is confirmed. ` +
          `Please arrive at the boarding point 15 minutes early and show your ticket to the conductor.\n\n— Ransilu Express`
      );
    }
    setNotice(null);
  };

  const send = async () => {
    setError(null);
    setNotice(null);
    if (!subject.trim() || !body.trim()) {
      setError('Subject and message are required.');
      return;
    }
    if (audience === 'trip_bookings' && !tripId) {
      setError('Select the trip whose passengers should receive this notification.');
      return;
    }
    if (audience === 'customer' && !customerId && !recipient.trim()) {
      setError('Choose a customer or enter a recipient email / phone.');
      return;
    }
    setSending(true);
    const payload: Record<string, unknown> = {
      p_audience: audience,
      p_channel: channel,
      p_subject: subject.trim(),
      p_body: body.trim(),
      p_type: type,
      p_user_id: null,
      p_booking_id: null,
      p_trip_id: null,
      p_recipient: '',
    };
    if (audience === 'trip_bookings') payload.p_trip_id = tripId;
    if (audience === 'customer') {
      payload.p_user_id = customerId || null;
      payload.p_recipient =
        recipient.trim() ||
        (selectedCustomer ? (channel === 'email' || channel === 'in_app' ? selectedCustomer.email || selectedCustomer.phone : selectedCustomer.phone || selectedCustomer.email) : '');
      if (!payload.p_recipient) {
        setSending(false);
        setError('That customer has no email or phone on file.');
        return;
      }
    }
    const { data, error: rpcError } = await supabase.rpc('admin_send_notification', payload);
    setSending(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const result = (data || {}) as { sent?: number; status?: string };
    setNotice(
      `Notification processed — ${result.sent ?? 0} recipient(s) · status: ${result.status || 'sent'}` +
        (channel !== 'in_app' ? ' (queued for external delivery)' : '')
    );
    setSubject('');
    setBody('');
  };

  const filteredLog = useMemo(() => {
    if (logFilter === 'alerts') return log.filter((n) => n.audience === 'admins' || n.type === 'new_booking' || n.type === 'payment_failure' || n.type === 'payment_refund');
    if (logFilter === 'customer') return log.filter((n) => n.audience !== 'admins');
    return log;
  }, [log, logFilter]);

  const todayCount = log.filter((n) => formatColomboDate(n.created_at) === formatColomboDate(todayColomboIso() + 'T12:00:00+05:30')).length;

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Notifications</h2>
          <p className="text-xs text-slate-500">Send booking notices, trip-change alerts, cancellations, departure reminders and monitor admin alerts.</p>
        </div>
        <button type="button" onClick={load} className={btnSecondary}><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
      </div>

      <ErrorBanner message={error} />
      {notice && <NoticeBanner message={notice} />}

      <div className="grid gap-4 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <Card title="Compose notification" subtitle="Broadcast to customers, a trip's passengers, a single customer, or admins" padding="p-5">
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'booking' as const, label: 'Booking notice', icon: <Ticket className="h-3.5 w-3.5" /> },
                  { id: 'trip_change' as const, label: 'Trip change', icon: <AlertTriangle className="h-3.5 w-3.5" /> },
                  { id: 'cancellation' as const, label: 'Cancellation', icon: <CalendarClock className="h-3.5 w-3.5" /> },
                  { id: 'departure_reminder' as const, label: 'Departure reminder', icon: <Clock className="h-3.5 w-3.5" /> },
                ].map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:border-[#0B1F3A] hover:bg-white hover:text-[#0B1F3A] active:scale-95"
                  >
                    {tpl.icon} {tpl.label} template
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Type">
                  <select className={`${selectCls} h-10`} value={type} onChange={(e) => setType(e.target.value)}>
                    {TYPE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                </Field>
                <Field label="Audience">
                  <select className={`${selectCls} h-10`} value={audience} onChange={(e) => { setAudience(e.target.value as AudienceId); setNotice(null); }}>
                    <option value="all_customers">All customers</option>
                    <option value="trip_bookings">Passengers on a trip</option>
                    <option value="customer">Single customer</option>
                    <option value="admins">Admins / staff</option>
                  </select>
                </Field>
                <Field label="Channel">
                  <select className={`${selectCls} h-10`} value={channel} onChange={(e) => setChannel(e.target.value as ChannelId)}>
                    {CHANNEL_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                </Field>
              </div>

              {audience === 'trip_bookings' && (
                <Field label="Trip">
                  <select className={`${selectCls} h-10`} value={tripId} onChange={(e) => setTripId(e.target.value)}>
                    <option value="">Select an upcoming trip…</option>
                    {trips.map((t) => <option key={t.id} value={t.id}>{tripLabel(t)} · {t.buses?.registration_number || ''}</option>)}
                  </select>
                </Field>
              )}

              {audience === 'customer' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Customer">
                    <select className={`${selectCls} h-10`} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                      <option value="">Select a customer…</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name || 'Unnamed'} · {c.phone || c.email}{c.is_blocked ? ' (blocked)' : ''}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Recipient override (optional)" hint="Email or phone; defaults to the customer's contact for the channel.">
                    <input className={`${inputCls} h-10`} value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="e.g. +94771234567" />
                  </Field>
                </div>
              )}

              {audience === 'admins' && (
                <Field label="Recipient label (optional)">
                  <input className={`${inputCls} h-10`} value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="admin" />
                </Field>
              )}

              <Field label="Subject">
                <input className={`${inputCls} h-10`} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Trip update — Colombo → Kandy" maxLength={140} />
              </Field>
              <Field label="Message">
                <textarea className={`${textareaCls} min-h-[140px]`} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your notification message…" />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-slate-400">
                  {CHANNEL_OPTIONS.find((c) => c.id === channel)?.note}
                  {channel !== 'in_app' && ' — external delivery requires a configured gateway; messages are stored as queued.'}
                </p>
                <button type="button" onClick={send} disabled={sending} className={btnPrimary}>
                  <Send className="h-3.5 w-3.5" /> {sending ? 'Sending…' : 'Send notification'}
                </button>
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-4 xl:col-span-2">
          <Card title="Automated admin alerts" subtitle="Created automatically by backend triggers" padding="p-5">
            <ul className="space-y-2.5 text-xs text-slate-600">
              <li className="flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                <Ticket className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span><strong className="text-slate-800">New booking</strong> — every confirmed booking raises an admin alert with the seat list and fare.</span>
              </li>
              <li className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50/60 p-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span><strong className="text-slate-800">Payment failure</strong> — failed online payments raise an admin alert for follow-up.</span>
              </li>
              <li className="flex items-start gap-2 rounded-xl border border-amber-100 bg-amber-50/60 p-3">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span><strong className="text-slate-800">Refund required / processed</strong> — cancellations and refunds on verified payments notify admins.</span>
              </li>
              <li className="flex items-start gap-2 rounded-xl border border-sky-100 bg-sky-50/60 p-3">
                <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                <span><strong className="text-slate-800">Customer notices</strong> — cancellations and reschedules made in Bookings notify the affected customer automatically.</span>
              </li>
            </ul>
          </Card>

          <Card title="Delivery log" subtitle={`${todayCount} notification(s) today · latest ${log.length}`} padding="p-0">
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
              {(['all', 'customer', 'alerts'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLogFilter(f)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    logFilter === f ? 'bg-[#0B1F3A] text-white' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {f === 'all' ? 'All' : f === 'customer' ? 'Customer' : 'Admin alerts'}
                </button>
              ))}
            </div>
            {filteredLog.length === 0 ? (
              <div className="p-5"><EmptyState icon={<Bell className="h-7 w-7" />} title="No notifications yet" text="Compose one above or wait for an automated alert." /></div>
            ) : (
              <div className="max-h-[480px] divide-y divide-slate-50 overflow-auto">
                {filteredLog.map((n) => (
                  <div key={n.id} className="px-4 py-3">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <Pill label={typeLabel(n.type)} cls={TYPE_STYLE[n.type || 'general'] || TYPE_STYLE.general} />
                      <Pill label={n.channel || 'in_app'} cls="border-slate-200 bg-white text-slate-500" />
                      <Pill
                        label={n.status || 'queued'}
                        cls={n.status === 'sent' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : n.status === 'failed' ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-800'}
                      />
                      <span className="ml-auto text-[10px] text-slate-400">{formatDateTime(n.created_at)}</span>
                    </div>
                    <p className="text-xs font-bold text-slate-800">{n.subject || '(no subject)'}</p>
                    <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-[11px] text-slate-500">{n.body}</p>
                    <p className="mt-1 text-[10px] text-slate-400">
                      To: {n.recipient || (n.user_id ? n.user_id.slice(0, 8) : '—')} · Audience: {(n.audience || 'customer').replace(/_/g, ' ')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
