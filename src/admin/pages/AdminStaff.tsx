import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, UserPlus, Pencil, Trash2, ShieldCheck, Activity, Ban, CheckCircle2, KeyRound } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { UserProfile } from '../../types/booking';
import {
  CLERK_PRESET_PERMISSIONS,
  PERMISSIONS,
  buildPermissionsObject,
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
  StatCard,
  btnDanger,
  btnIcon,
  btnPrimary,
  btnSecondary,
  inputCls,
  selectCls,
} from '../adminUi';

interface AuditRow {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

interface StaffForm {
  id: string | null;
  full_name: string;
  email: string;
  phone: string;
  role: 'staff' | 'admin' | 'super_admin';
  password: string;
  is_blocked: boolean;
  perms: string[];
}

const EMPTY_FORM: StaffForm = {
  id: null,
  full_name: '',
  email: '',
  phone: '',
  role: 'staff',
  password: '',
  is_blocked: false,
  perms: CLERK_PRESET_PERMISSIONS,
};

function humanizeAction(action: string): string {
  const map: Record<string, string> = {
    'booking.manual_create': 'Created manual booking',
    'booking.cancel': 'Cancelled booking',
    'booking.reschedule': 'Rescheduled booking',
    'booking.admin_cancel': 'Cancelled booking',
    'payment.record': 'Recorded payment',
    'customer.block': 'Changed customer block status',
    'notification.sent': 'Sent notification',
    'staff.save': 'Saved staff account',
    'staff.delete': 'Deleted staff account',
    'settings.update': 'Updated settings',
  };
  return map[action] || action.replace(/[._]/g, ' ');
}

function summarizeMetadata(meta: Record<string, unknown> | null): string {
  if (!meta) return '';
  const entries = Object.entries(meta).filter(([, v]) => v !== null && v !== undefined && v !== '');
  if (entries.length === 0) return '';
  return entries
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ');
}

export function AdminStaff({ profile }: { profile: UserProfile }) {
  const isAdmin = profile.role === 'super_admin';
  const [profiles, setProfiles] = useState<AdminProfile[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'staff' | 'all'>('staff');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<StaffForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminProfile | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [profRes, auditRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email, phone, role, is_blocked, blocked_reason, blocked_at, permissions, created_at')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase
        .from('audit_logs')
        .select('id, actor_id, action, entity_type, entity_id, metadata, created_at')
        .order('created_at', { ascending: false })
        .limit(80),
    ]);
    if (profRes.error) setError(profRes.error.message);
    else setProfiles((profRes.data || []) as AdminProfile[]);
    if (!auditRes.error) setAudit((auditRes.data || []) as AuditRow[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles
      .filter((p) => (roleFilter === 'staff' ? p.role === 'staff' || p.role === 'admin' || p.role === 'super_admin' : true))
      .filter((p) => !q || `${p.full_name} ${p.email} ${p.phone}`.toLowerCase().includes(q));
  }, [profiles, search, roleFilter]);

  const staffCount = profiles.filter((p) => p.role === 'staff').length;
  const adminCount = profiles.filter((p) => p.role === 'admin' || p.role === 'super_admin').length;
  const activeCount = profiles.filter((p) => p.role !== 'customer' && !p.is_blocked).length;

  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, perms: [...CLERK_PRESET_PERMISSIONS] });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (p: AdminProfile) => {
    const enabled = PERMISSIONS.filter((perm) => p.permissions?.[perm.key] === true).map((perm) => perm.key);
    setForm({
      id: p.id,
      full_name: p.full_name || '',
      email: p.email || '',
      phone: p.phone || '',
      role: p.role === 'admin' || p.role === 'super_admin' ? p.role : 'staff',
      password: '',
      is_blocked: Boolean(p.is_blocked),
      perms: enabled,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const togglePerm = (key: string) => {
    setForm((f) => ({ ...f, perms: f.perms.includes(key) ? f.perms.filter((k) => k !== key) : [...f.perms, key] }));
  };

  const save = async () => {
    setFormError(null);
    if (!form.id && !form.email.trim()) {
      setFormError('Email is required.');
      return;
    }
    if (!form.full_name.trim()) {
      setFormError('Full name is required.');
      return;
    }
    if (!form.id && form.password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }
    if (form.id && form.password && form.password.length < 6) {
      setFormError('New password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    const permsObj =
      form.role === 'admin' || form.role === 'super_admin'
        ? buildPermissionsObject(PERMISSIONS.map((p) => p.key))
        : buildPermissionsObject(form.perms);
    const { error: rpcError } = await supabase.rpc('admin_save_staff', {
      p_id: form.id,
      p_email: form.email.trim(),
      p_password: form.password ? form.password : null,
      p_full_name: form.full_name.trim(),
      p_phone: form.phone.trim(),
      p_role: form.role,
      p_permissions: permsObj,
      p_is_blocked: form.is_blocked,
    });
    setSaving(false);
    if (rpcError) {
      setFormError(rpcError.message);
      return;
    }
    setModalOpen(false);
    setNotice(form.id ? 'Staff account updated.' : 'Staff account created.');
    await load();
  };

  const toggleBlocked = async (p: AdminProfile) => {
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_save_staff', {
      p_id: p.id,
      p_email: p.email || '',
      p_password: null,
      p_full_name: p.full_name || '',
      p_phone: p.phone || '',
      p_role: p.role,
      p_permissions: p.permissions || {},
      p_is_blocked: !p.is_blocked,
    });
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setNotice(p.is_blocked ? `${p.full_name || p.email} reactivated.` : `${p.full_name || p.email} blocked from admin access.`);
    await load();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_delete_staff', { p_user_id: deleteTarget.id });
    setDeleting(false);
    if (rpcError) {
      setDeleteTarget(null);
      setError(rpcError.message);
      return;
    }
    setNotice(`Deleted ${deleteTarget.full_name || deleteTarget.email}.`);
    setDeleteTarget(null);
    await load();
  };

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Staff & Permissions</h2>
          <p className="text-xs text-slate-500">Create staff accounts, assign roles and permissions, and review staff activity.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} className={btnSecondary}><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
          {isAdmin && (
            <button type="button" onClick={openCreate} className={btnPrimary}><UserPlus className="h-3.5 w-3.5" /> Add staff account</button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />
      {!isAdmin && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          Only administrators can create, edit or remove staff accounts. You can review accounts and activity below.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Staff accounts" value={staffCount} sub="With scoped permissions" icon={<ShieldCheck className="h-4 w-4" />} tone="blue" />
        <StatCard label="Administrators" value={adminCount} sub="Full access" icon={<KeyRound className="h-4 w-4" />} tone="purple" />
        <StatCard label="Active team members" value={activeCount} sub="Not blocked" icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" />
        <StatCard label="Audit events" value={audit.length} sub="Recent activity entries" icon={<Activity className="h-4 w-4" />} tone="slate" />
      </div>

      <Card title="Team accounts" subtitle="Staff and administrators" padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
          <input
            className={`${inputCls} h-9 max-w-xs text-xs`}
            placeholder="Search name, email or phone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
            {(['staff', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  roleFilter === r ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {r === 'staff' ? 'Staff & Admins' : 'All profiles'}
              </button>
            ))}
          </div>
        </div>
        {list.length === 0 ? (
          <div className="p-5"><EmptyState icon={<ShieldCheck className="h-7 w-7" />} title="No accounts found" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-2.5 font-semibold">Name</th>
                  <th className="px-3 py-2.5 font-semibold">Contact</th>
                  <th className="px-3 py-2.5 font-semibold">Role</th>
                  <th className="px-3 py-2.5 font-semibold">Permissions</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => {
                  const isSelf = p.id === profile.id;
                  const permCount = PERMISSIONS.filter((perm) => p.permissions?.[perm.key] === true).length;
                  return (
                    <tr key={p.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <p className="font-bold text-slate-800">{p.full_name || '—'} {isSelf && <span className="text-[10px] font-semibold text-slate-400">(you)</span>}</p>
                        <p className="text-[10px] text-slate-400">Joined {formatDateTime(p.created_at)}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="text-slate-700">{p.email || '—'}</p>
                        <p className="text-[10px] text-slate-400">{p.phone || '—'}</p>
                      </td>
                      <td className="px-3 py-3">
                        <Pill
                          label={p.role === 'super_admin' ? 'Super Admin' : p.role === 'admin' ? 'Admin' : p.role}
                          cls={
                            p.role === 'super_admin' || p.role === 'admin'
                              ? 'border-purple-200 bg-purple-50 text-purple-700'
                              : p.role === 'staff'
                                ? 'border-blue-200 bg-blue-50 text-blue-700'
                                : 'border-slate-200 bg-slate-50 text-slate-600'
                          }
                        />
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {p.role === 'super_admin'
                          ? 'Full access'
                          : p.role === 'admin'
                            ? 'Mobile console'
                            : p.role === 'staff'
                              ? `${permCount} of ${PERMISSIONS.length}`
                              : '—'}
                      </td>
                      <td className="px-3 py-3">
                        {p.is_blocked ? (
                          <Pill label="Blocked" cls="border-red-200 bg-red-50 text-red-700" />
                        ) : (
                          <Pill label="Active" cls="border-emerald-200 bg-emerald-50 text-emerald-700" />
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {isAdmin && p.role !== 'customer' && (
                            <>
                              <button type="button" onClick={() => openEdit(p)} className={btnIcon} title="Edit account & permissions">
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {!isSelf && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => toggleBlocked(p)}
                                    className={btnIcon}
                                    title={p.is_blocked ? 'Reactivate access' : 'Block admin access'}
                                  >
                                    {p.is_blocked ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Ban className="h-3.5 w-3.5 text-amber-600" />}
                                  </button>
                                  <button type="button" onClick={() => setDeleteTarget(p)} className={btnIcon} title="Delete account">
                                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
                                  </button>
                                </>
                              )}
                            </>
                          )}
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

      <Card title="Staff activity log" subtitle="Recent admin & staff actions (audit trail)" padding="p-0">
        {audit.length === 0 ? (
          <div className="p-5"><EmptyState icon={<Activity className="h-7 w-7" />} title="No activity recorded yet" /></div>
        ) : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50">
                <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-2.5 font-semibold">When</th>
                  <th className="px-3 py-2.5 font-semibold">Actor</th>
                  <th className="px-3 py-2.5 font-semibold">Action</th>
                  <th className="px-5 py-2.5 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((a) => {
                  const actor = a.actor_id ? profileById.get(a.actor_id) : null;
                  return (
                    <tr key={a.id} className="border-b border-slate-50 last:border-0">
                      <td className="whitespace-nowrap px-5 py-2.5 text-slate-500">{formatDateTime(a.created_at)}</td>
                      <td className="px-3 py-2.5 font-semibold text-slate-700">{actor?.full_name || actor?.email || 'System'}</td>
                      <td className="px-3 py-2.5 text-slate-700">{humanizeAction(a.action)} <span className="text-[10px] text-slate-400">({a.entity_type || '—'})</span></td>
                      <td className="px-5 py-2.5 text-[11px] text-slate-500">{summarizeMetadata(a.metadata) || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit staff account' : 'Create staff account'}
        subtitle="Assign a role and choose exactly what this person can access."
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="button" onClick={save} disabled={saving} className={btnPrimary}>{saving ? 'Saving…' : form.id ? 'Save changes' : 'Create account'}</button>
          </>
        }
      >
        <div className="space-y-4">
          <ErrorBanner message={formError} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name">
              <input className={`${inputCls} h-10`} value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} placeholder="e.g. Nimal Perera" />
            </Field>
            <Field label="Email">
              <input
                type="email"
                className={`${inputCls} h-10 disabled:bg-slate-50 disabled:text-slate-400`}
                value={form.email}
                disabled={Boolean(form.id)}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="name@ransiluexpress.lk"
              />
            </Field>
            <Field label="Phone">
              <input className={`${inputCls} h-10`} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+94 7X XXX XXXX" />
            </Field>
            <Field label="Role">
              <select
                className={`${selectCls} h-10`}
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as StaffForm['role'] }))}
              >
                <option value="staff">Staff (custom permissions, desktop console)</option>
                <option value="admin">Admin (mobile app — bottom nav)</option>
                <option value="super_admin">Super Admin (full desktop console)</option>
              </select>
            </Field>
            <Field label={form.id ? 'Reset password (optional)' : 'Password'} hint={form.id ? 'Leave blank to keep the current password.' : 'Minimum 6 characters.'}>
              <input
                type="password"
                autoComplete="new-password"
                className={`${inputCls} h-10`}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder={form.id ? '••••••••' : 'Set a password'}
              />
            </Field>
            <Field label="Account status">
              <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#0B1F3A]"
                  checked={form.is_blocked}
                  disabled={form.id === profile.id}
                  onChange={(e) => setForm((f) => ({ ...f, is_blocked: e.target.checked }))}
                />
                Blocked from admin panel sign-in
              </label>
            </Field>
          </div>

          {form.role !== 'staff' ? (
            <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-xs font-medium text-purple-800">
              {form.role === 'super_admin'
                ? 'Super Admins get the full desktop console — including buses, finance, staff management and settings.'
                : 'Admins get the mobile admin app with bottom navigation: Bookings, Trips, Payments, Statistics and More (seat management, customers, notifications).'}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
                <p className="text-xs font-bold text-slate-700">Permissions</p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => setForm((f) => ({ ...f, perms: [...CLERK_PRESET_PERMISSIONS] }))} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:border-[#0B1F3A]">
                    Booking clerk preset
                  </button>
                  <button type="button" onClick={() => setForm((f) => ({ ...f, perms: PERMISSIONS.map((p) => p.key) }))} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:border-[#0B1F3A]">
                    Select all
                  </button>
                  <button type="button" onClick={() => setForm((f) => ({ ...f, perms: [] }))} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:border-[#0B1F3A]">
                    Clear
                  </button>
                </div>
              </div>
              <div className="grid gap-1 p-2 sm:grid-cols-2">
                {PERMISSIONS.map((perm) => (
                  <label
                    key={perm.key}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition ${
                      form.perms.includes(perm.key) ? 'border-[#0B1F3A]/30 bg-[#0B1F3A]/[0.04]' : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[#0B1F3A]"
                      checked={form.perms.includes(perm.key)}
                      onChange={() => togglePerm(perm.key)}
                    />
                    <span>
                      <span className="block text-xs font-bold text-slate-800">{perm.label}</span>
                      <span className="block text-[10px] leading-snug text-slate-500">{perm.description}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="border-t border-slate-100 px-4 py-2 text-[10px] text-slate-400">
                Example: a booking clerk gets Dashboard, Bookings, Seat Management, Customers and Notifications — without Buses, Finance, Staff or Settings.
              </p>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete staff account"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setDeleteTarget(null)} className={btnSecondary}>Cancel</button>
            <button type="button" onClick={confirmDelete} disabled={deleting} className={btnDanger}>{deleting ? 'Deleting…' : 'Delete account'}</button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600">
          Permanently delete the account <strong className="text-slate-900">{deleteTarget?.full_name || deleteTarget?.email}</strong>? They will no longer be able to sign in to the admin panel. This cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
