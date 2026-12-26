import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Pencil, Trash2, Power, RefreshCw, Bus, Upload, Image as ImageIcon, Armchair } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useConfirm } from '../../components/ConfirmModal';
import type { BusLayoutConfig, UserProfile } from '../../types/booking';
import {
  BUS_LAYOUT_PRESETS,
  DEFAULT_ROSA_OPTIONS,
  buildCustomBusLayout,
  buildRosa35Layout,
  buildShort25Layout,
  buildStandardBusLayout,
  buildSuperLuxury45Layout,
  inferLayoutOptions,
  type BusLayoutPresetId,
  type CustomLayoutOptions,
} from '../../lib/busLayouts';
import { AdminSeatMap } from '../AdminSeatMap';
import { ALL_DAYS, WEEKDAYS, daySummary, normalizeDays, toggleDay, type DayKey } from '../../lib/operatingDays';
import {
  BUS_TYPES,
  FACILITY_OPTIONS,
  type AdminBus,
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
  btnPrimary,
  btnSecondary,
  inputCls,
  labelCls,
  selectCls,
} from '../adminUi';

function buildLayoutFromSelection(preset: BusLayoutPresetId, custom: CustomLayoutOptions): BusLayoutConfig {
  if (preset === 'standard_45') return buildStandardBusLayout(45);
  if (preset === 'super_luxury_45') return buildSuperLuxury45Layout();
  if (preset === 'large_49') return buildStandardBusLayout(49);
  if (preset === 'rosa_35') return buildRosa35Layout();
  if (preset === 'short_25') return buildShort25Layout();
  return buildCustomBusLayout(custom, 'custom');
}

function layoutLabel(layout: BusLayoutConfig | null): string {
  if (!layout) return 'No layout';
  const p = BUS_LAYOUT_PRESETS.find((x) => x.id === layout.preset);
  return p ? p.label : 'Custom Bus Layout';
}

interface BusFormState {
  id: string | null;
  name: string;
  registration_number: string;
  bus_type: string;
  total_seats: number;
  amenities: string[];
  image_url: string | null;
  is_active: boolean;
  operating_days: DayKey[];
  preset: BusLayoutPresetId;
  custom: CustomLayoutOptions;
}

const EMPTY_FORM: BusFormState = {
  id: null,
  name: '',
  registration_number: '',
  bus_type: 'Super Luxury',
  total_seats: 45,
  amenities: ['AC', 'USB Charging', 'Reclining Seats'],
  image_url: null,
  is_active: true,
  operating_days: [...ALL_DAYS],
  preset: 'standard_45',
  custom: DEFAULT_ROSA_OPTIONS,
};

