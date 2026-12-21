import type { BusLayoutConfig, UserProfile } from '../types/booking';
import { formatColomboDate, formatColomboTime, formatLkr } from '../lib/format';

export interface AdminBus {
  id: string;
  name: string;
  registration_number: string;
  bus_type: string;
  total_seats: number;
  amenities: string[] | null;
  image_url: string | null;
  layout_config: BusLayoutConfig | null;
  is_active: boolean;
  operating_days?: string[] | null;
}

export interface AdminRoute {
  id: string;
  origin: string;
  destination: string;
  distance_km: number | null;
  estimated_duration_mins: number | null;
  is_popular: boolean;
  is_active: boolean;
}

export interface AdminTrip {
  id: string;
  route_id: string;
  bus_id: string;
  departure_time: string;
  arrival_time: string | null;
  price_lkr: number;
  service_fee_lkr: number;
  hold_duration_seconds: number;
  status: string;
  blocked_seats: string[] | null;
  routes?: { origin: string; destination: string } | null;
  buses?: {
    name: string;
    registration_number: string;
    total_seats: number;
    bus_type?: string;
    layout_config?: BusLayoutConfig | null;
  } | null;
}

export interface AdminPayment {
  id: string;
  booking_id: string;
  provider: string;
  provider_tx_id: string | null;
  amount_lkr: number;
  currency: string;
  status: string;
  verified_at: string | null;
  created_at: string;
  raw_payload?: Record<string, unknown> | null;
  bookings?: {
    booking_ref: string;
    customer_name: string;
    customer_phone: string;
    total_amount_lkr: number;
    status: string;
  } | null;
}

export interface AdminBooking {
  id: string;
  booking_ref: string;
  trip_id: string;
  user_id: string | null;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  boarding_stop?: string | null;
  dropping_stop?: string | null;
  subtotal_lkr: number;
  service_fee_lkr: number;
  total_amount_lkr: number;
  status: string;
  payment_method?: string | null;
  hold_expires_at: string | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
  reschedule_count?: number;
  trips: {
    id?: string;
    route_id?: string;
    departure_time: string;
    arrival_time?: string | null;
    price_lkr?: number;
    status?: string;
    routes: { origin: string; destination: string } | null;
    buses?: { name: string; registration_number: string; layout_config?: BusLayoutConfig | null } | null;
  } | null;
  seat_reservations?: Array<{
    seat_number: string;
    status: string;
    passenger_name: string | null;
    passenger_gender: string | null;
    price_lkr: number;
  }>;
  payments?: AdminPayment[];
}

export interface AdminProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: 'customer' | 'staff' | 'admin' | 'super_admin';
  is_blocked: boolean;
  blocked_reason: string;
  blocked_at: string | null;
  permissions: Record<string, boolean> | null;
  created_at: string;
}

export interface DashboardData {
  total_bookings: number;
  todays_bookings: number;
  upcoming_journeys: number;
  available_seats: number;
  occupied_seats: number;
  held_seats: number;
  cancelled_bookings: number;
  total_revenue_lkr: number;
  pending_payments_count: number;
  pending_payments_amount_lkr: number;
  failed_payments: number;
  recent_bookings: Array<{
    id: string;
    booking_ref: string;
    customer_name: string;
    customer_phone: string;
    status: string;
    total_amount_lkr: number;
    created_at: string;
    trip_id: string;
    payment_method: string;
    origin: string;
    destination: string;
    departure_time: string;
    paid: boolean;
    seats: string[];
  }>;
  upcoming_departures: Array<{
    id: string;
    departure_time: string;
    price_lkr: number;
    status: string;
    origin: string;
    destination: string;
    bus_name: string;
    registration_number: string;
    total_seats: number;
    available_seats: number;
  }>;
  recent_cancellations: Array<{
    id: string;
    booking_ref: string;
    customer_name: string;
    customer_phone: string;
    total_amount_lkr: number;
    cancelled_at: string | null;
    cancellation_reason: string | null;
    origin: string;
    destination: string;
    departure_time: string;
  }>;
  chart: Array<{ date: string; bookings: number; revenue: number }>;
  notifications: Array<{
    id: string;
    channel: string;
    type: string;
    audience: string;
    subject: string;
    body: string;
    recipient: string;
    status: string;
    created_at: string;
  }>;
}

