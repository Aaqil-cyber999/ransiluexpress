import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Save, Upload, Trash2, Building2, FileText, Bell, ShieldCheck, KeyRound, Image as ImageIcon } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { UserProfile } from '../../types/booking';
import { DEFAULT_SETTINGS, type SettingsData } from '../adminUtils';
import {
  Card,
  ErrorBanner,
  Field,
  NoticeBanner,
  btnPrimary,
  btnSecondary,
  inputCls,
  textareaCls,
} from '../adminUi';

function mergeSettings(raw: unknown): SettingsData {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<SettingsData>;
  return {
    ...DEFAULT_SETTINGS,
    ...obj,
    notifications: {
      ...DEFAULT_SETTINGS.notifications,
      ...(obj.notifications || {}),
    },
  };
}

const NOTIFICATION_TOGGLES: Array<{ key: keyof SettingsData['notifications']; label: string; desc: string }> = [
  { key: 'email', label: 'Email notifications', desc: 'Allow sending booking notices and updates by email.' },
  { key: 'sms', label: 'SMS notifications', desc: 'Allow sending departure reminders and alerts by SMS.' },
  { key: 'whatsapp', label: 'WhatsApp notifications', desc: 'Allow sending updates through WhatsApp.' },
  { key: 'admin_new_booking', label: 'Admin alert — new booking', desc: 'Alert admins whenever a new booking is confirmed.' },
  { key: 'admin_payment_failure', label: 'Admin alert — payment failure', desc: 'Alert admins when an online payment fails.' },
  { key: 'departure_reminders', label: 'Departure reminders', desc: 'Send passengers a reminder before their bus departs.' },
];

