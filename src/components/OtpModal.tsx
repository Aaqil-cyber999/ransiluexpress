import { useEffect, useRef } from 'react';
import { ShieldCheck, Smartphone, X } from 'lucide-react';

interface OtpModalProps {
  open: boolean;
  phone: string;
  code: string;
  onChangeCode: (next: string) => void;
  onVerify: () => void;
  onResend: () => void;
  onClose: () => void;
  verifying?: boolean;
  sending?: boolean;
  cooldown?: number;
  error?: string | null;
  previewCode?: string | null;
  submitLabel?: string;
}

export function OtpModal({
  open,
  phone,
  code,
  onChangeCode,
  onVerify,
  onResend,
  onClose,
  verifying = false,
  sending = false,
  cooldown = 0,
  error = null,
  previewCode = null,
  submitLabel = 'Verify OTP',
}: OtpModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="otp-modal-title"
      className="fixed inset-0 z-[85] flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs rounded-3xl bg-white p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#0F172A] text-[#FDE68A]">
              <Smartphone className="h-5 w-5" />
            </span>
            <div>
              <h2 id="otp-modal-title" className="font-display text-base font-extrabold text-[#0F172A]">
                Enter OTP Code
              </h2>
              <p className="text-[11px] font-medium text-slate-500">Sent to {phone}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close OTP dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {previewCode && (
          <div className="mt-3.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
              Preview OTP (Test Mode)
            </p>
            <p className="mt-0.5 font-mono text-lg font-extrabold tracking-[0.25em] text-amber-950">
              {previewCode}
            </p>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 6 && !verifying) onVerify();
          }}
          className="mt-4 space-y-3"
        >
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => onChangeCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••••"
            className="h-12 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-center font-mono text-xl font-extrabold tracking-[0.4em] text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
          />

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={verifying || code.length !== 6}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] text-sm font-bold text-[#FDE68A] shadow-sm transition hover:bg-[#1E3A5F] active:scale-[0.99] disabled:opacity-45"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{verifying ? 'Verifying…' : submitLabel}</span>
          </button>

          <div className="flex items-center justify-between pt-1 text-[11px]">
            <span className="text-slate-500">Didn&apos;t receive it?</span>
            <button
              type="button"
              disabled={sending || cooldown > 0}
              onClick={onResend}
              className="font-bold text-[#1F7A8C] hover:underline disabled:text-slate-400 disabled:no-underline"
            >
              {sending ? 'Sending…' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
