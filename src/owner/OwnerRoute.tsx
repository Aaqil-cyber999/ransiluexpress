import { Bus, Check } from 'lucide-react';
import { Sheet } from './OwnerUi';

export type CorridorId = 'gampola' | 'kandy';

export interface Corridor {
  id: CorridorId;
  title: string;
  from: string;
  to: string;
  hint: string;
}

export const CORRIDORS: Corridor[] = [
  { id: 'gampola', title: 'Gampola ↔ Colombo', from: 'Gampola', to: 'Colombo', hint: 'Gampola → Colombo · Colombo → Gampola' },
  { id: 'kandy', title: 'Kandy ↔ Colombo', from: 'Kandy', to: 'Colombo', hint: 'Kandy → Colombo · Colombo → Kandy' },
];

export function corridorForRoute(origin?: string | null, destination?: string | null): CorridorId | null {
  const o = (origin || '').trim().toLowerCase();
  const d = (destination || '').trim().toLowerCase();
  if (!o || !d) return null;
  for (const c of CORRIDORS) {
    const a = c.from.toLowerCase();
    const b = c.to.toLowerCase();
    if ((o === a && d === b) || (o === b && d === a)) return c.id;
  }
  return null;
}

export function corridorTitle(id: CorridorId | null): string {
  return CORRIDORS.find((c) => c.id === id)?.title || '';
}

export function RouteChooserSheet({
  open,
  onClose,
  onSelect,
  value,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (id: CorridorId) => void;
  value?: CorridorId | null;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Choose route" subtitle="Pick a bus route to show only its trips and bookings.">
      <div className="space-y-2.5">
        {CORRIDORS.map((c) => {
          const active = value === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition active:scale-[0.99] ${
                active ? 'border-[#0B1F3A] bg-[#0B1F3A]/[0.04] ring-2 ring-[#0B1F3A]/10' : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B1F3A] text-[#FBBF24]">
                <Bus className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-extrabold text-slate-900">{c.title}</span>
                <span className="block text-[11px] text-slate-500">{c.hint}</span>
              </span>
              {active && <Check className="h-4 w-4 shrink-0 text-[#0B1F3A]" />}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

export function RouteSwitcher({ value, onChange }: { value: CorridorId; onChange: (id: CorridorId) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {CORRIDORS.map((c) => {
        const active = value === c.id;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onChange(c.id)}
            aria-pressed={active}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11px] font-bold transition active:scale-[0.97] ${
              active ? 'bg-[#0B1F3A] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Bus className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#FBBF24]' : 'text-slate-400'}`} />
            <span className="truncate">{c.title}</span>
          </button>
        );
      })}
    </div>
  );
}
