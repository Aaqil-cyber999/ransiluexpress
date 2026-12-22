import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Bus,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Plus,
  ShieldCheck,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { MBadge, MError, MNotice, MSkeleton, Sheet, mBtn, mBtnGhost, mCard, mInput, mLabel } from './OwnerUi';

interface BusRow {
  id: string;
  name: string;
  registration_number: string;
  bus_type: string;
  is_active: boolean;
}

interface ConductorRow {
  id: string;
  full_name: string | null;
  email: string | null;
  bus_id: string | null;
  is_blocked: boolean;
  created_at: string;
}

export function OwnerConductorsSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [buses, setBuses] = useState<BusRow[]>([]);
  const [conductors, setConductors] = useState<ConductorRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeBusId, setActiveBusId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);

  const [resetId, setResetId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [busRes, condRes] = await Promise.all([
      supabase
        .from('buses')
        .select('id, name, registration_number, bus_type, is_active')
        .order('name'),
      supabase.rpc('admin_list_bus_conductors'),
    ]);
    if (busRes.error) {
      setError(busRes.error.message);
    } else {
      setBuses((busRes.data || []) as BusRow[]);
    }
    if (condRes.error) {
      setError(condRes.error.message);
    } else {
      setConductors((condRes.data || []) as ConductorRow[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (open) {
      setNotice(null);
      setActiveBusId(null);
      setResetId(null);
      void loadData();
    }
  }, [open, loadData]);

  const openCreateForBus = (bus: BusRow) => {
    setError(null);
    setNotice(null);
    setResetId(null);
    setActiveBusId(activeBusId === bus.id ? null : bus.id);
    setFullName('');
    setEmail('');
    setPassword('');
    setShowPass(false);
  };

  const handleCreate = async (bus: BusRow) => {
    setError(null);
    setNotice(null);
    if (!fullName.trim()) {
      setError('Please enter a username / conductor name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid Gmail / email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    const { error: err } = await supabase.rpc('admin_create_bus_conductor', {
      p_bus_id: bus.id,
      p_full_name: fullName.trim(),
      p_email: email.trim().toLowerCase(),
      p_password: password,
    });
    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    setNotice(
      `Conductor account created for ${bus.name} (${bus.registration_number}) — Login: ${email.trim().toLowerCase()}`
    );
    setActiveBusId(null);
    setFullName('');
    setEmail('');
    setPassword('');
    await loadData();
  };

  const handleResetPassword = async (c: ConductorRow) => {
    setError(null);
    setNotice(null);
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    const { error: err } = await supabase.rpc('admin_reset_conductor_password', {
      p_user_id: c.id,
      p_new_password: newPassword,
    });
    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    setNotice(`Password updated for ${c.email}.`);
    setResetId(null);
    setNewPassword('');
  };

  const handleToggleBlock = async (c: ConductorRow) => {
    setError(null);
    setNotice(null);
    const next = !c.is_blocked;
    const { error: err } = await supabase.rpc('admin_toggle_conductor_block', {
      p_user_id: c.id,
      p_blocked: next,
    });
    if (err) {
      setError(err.message);
      return;
    }
    setNotice(`${c.email} has been ${next ? 'disabled' : 're-enabled'}.`);
    await loadData();
  };

  const unassignedConductors = conductors.filter(
    (c) => !c.bus_id || !buses.some((b) => b.id === c.bus_id)
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Conductors"
      subtitle="Create a username & email login for each bus conductor"
    >
      <div className="space-y-3.5">
        {error && <MError message={error} />}
        {notice && <MNotice message={notice} />}

        <div className="rounded-xl border border-[#BFDBF7] bg-[#E1E5F2]/50 px-3.5 py-2.5 text-[11px] font-medium text-[#022B3A]">
          <ShieldCheck className="mr-1.5 inline h-3.5 w-3.5 text-[#1F7A8C]" />
          Conductors sign in at <code className="font-mono font-bold">#/conductor</code> (or{' '}
          <code className="font-mono font-bold">#/admin</code>) and only see QR scanning + their
          assigned bus seat map.
        </div>

        {loading ? (
          <MSkeleton />
        ) : (
          <div className="space-y-3">
            {buses.map((bus) => {
              const assigned = conductors.filter((c) => c.bus_id === bus.id);
              const isFormOpen = activeBusId === bus.id;

              return (
                <div key={bus.id} className={`${mCard} space-y-3`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#022B3A] text-[#BFDBF7]">
                        <Bus className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-[#022B3A]">{bus.name}</p>
                        <p className="truncate text-[11px] font-semibold text-[#1F7A8C]">
                          {bus.registration_number} · {bus.bus_type}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateForBus(bus)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1F7A8C] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#022B3A]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {isFormOpen ? 'Cancel' : assigned.length > 0 ? 'Add' : 'Create Login'}
                    </button>
                  </div>

                  {/* Assigned Conductors */}
                  {assigned.length > 0 ? (
                    <div className="space-y-2">
                      {assigned.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-[#BFDBF7]/80 bg-[#F8FAFC] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#022B3A]">
                                <User className="h-3.5 w-3.5 text-[#1F7A8C]" />
                                <span className="truncate">{c.full_name || 'Conductor'}</span>
                              </p>
                              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                                <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                                <span className="truncate">{c.email}</span>
                              </p>
                            </div>
                            <MBadge tone={c.is_blocked ? 'red' : 'green'}>
                              {c.is_blocked ? 'Disabled' : 'Active'}
                            </MBadge>
                          </div>

                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setResetId(resetId === c.id ? null : c.id);
                                setNewPassword('');
                                setError(null);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBF7] bg-white px-2.5 py-1 text-[11px] font-bold text-[#022B3A] hover:bg-[#E1E5F2]/60"
                            >
                              <KeyRound className="h-3 w-3 text-[#1F7A8C]" />
                              Reset Password
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleBlock(c)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                                c.is_blocked
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                              }`}
                            >
                              {c.is_blocked ? (
                                <>
                                  <CheckCircle2 className="h-3 w-3" /> Enable
                                </>
                              ) : (
                                <>
                                  <Ban className="h-3 w-3" /> Disable
                                </>
                              )}
                            </button>
                          </div>

                          {resetId === c.id && (
                            <div className="mt-2.5 flex gap-2 border-t border-slate-200 pt-2.5">
                              <input
                                type="password"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                placeholder="New password (min 6 chars)"
                                className={`${mInput} h-9 flex-1 text-xs`}
                              />
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleResetPassword(c)}
                                className={`${mBtn} h-9 w-auto px-3 text-xs`}
                              >
                                Save
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    !isFormOpen && (
                      <p className="rounded-xl border border-dashed border-[#BFDBF7] bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-500">
                        No conductor login assigned to this bus yet.
                      </p>
                    )
                  )}

                  {/* Create Conductor Form for this Bus */}
                  {isFormOpen && (
                    <div className="space-y-2.5 rounded-xl border border-[#1F7A8C]/30 bg-[#E1E5F2]/40 p-3">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#022B3A]">
                        New Conductor Login · {bus.registration_number}
                      </p>
                      <div>
                        <label className={mLabel}>Username / Conductor Name</label>
                        <input
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Kamal Perera"
                          className={mInput}
                        />
                      </div>
                      <div>
                        <label className={mLabel}>Gmail / Email</label>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="e.g. gampolaconductor@gmail.com"
                          className={mInput}
                        />
                      </div>
                      <div>
                        <label className={mLabel}>Password</label>
                        <div className="relative">
                          <input
                            type={showPass ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="At least 6 characters"
                            className={`${mInput} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPass((v) => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-[#022B3A]"
                          >
                            {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleCreate(bus)}
                          className={`${mBtn} flex-1`}
                        >
                          {saving ? 'Creating…' : 'Create Conductor Login'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveBusId(null)}
                          className={`${mBtnGhost} w-auto px-4`}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Show any general all-bus conductor (like conductor@gmail.com) */}
            {unassignedConductors.length > 0 && (
              <div className={`${mCard} space-y-2`}>
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#1F7A8C]">
                  All-Bus Conductors
                </p>
                {unassignedConductors.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#BFDBF7]/80 bg-[#F8FAFC] px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#022B3A]">
                        {c.full_name || 'Conductor'}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">{c.email}</p>
                    </div>
                    <MBadge tone={c.is_blocked ? 'red' : 'blue'}>
                      {c.is_blocked ? 'Disabled' : 'All Buses'}
                    </MBadge>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
