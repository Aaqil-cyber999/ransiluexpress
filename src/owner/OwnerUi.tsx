import type { ReactNode } from 'react';
import { RefreshCw, X } from 'lucide-react';

export const mCard = 'rounded-2xl border border-[#ECC8CF]/75 bg-white/78 p-4 backdrop-blur-xl shadow-[0_6px_22px_rgba(139,58,82,0.08)]';
export const mInput =
  'h-11 w-full rounded-xl border border-[#E8C5CC] bg-white/90 px-3.5 text-sm text-[#4A1F2D] placeholder:text-[#A37683] focus:border-[#8B3A52] focus:outline-none focus:ring-2 focus:ring-[#8B3A52]/15';
export const mSelect = mInput + ' pr-8';
export const mTextarea =
  'w-full rounded-xl border border-[#E8C5CC] bg-white/90 px-3.5 py-2.5 text-sm text-[#4A1F2D] placeholder:text-[#A37683] focus:border-[#8B3A52] focus:outline-none focus:ring-2 focus:ring-[#8B3A52]/15';
export const mLabel = 'mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#8B5A68]';
export const mBtn =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#8B3A52] to-[#B05A72] px-4 text-sm font-semibold text-white transition hover:brightness-105 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50';
export const mBtnGhost =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E8C5CC] bg-[#FFF5F0] px-4 text-sm font-semibold text-[#6E2D41] transition hover:bg-[#FCE8DF] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50';
export const mBtnDanger =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5A9B5] bg-[#FCE8EC] px-4 text-sm font-semibold text-[#8B243D] transition hover:bg-[#F9D5DD] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50';
export const mBtnSmall =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#8B3A52] px-3 text-xs font-semibold text-white transition hover:bg-[#9E4660] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50';
export const mBtnSmallGhost =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#E8C5CC] bg-[#FFF5F0] px-3 text-xs font-semibold text-[#6E2D41] transition hover:bg-[#FCE8DF] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50';

export function MSectionTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h2 className="text-[13px] font-bold text-slate-800">{title}</h2>
      {action}
    </div>
  );
}

export function MChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition active:scale-95 ${
        active
          ? 'bg-gradient-to-r from-[#8B3A52] to-[#B05A72] text-white shadow-sm'
          : 'border border-[#E8C5CC] bg-white/80 text-[#6E2D41] hover:bg-[#FCEEE7]'
      }`}
    >
      {children}
    </button>
  );
}

export function MBadge({ tone, children }: { tone: 'green' | 'red' | 'amber' | 'blue' | 'slate' | 'purple' | 'pink'; children: ReactNode }) {
  const tones: Record<string, string> = {
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    red: 'border-red-200 bg-red-50 text-red-700',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    blue: 'border-blue-200 bg-blue-50 text-blue-700',
    slate: 'border-slate-200 bg-slate-50 text-slate-600',
    purple: 'border-purple-200 bg-purple-50 text-purple-700',
    pink: 'border-pink-200 bg-pink-50 text-pink-700',
  };
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function MRefresh({ onClick, busy }: { onClick: () => void; busy?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 active:scale-90 disabled:opacity-50"
      aria-label="Refresh"
    >
      <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
    </button>
  );
}

export function MError({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">{message}</div>;
}

export function MNotice({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">{message}</div>;
}

export function MSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ))}
    </div>
  );
}

export function MEmpty({ icon, title, text }: { icon?: ReactNode; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center">
      {icon && <div className="mb-2 text-slate-300">{icon}</div>}
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {text && <p className="mt-1 max-w-xs text-xs text-slate-500">{text}</p>}
    </div>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="animate-slide-up flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-[1.75rem] bg-white shadow-2xl">
        <div className="relative shrink-0 border-b border-slate-100 px-5 pb-3 pt-3">
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate text-base font-extrabold tracking-tight text-slate-900">{title}</h3>
              {subtitle && <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 active:scale-90"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">{children}</div>
      </div>
    </div>
  );
}