export function AdminBuses({ profile }: { profile: UserProfile }) {
  const confirm = useConfirm();
  const [buses, setBuses] = useState<AdminBus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<BusFormState | null>(null);
  const [capacityTouched, setCapacityTouched] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase.from('buses').select('*').order('name');
    if (err) setError(err.message);
    else setBuses((data || []) as AdminBus[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const previewLayout = useMemo(() => {
    if (!form) return buildStandardBusLayout(45);
    return buildLayoutFromSelection(form.preset, form.custom);
  }, [form]);

  const openCreate = () => {
    setError(null);
    setNotice(null);
    setCapacityTouched(false);
    setForm({ ...EMPTY_FORM, amenities: ['AC', 'USB Charging', 'Reclining Seats'] });
  };

  const openEdit = (bus: AdminBus) => {
    setError(null);
    setNotice(null);
    setCapacityTouched(false);
    const inferred = inferLayoutOptions(bus.layout_config);
    setForm({
      id: bus.id,
      name: bus.name,
      registration_number: bus.registration_number,
      bus_type: bus.bus_type,
      total_seats: bus.total_seats,
      amenities: bus.amenities || [],
      image_url: bus.image_url,
      is_active: bus.is_active,
      operating_days: normalizeDays(bus.operating_days),
      preset: inferred.preset,
      custom: inferred.options,
    });
  };

  const updatePreset = (preset: BusLayoutPresetId) => {
    setForm((f) => {
      if (!f) return f;
      const layout = buildLayoutFromSelection(preset, f.custom);
      return { ...f, preset, total_seats: capacityTouched ? f.total_seats : layout.seats.length };
    });
  };

  const updateCustom = (patch: Partial<CustomLayoutOptions>) => {
    setForm((f) => {
      if (!f) return f;
      const custom = { ...f.custom, ...patch };
      const layout = buildLayoutFromSelection('custom', custom);
      return { ...f, custom, total_seats: capacityTouched ? f.total_seats : layout.seats.length };
    });
  };

  const toggleAmenity = (name: string) => {
    setForm((f) => {
      if (!f) return f;
      const has = f.amenities.includes(name);
      return { ...f, amenities: has ? f.amenities.filter((a) => a !== name) : [...f.amenities, name] };
    });
  };

  const handleUpload = async (file: File | null | undefined) => {
    if (!file || !form?.id) {
      setError('Save the bus first, then upload an image.');
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const filePath = `fleet/${form.id}-${Date.now()}.${ext}`;
    setUploading(true);
    setError(null);
    const { error: uploadErr } = await supabase.storage
      .from('bus-media')
      .upload(filePath, file, { upsert: true, contentType: file.type });
    if (uploadErr) {
      setUploading(false);
      setError(`Storage upload failed: ${uploadErr.message}`);
      return;
    }
    const { data: pub } = supabase.storage.from('bus-media').getPublicUrl(filePath);
    const { error: dbErr } = await supabase.from('buses').update({ image_url: pub.publicUrl }).eq('id', form.id);
    setUploading(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    setForm((f) => (f ? { ...f, image_url: pub.publicUrl } : f));
    setNotice('Bus image updated.');
    load();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const layout = previewLayout;
    if (!form.name.trim()) return setError('Bus name is required.');
    if (!form.registration_number.trim()) return setError('Registration number is required.');
    if (form.total_seats < 1 || form.total_seats > 80) return setError('Total seats must be between 1 and 80.');

    setSaving(true);
    setError(null);
    const payload = {
      name: form.name.trim(),
      registration_number: form.registration_number.trim().toUpperCase(),
      bus_type: form.bus_type,
      total_seats: layout.seats.length,
      layout_config: layout,
      amenities: form.amenities,
      is_active: form.is_active,
      operating_days: form.operating_days,
    };

    if (form.id) {
      const { error: err } = await supabase.from('buses').update(payload).eq('id', form.id);
      if (err) {
        setSaving(false);
        setError(err.message);
        return;
      }
    } else {
      const { error: err } = await supabase.from('buses').insert(payload);
      if (err) {
        setSaving(false);
        setError(err.message);
        return;
      }
    }
    setSaving(false);
    setForm(null);
    setNotice(form.id ? 'Bus updated.' : 'Bus added to fleet.');
    load();
  };

  const toggleActive = async (bus: AdminBus) => {
    setError(null);
    setNotice(null);
    const { error: err } = await supabase.from('buses').update({ is_active: !bus.is_active }).eq('id', bus.id);
    if (err) setError(err.message);
    else {
      setNotice(`${bus.name} ${bus.is_active ? 'deactivated' : 'activated'}.`);
      load();
    }
  };

  const toggleBusDay = async (bus: AdminBus, day: DayKey) => {
    setError(null);
    setNotice(null);
    const days = toggleDay(normalizeDays(bus.operating_days), day);
    const { error: err } = await supabase.from('buses').update({ operating_days: days }).eq('id', bus.id);
    if (err) setError(err.message);
    else {
      const label = WEEKDAYS.find((d) => d.key === day)?.short || day;
      setNotice(`${bus.name} is now ${days.includes(day) ? 'on' : 'off'} for ${label}.`);
      load();
    }
  };

  const handleDelete = async (bus: AdminBus) => {
    setError(null);
    setNotice(null);
    const { count } = await supabase.from('trips').select('id', { count: 'exact', head: true }).eq('bus_id', bus.id);
    if ((count || 0) > 0) {
      setError(`${bus.name} has ${count} trip(s) assigned. Deactivate the bus instead, or remove its trips first.`);
      return;
    }
    const ok = await confirm({
      title: 'Delete Bus?',
      message: `Delete bus "${bus.name}" (${bus.registration_number}) permanently? This cannot be undone.`,
      confirmText: 'Delete bus',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    const { error: err } = await supabase.from('buses').delete().eq('id', bus.id);
    if (err) setError(err.message);
    else {
      setNotice('Bus deleted.');
      load();
    }
  };

  if (!isAdmin && !loading && buses.length === 0) {
    return <EmptyState title="No buses" text="Ask an administrator to add buses to the fleet." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Fleet & Buses</h2>
          <p className="text-xs text-slate-500">Each bus has its own seat layout configuration, facilities and images.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} className={btnSecondary} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {isAdmin && (
            <button type="button" onClick={openCreate} className={btnPrimary}>
              <Plus className="h-3.5 w-3.5" /> Add Bus
            </button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : buses.length === 0 ? (
        <Card padding="p-5"><EmptyState icon={<Bus className="h-7 w-7" />} title="No buses in fleet" text="Add your first bus to start scheduling trips." /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {buses.map((bus) => {
            const days = normalizeDays(bus.operating_days);
            return (
            <div key={bus.id} className={`overflow-hidden rounded-2xl border bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${bus.is_active ? 'border-slate-200' : 'border-slate-200 opacity-80'}`}>
              <div className="flex gap-4 p-4">
                <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {bus.image_url ? (
                    <img src={bus.image_url} alt={bus.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-400"><ImageIcon className="h-7 w-7" /></div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-extrabold text-slate-900">{bus.name}</h3>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-slate-500">{bus.registration_number}</p>
                    </div>
                    <Pill
                      label={bus.is_active ? 'Active' : 'Inactive'}
                      cls={bus.is_active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-500'}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Pill label={bus.bus_type} cls="border-blue-200 bg-blue-50 text-blue-700" />
                    <Pill label={`${bus.total_seats} seats`} cls="border-slate-200 bg-slate-50 text-slate-600" />
                    <Pill label={layoutLabel(bus.layout_config)} cls="border-amber-200 bg-amber-50 text-amber-700" />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(bus.amenities || []).map((a) => (
                      <span key={a} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">{a}</span>
                    ))}
                  </div>
                  <div className="mt-2.5 border-t border-slate-100 pt-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Operating days</p>
                      <p className="text-[10px] font-semibold text-slate-500">{daySummary(days)}</p>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {WEEKDAYS.map((d) => {
                        const on = days.includes(d.key);
                        return (
                          <button
                            key={d.key}
                            type="button"
                            disabled={!isAdmin}
                            onClick={() => toggleBusDay(bus, d.key)}
                            title={`${d.long}: ${on ? 'on' : 'off'}`}
                            aria-pressed={on}
                            className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition active:scale-95 disabled:cursor-default ${
                              on
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                            }`}
                          >
                            {d.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5">
                  <button type="button" onClick={() => openEdit(bus)} className={btnSecondary}>
                    <Pencil className="h-3.5 w-3.5" /> Edit details & layout
                  </button>
                  <button type="button" onClick={() => toggleActive(bus)} className={btnSecondary} title={bus.is_active ? 'Deactivate bus' : 'Activate bus'}>
                    <Power className="h-3.5 w-3.5" /> {bus.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button type="button" onClick={() => handleDelete(bus)} className={btnDanger}>
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit bus' : 'Add new bus'}
        subtitle="Registration, type, capacity, facilities, image and seat layout"
        size="xl"
        footer={
          <>
            <button type="button" onClick={() => setForm(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" form="bus-form" className={btnPrimary} disabled={saving}>
              {saving ? 'Saving…' : form?.id ? 'Save changes' : 'Add bus'}
            </button>
          </>
        }
      >
        {form && (
          <form id="bus-form" onSubmit={handleSave} className="grid gap-5 lg:grid-cols-5">
            <div className="space-y-4 lg:col-span-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Bus name">
                  <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Ransilu Gold Liner" required />
                </Field>
                <Field label="Registration number">
                  <input className={inputCls} value={form.registration_number} onChange={(e) => setForm({ ...form, registration_number: e.target.value.toUpperCase() })} placeholder="e.g. ND-4582" required />
                </Field>
                <Field label="Bus type">
                  <select className={selectCls} value={form.bus_type} onChange={(e) => setForm({ ...form, bus_type: e.target.value })}>
                    {BUS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Field>
                <Field label="Total seat capacity" hint={`Calculated from layout: ${previewLayout.seats.length} seats`}>
                  <input
                    type="number"
                    min={1}
                    max={80}
                    className={inputCls}
                    value={previewLayout.seats.length}
                    disabled
                    title="Seat capacity is derived from the seat layout"
                  />
                </Field>
              </div>

              <div>
                <p className={labelCls}>Facilities & amenities</p>
                <div className="flex flex-wrap gap-2">
                  {Array.from(new Set([...FACILITY_OPTIONS, ...form.amenities])).map((a) => {
                    const active = form.amenities.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAmenity(a)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                          active
                            ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {a}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className={labelCls}>Bus image</p>
                <div className="flex items-center gap-3">
                  <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                    {form.image_url ? (
                      <img src={form.image_url} alt="Bus" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-400"><ImageIcon className="h-6 w-6" /></div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUpload(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!form.id) {
                          setError('Save the bus first, then reopen it to upload an image.');
                          return;
                        }
                        fileRef.current?.click();
                      }}
                      className={btnSecondary}
                      disabled={uploading}
                    >
                      <Upload className="h-3.5 w-3.5" /> {uploading ? 'Uploading…' : 'Upload image'}
                    </button>
                    <p className="text-[11px] text-slate-500">JPG/PNG · stored in Supabase Storage bucket “bus-media”.</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className={labelCls}>Seat layout configuration</p>
                <select className={selectCls} value={form.preset} onChange={(e) => updatePreset(e.target.value as BusLayoutPresetId)}>
                  {BUS_LAYOUT_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {BUS_LAYOUT_PRESETS.find((p) => p.id === form.preset)?.description}
                </p>

                {form.preset === 'custom' && (
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                    <Field label="Left seats / row">
                      <select className={selectCls} value={form.custom.leftSeatsPerRow} onChange={(e) => updateCustom({ leftSeatsPerRow: Number(e.target.value) as 1 | 2 })}>
                        <option value={1}>1</option>
                        <option value={2}>2</option>
                      </select>
                    </Field>
                    <Field label="Right seats / row">
                      <select className={selectCls} value={form.custom.rightSeatsPerRow} onChange={(e) => updateCustom({ rightSeatsPerRow: Number(e.target.value) as 1 | 2 })}>
                        <option value={1}>1</option>
                        <option value={2}>2</option>
                      </select>
                    </Field>
                    <Field label="Driver side">
                      <select className={selectCls} value={form.custom.driverSide} onChange={(e) => updateCustom({ driverSide: e.target.value as 'left' | 'right' })}>
                        <option value="right">Right</option>
                        <option value="left">Left</option>
                      </select>
                    </Field>
                    <Field label="Left rows">
                      <input type="number" min={0} max={15} className={inputCls} value={form.custom.leftRows} onChange={(e) => updateCustom({ leftRows: Number(e.target.value) })} />
                    </Field>
                    <Field label="Right rows">
                      <input type="number" min={0} max={15} className={inputCls} value={form.custom.rightRows} onChange={(e) => updateCustom({ rightRows: Number(e.target.value) })} />
                    </Field>
                    <Field label="Jumping seats (middle)">
                      <input type="number" min={0} max={15} className={inputCls} value={form.custom.jumpingSeats} onChange={(e) => updateCustom({ jumpingSeats: Number(e.target.value) })} />
                    </Field>
                    <Field label="Rear bench seats">
                      <input type="number" min={0} max={6} className={inputCls} value={form.custom.rearSeats} onChange={(e) => updateCustom({ rearSeats: Number(e.target.value) })} />
                    </Field>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className={labelCls}>Operating days · on / off</p>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, operating_days: [...ALL_DAYS] })}
                    className="text-[11px] font-semibold text-[#0B1F3A] hover:underline"
                  >
                    Turn all on
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((d) => {
                    const on = form.operating_days.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => setForm({ ...form, operating_days: toggleDay(form.operating_days, d.key) })}
                        aria-pressed={on}
                        className={`min-w-[3.25rem] rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                          on
                            ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                            : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-50'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {daySummary(form.operating_days)} · trips on off days are hidden from booking.
                </p>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-[#0B1F3A]"
                />
                Active (available for scheduling trips)
              </label>
            </div>

            <div className="lg:col-span-2">
              <p className={labelCls}>Live seat layout preview</p>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <AdminSeatMap layout={previewLayout} seats={{}} showLegend={false} />
                <p className="mt-2 flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Armchair className="h-3.5 w-3.5" /> {previewLayout.seats.length} bookable seats
                </p>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
