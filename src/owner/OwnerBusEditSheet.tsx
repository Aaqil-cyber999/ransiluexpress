import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bus, CalendarClock, Clock, Save, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { colomboInputToIso, formatDateTime, isoToColomboInput } from '../admin/adminUtils';
import { WEEKDAYS, type DayKey } from '../lib/operatingDays';
import {
  MBadge,
  MEmpty,
  MError,
  MNotice,
  MSkeleton,
  Sheet,
  mBtn,
  mCard,
  mInput,
  mLabel,
  mSelect,
} from './OwnerUi';

export interface EditableBus {
  id: string;
  name: string;
  registration_number: string;
  bus_type: string;
  total_seats: number;
  is_active: boolean;
}

interface TripRow {
  id: string;
  route_id: string;
  departure_time: string;
  arrival_time: string;
  price_lkr: number;
  service_fee_lkr: number;
  status: string;
  routes: { origin: string; destination: string } | null;
}

interface TripDraft {
  departure: string;
  arrival: string;
  price: string;
  fee: string;
  status: string;
}

const BUS_TYPES = ['Super Luxury', 'Luxury', 'Semi-Luxury', 'Express', 'Sleeper'];
const TRIP_STATUSES = ['scheduled', 'boarding', 'departed', 'cancelled'];

function colomboTimeHm(iso: string): string {
  const full = isoToColomboInput(iso); // YYYY-MM-DDTHH:MM
  return full.split('T')[1] || '08:00';
}

function replaceTimePreserveDate(iso: string, hhmm: string): string {
  const datePart = isoToColomboInput(iso).split('T')[0];
  return colomboInputToIso(`${datePart}T${hhmm}`);
}

function tripColomboDayKey(iso: string): DayKey {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Colombo',
    weekday: 'short',
  })
    .format(new Date(iso))
    .toLowerCase()
    .slice(0, 3);
  return (weekday as DayKey) || 'mon';
}