export interface SettingsData {
  company_name: string;
  logo_url: string;
  contact_email: string;
  contact_phone: string;
  contact_address: string;
  cancellation_policy: string;
  refund_policy: string;
  booking_fee_lkr: number;
  terms_and_conditions: string;
  notifications: {
    email: boolean;
    sms: boolean;
    whatsapp: boolean;
    admin_new_booking: boolean;
    admin_payment_failure: boolean;
    departure_reminders: boolean;
  };
}

export const DEFAULT_SETTINGS: SettingsData = {
  company_name: 'Ransilu Express',
  logo_url: '',
  contact_email: 'support@ransiluexpress.lk',
  contact_phone: '+94 77 000 0000',
  contact_address: 'Colombo, Sri Lanka',
  cancellation_policy:
    'Bookings may be cancelled up to 2 hours before departure. Cancellations made less than 2 hours before departure are not eligible for a refund.',
  refund_policy:
    'Approved refunds are processed to the original payment method within 5–7 working days. Service fees are non-refundable.',
  booking_fee_lkr: 75,
  terms_and_conditions:
    'Passengers must arrive at the boarding point at least 15 minutes before departure. Tickets are non-transferable. The operator reserves the right to change the vehicle or schedule in case of operational requirements.',
  notifications: {
    email: true,
    sms: true,
    whatsapp: false,
    admin_new_booking: true,
    admin_payment_failure: true,
    departure_reminders: true,
  },
};

export interface PermissionDef {
  key: string;
  label: string;
  description: string;
}

export const PERMISSIONS: PermissionDef[] = [
  { key: 'dashboard', label: 'Dashboard', description: 'View dashboard summary and activity' },
  { key: 'manage_buses', label: 'Buses', description: 'Add, edit, deactivate buses and seat layouts' },
  { key: 'manage_routes', label: 'Routes', description: 'Create and edit routes' },
  { key: 'manage_trips', label: 'Schedules & Trips', description: 'Schedule trips, update status, block seats' },
  { key: 'manage_bookings', label: 'Bookings', description: 'View, create, reschedule and cancel bookings' },
  { key: 'seat_management', label: 'Seat Management', description: 'View seat map, block/unblock seats, passenger info' },
  { key: 'manage_customers', label: 'Customers', description: 'View customers and block abusive accounts' },
  { key: 'view_payments', label: 'Payments', description: 'Record payments, issue refunds, view transactions' },
  { key: 'view_reports', label: 'Reports & Analytics', description: 'View revenue and booking reports, export CSV/PDF' },
  { key: 'manage_notifications', label: 'Notifications', description: 'Send customer and admin notifications' },
  { key: 'manage_staff', label: 'Staff & Permissions', description: 'Create staff accounts and assign roles' },
  { key: 'manage_settings', label: 'Settings', description: 'Change company settings, policies and fees' },
];

export const CLERK_PRESET_PERMISSIONS = ['dashboard', 'manage_bookings', 'seat_management', 'manage_customers', 'manage_notifications'];

export function buildPermissionsObject(keys: string[]): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const p of PERMISSIONS) out[p.key] = keys.includes(p.key);
  return out;
}

export function canAccess(profile: UserProfile | null | undefined, perm: string): boolean {
  if (!profile) return false;
  if (profile.role === 'super_admin' || profile.role === 'admin') return true;
  if (profile.role !== 'staff') return false;
  if (profile.is_blocked) return false;
  return profile.permissions?.[perm] === true;
}

export const BUS_TYPES = ['Super Luxury', 'Luxury', 'Semi-Luxury', 'Express', 'AC', 'Normal'];

export const FACILITY_OPTIONS = [
  'Wi-Fi',
  'USB Charging',
  'Reclining Seats',
  'AC',
  'Reading Light',
  'Luggage Space',
  'CCTV',
  'Emergency Exit',
];

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return `${formatColomboDate(iso)} · ${formatColomboTime(iso)}`;
}

