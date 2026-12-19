import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, RefreshCw, Route as RouteIcon, Star } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatDuration } from '../../lib/format';
import type { UserProfile } from '../../types/booking';
import type { AdminRoute } from '../adminUtils';
import {
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  NoticeBanner,
  Pill,
  btnPrimary,
  btnSecondary,
  inputCls,
  selectCls,
} from '../adminUi';

interface RouteForm {
  id: string | null;
  origin: string;
  destination: string;
  distance_km: string;
  estimated_duration_mins: string;
  is_popular: boolean;
  is_active: boolean;
}

const EMPTY: RouteForm = {
  id: null,
  origin: '',
  destination: '',
  distance_km: '',
  estimated_duration_mins: '',
  is_popular: true,
  is_active: true,
};

export function AdminRoutes({ profile }: { profile: UserProfile }) {
  const [routes, setRoutes] = useState<AdminRoute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<RouteForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');

  const isAdmin = profile.role === 'super_admin' || profile.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('routes')
      .select('id, origin, destination, distance_km, estimated_duration_mins, is_popular, is_active')
      .order('origin');
    if (err) setError(err.message);
    else setRoutes((data || []) as AdminRoute[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (!form.origin.trim() || !form.destination.trim()) {
      setError('Origin and destination are required.');
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      origin: form.origin.trim(),
      destination: form.destination.trim(),
      distance_km: form.distance_km ? Number(form.distance_km) : null,
      estimated_duration_mins: form.estimated_duration_mins ? Number(form.estimated_duration_mins) : null,
      is_popular: form.is_popular,
      is_active: form.is_active,
    };
    const res = form.id
      ? await supabase.from('routes').update(payload).eq('id', form.id)
      : await supabase.from('routes').insert(payload);
    setSaving(false);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    setForm(null);
    setNotice(form.id ? 'Route updated.' : 'Route created.');
    load();
  };

  const toggleActive = async (r: AdminRoute) => {
    setError(null);
    setNotice(null);
    const { error: err } = await supabase.from('routes').update({ is_active: !r.is_active }).eq('id', r.id);
    if (err) setError(err.message);
    else {
      setNotice(`${r.origin} → ${r.destination} ${r.is_active ? 'deactivated' : 'activated'}.`);
      load();
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = routes.filter(
    (r) => !q || r.origin.toLowerCase().includes(q) || r.destination.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900">Routes</h2>
          <p className="text-xs text-slate-500">Manage intercity routes, distances and estimated durations.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            className={`${inputCls} w-48`}
            placeholder="Search routes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="button" onClick={load} className={btnSecondary} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {isAdmin && (
            <button type="button" onClick={() => { setError(null); setNotice(null); setForm({ ...EMPTY }); }} className={btnPrimary}>
              <Plus className="h-3.5 w-3.5" /> Add Route
            </button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <NoticeBanner message={notice} />

      <Card padding="p-0">
        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-5"><EmptyState icon={<RouteIcon className="h-7 w-7" />} title="No routes found" text="Add a route to start scheduling trips." /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Route</th>
                  <th className="px-3 py-3 font-semibold">Distance</th>
                  <th className="px-3 py-3 font-semibold">Duration</th>
                  <th className="px-3 py-3 font-semibold">Popular</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  {isAdmin && <th className="px-5 py-3 text-right font-semibold">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-bold text-slate-800">{r.origin} → {r.destination}</td>
                    <td className="px-3 py-3 text-slate-600">{r.distance_km ? `${r.distance_km} km` : '—'}</td>
                    <td className="px-3 py-3 text-slate-600">{formatDuration(r.estimated_duration_mins)}</td>
                    <td className="px-3 py-3">
                      {r.is_popular ? (
                        <Pill label={<span className="flex items-center gap-1"><Star className="h-3 w-3" /> Popular</span>} cls="border-amber-200 bg-amber-50 text-amber-700" />
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <Pill label={r.is_active ? 'Active' : 'Inactive'} cls={r.is_active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-500'} />
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setForm({
                                id: r.id,
                                origin: r.origin,
                                destination: r.destination,
                                distance_km: r.distance_km ? String(r.distance_km) : '',
                                estimated_duration_mins: r.estimated_duration_mins ? String(r.estimated_duration_mins) : '',
                                is_popular: r.is_popular,
                                is_active: r.is_active,
                              })
                            }
                            className={btnSecondary}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button type="button" onClick={() => toggleActive(r)} className={btnSecondary}>
                            {r.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit route' : 'Add route'}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setForm(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" form="route-form" className={btnPrimary} disabled={saving}>{saving ? 'Saving…' : 'Save route'}</button>
          </>
        }
      >
        {form && (
          <form id="route-form" onSubmit={handleSave} className="grid gap-3 sm:grid-cols-2">
            <Field label="Origin">
              <input className={inputCls} value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value })} placeholder="Colombo" required />
            </Field>
            <Field label="Destination">
              <input className={inputCls} value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} placeholder="Kandy" required />
            </Field>
            <Field label="Distance (km)">
              <input type="number" min={0} className={inputCls} value={form.distance_km} onChange={(e) => setForm({ ...form, distance_km: e.target.value })} />
            </Field>
            <Field label="Estimated duration (minutes)">
              <input type="number" min={0} className={inputCls} value={form.estimated_duration_mins} onChange={(e) => setForm({ ...form, estimated_duration_mins: e.target.value })} />
            </Field>
            <Field label="Popular route">
              <select className={selectCls} value={form.is_popular ? 'yes' : 'no'} onChange={(e) => setForm({ ...form, is_popular: e.target.value === 'yes' })}>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </Field>
            <Field label="Status">
              <select className={selectCls} value={form.is_active ? 'active' : 'inactive'} onChange={(e) => setForm({ ...form, is_active: e.target.value === 'active' })}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </Field>
          </form>
        )}
      </Modal>
    </div>
  );
}