export function OwnerBusEditSheet({
  bus,
  onClose,
  onSaved,
}: {
  bus: EditableBus | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [name, setName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [busType, setBusType] = useState('Super Luxury');
  const [totalSeats, setTotalSeats] = useState('32');
  const [isActive, setIsActive] = useState(true);
  const [savingBus, setSavingBus] = useState(false);

  const [trips, setTrips] = useState<TripRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, TripDraft>>({});
  const [tripsLoading, setTripsLoading] = useState(false);
  const [savingTripId, setSavingTripId] = useState<string | null>(null);

  // Bulk time update per route
  const [bulkRouteId, setBulkRouteId] = useState('');
  const [bulkDays, setBulkDays] = useState<DayKey[]>([]); // empty = all days
  const [bulkDepTime, setBulkDepTime] = useState('08:00');
  const [bulkArrTime, setBulkArrTime] = useState('11:30');
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkFee, setBulkFee] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTrips = useCallback(async (busId: string) => {
    setTripsLoading(true);
    const { data, error: dbErr } = await supabase
      .from('trips')
      .select(
        'id, route_id, departure_time, arrival_time, price_lkr, service_fee_lkr, status, routes(origin, destination)'
      )
      .eq('bus_id', busId)
      .gte('departure_time', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
      .order('departure_time', { ascending: true })
      .limit(100);
    setTripsLoading(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    const rows = (data || []) as unknown as TripRow[];
    setTrips(rows);
    const nextDrafts: Record<string, TripDraft> = {};
    for (const t of rows) {
      nextDrafts[t.id] = {
        departure: isoToColomboInput(t.departure_time),
        arrival: isoToColomboInput(t.arrival_time),
        price: String(t.price_lkr ?? 0),
        fee: String(t.service_fee_lkr ?? 0),
        status: t.status || 'scheduled',
      };
    }
    setDrafts(nextDrafts);
  }, []);

  useEffect(() => {
    if (!bus) return;
    setName(bus.name);
    setRegNo(bus.registration_number);
    setBusType(bus.bus_type);
    setTotalSeats(String(bus.total_seats));
    setIsActive(bus.is_active);
    setError(null);
    setNotice(null);
    setBulkRouteId('');
    setBulkDays([]);
    setBulkPrice('');
    setBulkFee('');
    void loadTrips(bus.id);
  }, [bus, loadTrips]);

  const routeOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string; sample: TripRow }>();
    for (const t of trips) {
      if (!map.has(t.route_id)) {
        map.set(t.route_id, {
          id: t.route_id,
          label: t.routes ? `${t.routes.origin} → ${t.routes.destination}` : 'Route',
          sample: t,
        });
      }
    }
    return Array.from(map.values());
  }, [trips]);

  useEffect(() => {
    if (routeOptions.length === 0) {
      setBulkRouteId('');
      return;
    }
    const chosen = routeOptions.find((r) => r.id === bulkRouteId) || routeOptions[0];
    if (chosen.id !== bulkRouteId) {
      setBulkRouteId(chosen.id);
      setBulkDepTime(colomboTimeHm(chosen.sample.departure_time));
      setBulkArrTime(colomboTimeHm(chosen.sample.arrival_time));
    }
  }, [routeOptions, bulkRouteId]);

  const saveBusDetails = async () => {
    if (!bus) return;
    setError(null);
    setNotice(null);
    const trimmedName = name.trim();
    const trimmedReg = regNo.trim().toUpperCase();
    const seatsNum = Math.round(Number(totalSeats));

    if (!trimmedName || !trimmedReg) {
      setError('Bus name and registration number are required.');
      return;
    }
    if (!Number.isFinite(seatsNum) || seatsNum < 1 || seatsNum > 80) {
      setError('Total seats must be between 1 and 80.');
      return;
    }

    setSavingBus(true);
    const { error: dbErr } = await supabase
      .from('buses')
      .update({
        name: trimmedName,
        registration_number: trimmedReg,
        bus_type: busType,
        total_seats: seatsNum,
        is_active: isActive,
      })
      .eq('id', bus.id);
    setSavingBus(false);

    if (dbErr) {
      setError(dbErr.message);
      return;
    }

    setNotice('Bus details saved.');
    await onSaved();
  };

  const updateDraft = (tripId: string, patch: Partial<TripDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [tripId]: { ...prev[tripId], ...patch },
    }));
  };

  const saveTrip = async (trip: TripRow) => {
    const d = drafts[trip.id];
    if (!d) return;
    setError(null);
    setNotice(null);

    if (!d.departure || !d.arrival) {
      setError('Both departure and arrival date/time are required.');
      return;
    }
    const depIso = colomboInputToIso(d.departure);
    const arrIso = colomboInputToIso(d.arrival);
    if (new Date(arrIso).getTime() <= new Date(depIso).getTime()) {
      setError('Arrival time must be after departure time.');
      return;
    }

    const price = Math.max(0, Math.round(Number(d.price) || 0));
    const fee = Math.max(0, Math.round(Number(d.fee) || 0));

    setSavingTripId(trip.id);
    const { error: dbErr } = await supabase
      .from('trips')
      .update({
        departure_time: depIso,
        arrival_time: arrIso,
        price_lkr: price,
        service_fee_lkr: fee,
        status: d.status,
      })
      .eq('id', trip.id);
    setSavingTripId(null);

    if (dbErr) {
      setError(dbErr.message);
      return;
    }

    setTrips((prev) =>
      prev.map((t) =>
        t.id === trip.id
          ? {
              ...t,
              departure_time: depIso,
              arrival_time: arrIso,
              price_lkr: price,
              service_fee_lkr: fee,
              status: d.status,
            }
          : t
      )
    );
    setNotice(`Saved trip schedule (${formatDateTime(depIso)}).`);
  };

  const toggleBulkDay = (day: DayKey) => {
    setBulkDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const bulkTargets = useMemo(() => {
    if (!bulkRouteId) return [];
    return trips.filter((t) => {
      if (t.route_id !== bulkRouteId) return false;
      if (t.status === 'cancelled' || t.status === 'departed') return false;
      if (bulkDays.length > 0 && !bulkDays.includes(tripColomboDayKey(t.departure_time))) {
        return false;
      }
      return true;
    });
  }, [trips, bulkRouteId, bulkDays]);

  const bulkDayLabel = useMemo(() => {
    if (bulkDays.length === 0) return 'all days';
    return WEEKDAYS.filter((d) => bulkDays.includes(d.key))
      .map((d) => d.short)
      .join(', ');
  }, [bulkDays]);

  const applyBulkTimes = async () => {
    if (!bus || !bulkRouteId || !bulkDepTime || !bulkArrTime) return;
    setError(null);
    setNotice(null);

    if (bulkTargets.length === 0) {
      setError(`No upcoming scheduled trips found for ${bulkDayLabel} on this route.`);
      return;
    }

    // Check arrival time > departure time on a sample day
    const sampleDep = new Date(replaceTimePreserveDate(bulkTargets[0].departure_time, bulkDepTime)).getTime();
    let sampleArr = new Date(replaceTimePreserveDate(bulkTargets[0].departure_time, bulkArrTime)).getTime();
    const crossesMidnight = sampleArr <= sampleDep;
    if (crossesMidnight) sampleArr += 24 * 60 * 60 * 1000;

    setBulkBusy(true);
    try {
      const priceVal = bulkPrice.trim() !== '' ? Math.max(0, Math.round(Number(bulkPrice))) : null;
      const feeVal = bulkFee.trim() !== '' ? Math.max(0, Math.round(Number(bulkFee))) : null;

      await Promise.all(
        bulkTargets.map(async (t) => {
          const newDepIso = replaceTimePreserveDate(t.departure_time, bulkDepTime);
          let newArrMs = new Date(replaceTimePreserveDate(t.departure_time, bulkArrTime)).getTime();
          if (crossesMidnight) newArrMs += 24 * 60 * 60 * 1000;
          const newArrIso = new Date(newArrMs).toISOString();

          const payload: Record<string, unknown> = {
            departure_time: newDepIso,
            arrival_time: newArrIso,
          };
          if (priceVal !== null && Number.isFinite(priceVal)) payload.price_lkr = priceVal;
          if (feeVal !== null && Number.isFinite(feeVal)) payload.service_fee_lkr = feeVal;

          const { error: dbErr } = await supabase.from('trips').update(payload).eq('id', t.id);
          if (dbErr) throw new Error(dbErr.message);
        })
      );

      await loadTrips(bus.id);
      setBulkPrice('');
      setBulkFee('');
      setNotice(
        `Updated departure (${bulkDepTime}) & arrival (${bulkArrTime}) for ${bulkTargets.length} ${bulkDayLabel} trip${bulkTargets.length === 1 ? '' : 's'}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update trip times.');
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <Sheet
      open={Boolean(bus)}
      onClose={onClose}
      title="Edit Bus & Times"
      subtitle={bus ? `${bus.name} · ${bus.registration_number}` : ''}
    >
      <div className="space-y-4">
        <MError message={error} />
        <MNotice message={notice} />

        {/* Section 1: Bus Details */}
        <div className={`${mCard} space-y-3`}>
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#022B3A]">
            <Bus className="h-4 w-4 text-[#1F7A8C]" /> Bus Details
          </p>

          <div>
            <label className={mLabel}>Bus Name</label>
            <input className={mInput} value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className={mLabel}>Registration Number</label>
              <input className={mInput} value={regNo} onChange={(e) => setRegNo(e.target.value)} />
            </div>
            <div>
              <label className={mLabel}>Bus Type</label>
              <select className={mSelect} value={busType} onChange={(e) => setBusType(e.target.value)}>
                {BUS_TYPES.map((bt) => (
                  <option key={bt} value={bt}>
                    {bt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className={mLabel}>Total Seats</label>
              <input
                type="number"
                min={1}
                max={80}
                className={mInput}
                value={totalSeats}
                onChange={(e) => setTotalSeats(e.target.value)}
              />
            </div>
            <div>
              <label className={mLabel}>Status</label>
              <select
                className={mSelect}
                value={isActive ? 'active' : 'inactive'}
                onChange={(e) => setIsActive(e.target.value === 'active')}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <button type="button" disabled={savingBus} onClick={() => void saveBusDetails()} className={mBtn}>
            <Save className="h-4 w-4" />
            <span>{savingBus ? 'Saving…' : 'Save Bus Details'}</span>
          </button>
        </div>

        {/* Section 2: Quick Bulk Time Update per Route */}
        {routeOptions.length > 0 && (
          <div className="space-y-3 rounded-2xl border border-[#BFDBF7] bg-[#E1E5F2]/40 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#022B3A]">
              <Sparkles className="h-4 w-4 text-[#1F7A8C]" /> Quick Update Times by Day
            </p>
            <div>
              <label className={mLabel}>Route</label>
              <select
                className={mSelect}
                value={bulkRouteId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBulkRouteId(id);
                  const found = routeOptions.find((r) => r.id === id);
                  if (found) {
                    setBulkDepTime(colomboTimeHm(found.sample.departure_time));
                    setBulkArrTime(colomboTimeHm(found.sample.arrival_time));
                  }
                }}
              >
                {routeOptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className={`${mLabel} !mb-0`}>Which days?</label>
                <button
                  type="button"
                  onClick={() => setBulkDays([])}
                  className={`text-[10px] font-bold ${
                    bulkDays.length === 0 ? 'text-[#1F7A8C]' : 'text-slate-500 hover:underline'
                  }`}
                >
                  All days
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {WEEKDAYS.map((d) => {
                  const active = bulkDays.includes(d.key);
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => toggleBulkDay(d.key)}
                      className={`flex h-9 items-center justify-center rounded-lg border text-[11px] font-bold transition active:scale-95 ${
                        active
                          ? 'border-[#022B3A] bg-[#022B3A] text-white'
                          : 'border-[#BFDBF7] bg-white text-[#022B3A] hover:bg-[#BFDBF7]/40'
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[10px] font-medium text-[#1F7A8C]">
                {bulkDays.length === 0
                  ? 'Leave unselected to update all upcoming days.'
                  : `Only updating ${bulkDayLabel} trips (${bulkTargets.length} matched).`}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className={mLabel}>Departure Time</label>
                <input
                  type="time"
                  className={mInput}
                  value={bulkDepTime}
                  onChange={(e) => setBulkDepTime(e.target.value)}
                />
              </div>
              <div>
                <label className={mLabel}>Arrival Time</label>
                <input
                  type="time"
                  className={mInput}
                  value={bulkArrTime}
                  onChange={(e) => setBulkArrTime(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className={mLabel}>Fare LKR (optional)</label>
                <input
                  type="number"
                  min={0}
                  className={mInput}
                  placeholder="Keep current"
                  value={bulkPrice}
                  onChange={(e) => setBulkPrice(e.target.value)}
                />
              </div>
              <div>
                <label className={mLabel}>Service Fee (optional)</label>
                <input
                  type="number"
                  min={0}
                  className={mInput}
                  placeholder="Keep current"
                  value={bulkFee}
                  onChange={(e) => setBulkFee(e.target.value)}
                />
              </div>
            </div>
            <button type="button" disabled={bulkBusy || bulkTargets.length === 0} onClick={() => void applyBulkTimes()} className={mBtn}>
              <Clock className="h-4 w-4" />
              <span>
                {bulkBusy
                  ? 'Updating trips…'
                  : `Apply to ${bulkTargets.length} ${bulkDayLabel} trip${bulkTargets.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        )}

        {/* Section 3: Individual Upcoming Trips */}
        <div className="space-y-2.5">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#022B3A]">
            <CalendarClock className="h-4 w-4 text-[#1F7A8C]" /> Upcoming Trip Times ({trips.length})
          </p>

          {tripsLoading ? (
            <MSkeleton />
          ) : trips.length === 0 ? (
            <MEmpty
              icon={<CalendarClock className="h-7 w-7" />}
              title="No upcoming trips"
              text="Schedule trips for this bus from the Trips tab to edit their departure and arrival times here."
            />
          ) : (
            <div className="space-y-2.5">
              {trips.map((trip) => {
                const d = drafts[trip.id];
                if (!d) return null;
                return (
                  <div key={trip.id} className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="shrink-0 rounded-md bg-[#E1E5F2] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#022B3A]">
                          {tripColomboDayKey(trip.departure_time)}
                        </span>
                        <p className="truncate text-xs font-extrabold text-[#022B3A]">
                          {trip.routes ? `${trip.routes.origin} → ${trip.routes.destination}` : 'Trip'}
                        </p>
                      </div>
                      <MBadge
                        tone={
                          d.status === 'cancelled'
                            ? 'red'
                            : d.status === 'departed'
                            ? 'slate'
                            : d.status === 'boarding'
                            ? 'amber'
                            : 'green'
                        }
                      >
                        {d.status}
                      </MBadge>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className={mLabel}>Departure</label>
                        <input
                          type="datetime-local"
                          className={mInput}
                          value={d.departure}
                          onChange={(e) => updateDraft(trip.id, { departure: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={mLabel}>Arrival</label>
                        <input
                          type="datetime-local"
                          className={mInput}
                          value={d.arrival}
                          onChange={(e) => updateDraft(trip.id, { arrival: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className={mLabel}>Fare (LKR)</label>
                        <input
                          type="number"
                          min={0}
                          className={mInput}
                          value={d.price}
                          onChange={(e) => updateDraft(trip.id, { price: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={mLabel}>Fee (LKR)</label>
                        <input
                          type="number"
                          min={0}
                          className={mInput}
                          value={d.fee}
                          onChange={(e) => updateDraft(trip.id, { fee: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={mLabel}>Status</label>
                        <select
                          className={mSelect}
                          value={d.status}
                          onChange={(e) => updateDraft(trip.id, { status: e.target.value })}
                        >
                          {TRIP_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingTripId === trip.id}
                      onClick={() => void saveTrip(trip)}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[#022B3A] px-3 text-xs font-bold text-white transition hover:bg-[#1F7A8C] active:scale-[0.98] disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{savingTripId === trip.id ? 'Saving…' : 'Save Trip'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