export function isoToColomboInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const hh = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hh}:${get('minute')}`;
}

export function colomboInputToIso(value: string): string {
  return new Date(`${value}:00+05:30`).toISOString();
}

export function todayColomboIso(): string {
  return isoToColomboInput(new Date().toISOString()).slice(0, 10);
}

export function bookingStatusMeta(status: string): { label: string; cls: string } {
  switch (status) {
    case 'confirmed':
      return { label: 'Confirmed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'cancelled':
      return { label: 'Cancelled', cls: 'bg-red-50 text-red-700 border-red-200' };
    case 'expired':
      return { label: 'Expired', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
    case 'awaiting_payment':
      return { label: 'Awaiting payment', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'payment_verifying':
      return { label: 'Verifying payment', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'held':
      return { label: 'Held', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'failed':
      return { label: 'Failed', cls: 'bg-red-50 text-red-700 border-red-200' };
    case 'selecting':
      return { label: 'Selecting', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
    case 'passenger_pending':
      return { label: 'Passenger details', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
    default:
      return { label: status, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
}

export function tripStatusMeta(status: string): { label: string; cls: string } {
  switch (status) {
    case 'scheduled':
      return { label: 'Scheduled', cls: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'boarding':
      return { label: 'Boarding', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'departed':
      return { label: 'Departed', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    case 'completed':
      return { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'cancelled':
      return { label: 'Cancelled', cls: 'bg-red-50 text-red-700 border-red-200' };
    default:
      return { label: status, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
}

export function paymentStatusMeta(status: string): { label: string; cls: string } {
  switch (status) {
    case 'verified':
      return { label: 'Paid', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'pending':
      return { label: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'failed':
      return { label: 'Failed', cls: 'bg-red-50 text-red-700 border-red-200' };
    case 'refunded':
      return { label: 'Refunded', cls: 'bg-purple-50 text-purple-700 border-purple-200' };
    case 'cancelled':
      return { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
    default:
      return { label: status, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
}

export function providerLabel(provider: string | null | undefined): string {
  switch ((provider || '').toLowerCase()) {
    case 'cash':
      return 'Cash';
    case 'online':
    case 'card':
      return 'Online / Card';
    case 'bank_transfer':
    case 'bank':
      return 'Bank transfer';
    case 'pay_at_boarding':
      return 'Pay at boarding';
    case '':
      return '—';
    default:
      return provider || '—';
  }
}

export function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>): void {
  const csv = rows.map((r) => r.map(csvEscape).join(',')).join('\r\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const PRINT_CSS = `
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 28px; background: #fff; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 15px; margin: 22px 0 8px; }
  .muted { color: #64748b; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; }
  .ticket { border: 2px solid #0f172a; border-radius: 14px; padding: 18px 20px; max-width: 640px; margin: 0 auto; }
  .ticket-head { display: flex; justify-content: space-between; gap: 12px; border-bottom: 2px dashed #cbd5e1; padding-bottom: 12px; }
  .brand { font-size: 18px; font-weight: 800; letter-spacing: -0.01em; }
  .ref { font-size: 14px; font-weight: 700; color: #b45309; }
  .route { font-size: 22px; font-weight: 800; margin: 14px 0 2px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; margin-top: 12px; font-size: 13px; }
  .grid .k { color: #64748b; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; }
  .grid .v { font-weight: 600; }
  .total { margin-top: 14px; display: flex; justify-content: space-between; font-size: 15px; font-weight: 800; border-top: 2px dashed #cbd5e1; padding-top: 10px; }
  .footer { margin-top: 16px; font-size: 11px; color: #64748b; }
  @media print { body { padding: 10mm; } .no-print { display: none; } }
`;

export function printHtml(title: string, bodyHtml: string): void {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    alert('Pop-up blocked. Please allow pop-ups to print / export PDF.');
    return;
  }
  win.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${PRINT_CSS}</style></head><body>${bodyHtml}</body></html>`
  );
  win.document.close();
  win.focus();
  setTimeout(() => {
    try {
      win.print();
    } catch {
      // ignore
    }
  }, 350);
}

export function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function downloadHtml(filename: string, html: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export interface TicketData {
  booking_ref: string;
  customer_name: string;
  customer_phone: string;
  customer_email?: string | null;
  status: string;
  payment_status: string;
  payment_method?: string | null;
  total_amount_lkr: number;
  confirmed_at?: string | null;
  created_at?: string | null;
  origin: string;
  destination: string;
  departure_time: string;
  bus_name?: string | null;
  registration_number?: string | null;
  seats: Array<{ seat_number: string; passenger_name?: string | null; passenger_gender?: string | null }>;
}

export function buildTicketHtml(t: TicketData): string {  const seatsHtml = t.seats
    .map(
      (s) =>
        `<tr><td>${escapeHtml(s.seat_number)}</td><td>${escapeHtml(s.passenger_name || t.customer_name)}</td><td>${
          s.passenger_gender ? escapeHtml(s.passenger_gender) : '—'
        }</td></tr>`
    )
    .join('');
  return `<div class="ticket">
    <div class="ticket-head">
      <div>
        <div class="brand">RANSILU EXPRESS</div>
        <div class="muted">Intercity Bus Ticket</div>
      </div>
      <div style="text-align:right">
        <div class="ref">${escapeHtml(t.booking_ref)}</div>
        <div class="muted">${escapeHtml(t.status.toUpperCase())} · ${escapeHtml(t.payment_status.toUpperCase())}</div>
      </div>
    </div>
    <div class="route">${escapeHtml(t.origin)} → ${escapeHtml(t.destination)}</div>
    <div class="muted">Departure: ${escapeHtml(formatDateTime(t.departure_time))}</div>
    <div class="grid">
      <div><div class="k">Passenger</div><div class="v">${escapeHtml(t.customer_name)}</div></div>
      <div><div class="k">Phone</div><div class="v">${escapeHtml(t.customer_phone)}</div></div>
      <div><div class="k">Bus</div><div class="v">${escapeHtml(t.bus_name || '—')}${t.registration_number ? ` (${escapeHtml(t.registration_number)})` : ''}</div></div>
      <div><div class="k">Payment method</div><div class="v">${escapeHtml(providerLabel(t.payment_method))}</div></div>
      <div><div class="k">Booked on</div><div class="v">${escapeHtml(formatDateTime(t.created_at))}</div></div>
      <div><div class="k">Email</div><div class="v">${escapeHtml(t.customer_email || '—')}</div></div>
    </div>
    <table>
      <thead><tr><th>Seat</th><th>Passenger</th><th>Gender</th></tr></thead>
      <tbody>${seatsHtml || '<tr><td colspan="3">No seats</td></tr>'}</tbody>
    </table>
    <div class="total"><span>Total paid / payable</span><span>${escapeHtml(formatLkr(t.total_amount_lkr))}</span></div>
    <div class="footer">Please arrive at the boarding point at least 15 minutes before departure. Present this ticket (printed or on your phone) when boarding.</div>
  </div>`;
}

export function buildTicketDocument(t: TicketData): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Ticket ${escapeHtml(t.booking_ref)} — Ransilu Express</title><style>${PRINT_CSS}</style></head><body>${buildTicketHtml(t)}</body></html>`;
}

export function bookingToTicketData(b: AdminBooking): TicketData {
  const paymentStatus = b.payments?.some((p) => p.status === 'verified')
    ? 'paid'
    : b.payments?.some((p) => p.status === 'refunded')
      ? 'refunded'
      : 'unpaid';
  return {
    booking_ref: b.booking_ref,
    customer_name: b.customer_name || '—',
    customer_phone: b.customer_phone || '—',
    customer_email: b.customer_email,
    status: b.status,
    payment_status: paymentStatus,
    payment_method: b.payment_method,
    total_amount_lkr: b.total_amount_lkr,
    confirmed_at: b.confirmed_at,
    created_at: b.created_at,
    origin: b.trips?.routes?.origin || '—',
    destination: b.trips?.routes?.destination || '—',
    departure_time: b.trips?.departure_time || b.created_at,
    bus_name: b.trips?.buses?.name,
    registration_number: b.trips?.buses?.registration_number,
    seats: (b.seat_reservations || []).map((s) => ({
      seat_number: s.seat_number,
      passenger_name: s.passenger_name,
      passenger_gender: s.passenger_gender,
    })),
  };
}