export function AdminSettings({ profile }: { profile: UserProfile }) {
  const [settings, setSettings] = useState<SettingsData>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [feeInput, setFeeInput] = useState(String(DEFAULT_SETTINGS.booking_fee_lkr));

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdNotice, setPwdNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: dbError } = await supabase.from('app_settings').select('data').eq('id', 1).maybeSingle();
    if (dbError) {
      setError(dbError.message);
      setSettings(DEFAULT_SETTINGS);
      setFeeInput(String(DEFAULT_SETTINGS.booking_fee_lkr));
    } else {
      const merged = mergeSettings(data?.data);
      setSettings(merged);
      setFeeInput(String(merged.booking_fee_lkr));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setField = <K extends keyof SettingsData>(key: K, value: SettingsData[K]) => {
    setSettings((s) => ({ ...s, [key]: value }));
  };

  const setNotify = (key: keyof SettingsData['notifications'], value: boolean) => {
    setSettings((s) => ({ ...s, notifications: { ...s.notifications, [key]: value } }));
  };

  const handleUploadLogo = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setNotice(null);
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file (PNG, JPG, WebP or SVG).');
      return;
    }
    const ext = (file.name.split('.').pop() || 'png').toLowerCase();
    const filePath = `branding/logo-${Date.now()}.${ext}`;
    setUploading(true);
    const { error: uploadErr } = await supabase.storage.from('bus-media').upload(filePath, file, { upsert: true, contentType: file.type });
    setUploading(false);
    if (uploadErr) {
      setError(`Logo upload failed: ${uploadErr.message}`);
      return;
    }
    const { data: pub } = supabase.storage.from('bus-media').getPublicUrl(filePath);
    setField('logo_url', pub.publicUrl);
    setNotice('Logo uploaded. Click "Save settings" to apply it.');
  };

  const save = async () => {
    setError(null);
    setNotice(null);
    const fee = Number(feeInput);
    if (!Number.isFinite(fee) || fee < 0) {
      setError('Booking fee must be a valid number (0 or more).');
      return;
    }
    if (!settings.company_name.trim()) {
      setError('Company name is required.');
      return;
    }
    const toSave: SettingsData = { ...settings, booking_fee_lkr: Math.round(fee) };
    setSaving(true);
    const { error: rpcError } = await supabase.rpc('admin_update_settings', { p_data: toSave });
    setSaving(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setSettings(toSave);
    setNotice('Settings saved.');
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdNotice(null);
    if (newPassword.length < 6) {
      setPwdError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('Passwords do not match.');
      return;
    }
    setPwdBusy(true);
    const { error: authError } = await supabase.auth.updateUser({ password: newPassword });
    setPwdBusy(false);
    if (authError) {
      setPwdError(authError.message);
      return;
    }
    setNewPassword('');
    setConfirmPassword('');
    setPwdNotice('Password updated. Use the new password next time you sign in.');
  };

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Settings</h2>
          <p className="text-xs text-slate-500">Company profile, policies, fees, notification preferences and account security.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} className={btnSecondary}><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
          <button type="button" onClick={save} disabled={saving} className={btnPrimary}>
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save settings'}
          </button>
        </div>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={<span className="inline-flex items-center gap-2"><Building2 className="h-4 w-4 text-slate-400" /> Company profile</span>} subtitle="Shown on tickets, policies and customer communication" padding="p-5">
          <div className="space-y-4">
            <Field label="Company name">
              <input className={`${inputCls} h-10`} value={settings.company_name} onChange={(e) => setField('company_name', e.target.value)} placeholder="Ransilu Express" />
            </Field>

            <Field label="Company logo" hint="PNG, JPG, WebP or SVG. Stored in the bus-media bucket under branding/.">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {settings.logo_url ? (
                    <img src={settings.logo_url} alt="Company logo" className="h-full w-full object-contain" />
                  ) : (
                    <ImageIcon className="h-6 w-6 text-slate-300" />
                  )}
                </div>
                <label className={`${btnSecondary} cursor-pointer ${uploading ? 'pointer-events-none opacity-50' : ''}`}>
                  <Upload className="h-3.5 w-3.5" /> {uploading ? 'Uploading…' : 'Upload logo'}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => { handleUploadLogo(e.target.files?.[0] || null); e.target.value = ''; }} />
                </label>
                {settings.logo_url && (
                  <button type="button" onClick={() => setField('logo_url', '')} className={btnSecondary}>
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
            </Field>
            <Field label="Logo URL (optional override)">
              <input className={`${inputCls} h-10 font-mono text-xs`} value={settings.logo_url} onChange={(e) => setField('logo_url', e.target.value)} placeholder="https://…" />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Contact email">
                <input type="email" className={`${inputCls} h-10`} value={settings.contact_email} onChange={(e) => setField('contact_email', e.target.value)} placeholder="support@ransiluexpress.lk" />
              </Field>
              <Field label="Contact phone">
                <input className={`${inputCls} h-10`} value={settings.contact_phone} onChange={(e) => setField('contact_phone', e.target.value)} placeholder="+94 77 000 0000" />
              </Field>
            </div>
            <Field label="Contact address">
              <input className={`${inputCls} h-10`} value={settings.contact_address} onChange={(e) => setField('contact_address', e.target.value)} placeholder="Colombo, Sri Lanka" />
            </Field>
          </div>
        </Card>

        <Card title={<span className="inline-flex items-center gap-2"><FileText className="h-4 w-4 text-slate-400" /> Policies & fees</span>} subtitle="Policies shown to customers during booking and cancellation" padding="p-5">
          <div className="space-y-4">
            <Field label="Cancellation policy">
              <textarea className={`${textareaCls} min-h-[96px]`} value={settings.cancellation_policy} onChange={(e) => setField('cancellation_policy', e.target.value)} />
            </Field>
            <Field label="Refund policy">
              <textarea className={`${textareaCls} min-h-[96px]`} value={settings.refund_policy} onChange={(e) => setField('refund_policy', e.target.value)} />
            </Field>
            <Field label="Booking fee (LKR)" hint="Service fee applied per booking at checkout.">
              <input type="number" min={0} step={1} className={`${inputCls} h-10`} value={feeInput} onChange={(e) => setFeeInput(e.target.value)} />
            </Field>
            <Field label="Terms & conditions">
              <textarea className={`${textareaCls} min-h-[120px]`} value={settings.terms_and_conditions} onChange={(e) => setField('terms_and_conditions', e.target.value)} />
            </Field>
          </div>
        </Card>

        <Card title={<span className="inline-flex items-center gap-2"><Bell className="h-4 w-4 text-slate-400" /> Notification settings</span>} subtitle="Choose which notification channels and automated alerts are active" padding="p-5">
          <div className="space-y-2">
            {NOTIFICATION_TOGGLES.map((t) => (
              <label key={t.key} className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 transition hover:bg-slate-50">
                <span>
                  <span className="block text-xs font-bold text-slate-800">{t.label}</span>
                  <span className="block text-[11px] text-slate-500">{t.desc}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.notifications[t.key]}
                  onClick={() => setNotify(t.key, !settings.notifications[t.key])}
                  className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${settings.notifications[t.key] ? 'bg-[#0B1F3A]' : 'bg-slate-300'}`}
                >
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${settings.notifications[t.key] ? 'left-[18px]' : 'left-0.5'}`} />
                </button>
              </label>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-slate-400">
            Email, SMS and WhatsApp delivery require an external gateway. In-app notifications and admin alerts are stored immediately.
          </p>
        </Card>

        <div className="space-y-4">
          <Card title={<span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-slate-400" /> Account security</span>} subtitle="Signed-in administrator account" padding="p-5">
            <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs">
              <p className="font-bold text-slate-800">{profile.full_name || 'Administrator'}</p>
              <p className="text-slate-500">{profile.email} · Role: {profile.role}</p>
            </div>
            <form onSubmit={changePassword} className="space-y-3">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700"><KeyRound className="h-3.5 w-3.5 text-slate-400" /> Change your password</p>
              <ErrorBanner message={pwdError} />
              <NoticeBanner message={pwdNotice} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="New password">
                  <input type="password" autoComplete="new-password" className={`${inputCls} h-10`} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 6 characters" />
                </Field>
                <Field label="Confirm new password">
                  <input type="password" autoComplete="new-password" className={`${inputCls} h-10`} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Repeat password" />
                </Field>
              </div>
              <button type="submit" disabled={pwdBusy} className={btnPrimary}>
                <KeyRound className="h-3.5 w-3.5" /> {pwdBusy ? 'Updating…' : 'Update password'}
              </button>
            </form>
          </Card>

          <Card padding="p-5">
            <p className="text-xs font-bold text-slate-800">Access & roles</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Staff accounts and granular permissions are managed in <strong>STAFF &amp; PERMISSIONS</strong>. Financial actions and online payment verification follow verified backend callbacks — the admin panel never marks online payments as paid on its own.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
