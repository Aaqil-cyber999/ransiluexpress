import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ConfirmVariant = 'danger' | 'warning' | 'info';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: ConfirmVariant;
}

type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    const normalized: ConfirmOptions =
      typeof options === 'string' ? { message: options } : options;
    return new Promise<boolean>((resolve) => {
      setPending((prev) => {
        // Resolve any previously open dialog as cancelled
        prev?.resolve(false);
        return {
          title: normalized.title || (normalized.variant === 'info' ? 'Please confirm' : 'Are you sure?'),
          message: normalized.message,
          confirmText: normalized.confirmText || (normalized.variant === 'info' ? 'Confirm' : 'Yes, delete'),
          cancelText: normalized.cancelText || 'Cancel',
          variant: normalized.variant || 'danger',
          resolve,
        };
      });
    });
  }, []);

  const close = useCallback((result: boolean) => {
    setPending((prev) => {
      prev?.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending, close]);

  const variant = pending?.variant || 'danger';

  const iconWrapCls =
    variant === 'danger'
      ? 'bg-red-50 text-red-600 border-red-200'
      : variant === 'warning'
        ? 'bg-amber-50 text-amber-600 border-amber-200'
        : 'bg-[#E1E5F2] text-[#022B3A] border-[#BFDBF7]';

  const confirmBtnCls =
    variant === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : variant === 'warning'
        ? 'bg-amber-600 hover:bg-amber-700 text-white'
        : 'bg-[#022B3A] hover:bg-[#1F7A8C] text-white';

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-confirm-title"
        >
          <button
            type="button"
            aria-label="Close confirmation dialog"
            onClick={() => close(false)}
            className="absolute inset-0 bg-[#022B3A]/55 backdrop-blur-xs transition-opacity"
          />
          <div className="relative w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_24px_60px_rgba(2,43,58,0.28)] animate-fade-in">
            <button
              type="button"
              onClick={() => close(false)}
              aria-label="Cancel"
              className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-start gap-3.5 pr-6">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${iconWrapCls}`}
              >
                {variant === 'info' ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : variant === 'warning' ? (
                  <Info className="h-5 w-5" />
                ) : (
                  <AlertTriangle className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0">
                <h3
                  id="app-confirm-title"
                  className="font-display text-base font-extrabold text-[#022B3A]"
                >
                  {pending.title}
                </h3>
                <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600">
                  {pending.message}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => close(false)}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
              >
                {pending.cancelText}
              </button>
              <button
                type="button"
                onClick={() => close(true)}
                className={`inline-flex h-10 items-center justify-center rounded-xl px-4 text-xs font-bold shadow-sm transition active:scale-[0.98] ${confirmBtnCls}`}
              >
                {pending.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used inside <ConfirmProvider>');
  }
  return ctx;
}
