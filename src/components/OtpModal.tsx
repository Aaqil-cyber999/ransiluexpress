import { useEffect, useRef } from 'react';
import { ShieldCheck, Smartphone, X } from 'lucide-react';

interface OtpModalProps {
  open: boolean;
  phone: string;
  code: string;
  onChangeCode: (next: string) => void;
  onVerify: (codeOverride?: string) => void;
  onResend: () => void;
  onClose: () => void;
  verifying?: boolean;
  verified?: boolean;
  sending?: boolean;
  cooldown?: number;
  error?: string | null;
  previewCode?: string | null;
  submitLabel?: string;
}

const LENGTH = 6;

export function OtpModal({
  open,
  phone,
  code,
  onChangeCode,
  onVerify,
  onResend,
  onClose,
  verifying = false,
  verified = false,
  sending = false,
  cooldown = 0,
  error = null,
  previewCode = null,
  submitLabel = 'Verify OTP',
}: OtpModalProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: LENGTH }, (_, i) => code[i] || '');

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      inputRefs.current[Math.min(code.length, LENGTH - 1)]?.focus({ preventScroll: true });
    }, 120);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const setDigit = (index: number, value: string) => {
    const clean = value.replace(/\D/g, '');
    if (!clean) {
      const next = digits.slice();
      next[index] = '';
      onChangeCode(next.join(''));
      return;
    }
    // Support pasting multiple digits at once
    if (clean.length > 1) {
      const next = digits.slice();
      for (let i = 0; i < clean.length && index + i < LENGTH; i++) {
        next[index + i] = clean[i];
      }
      const joined = next.join('').slice(0, LENGTH);
      onChangeCode(joined);
      const focusIdx = Math.min(index + clean.length, LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      if (joined.length === LENGTH && !verifying && !verified) {
        onVerify(joined);
      }
      return;
    }
    const next = digits.slice();
    next[index] = clean[0];
    const joined = next.join('');
    onChangeCode(joined);
    if (index < LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
    if (joined.length === LENGTH && !verifying && !verified) {
      onVerify(joined);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = digits.slice();
        next[index] = '';
        onChangeCode(next.join(''));
      } else if (index > 0) {
        inputRefs.current[index - 1]?.focus();
        const next = digits.slice();
        next[index - 1] = '';
        onChangeCode(next.join(''));
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, LENGTH);
    if (!pasted) return;
    e.preventDefault();
    onChangeCode(pasted);
    inputRefs.current[Math.min(pasted.length, LENGTH - 1)]?.focus();
    if (pasted.length === LENGTH && !verifying && !verified) {
      onVerify(pasted);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="otp-modal-title"
      className="fixed inset-0 z-[85] flex items-center justify-center overflow-y-auto bg-[#022B3A]/50 p-4 py-12 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        ref={cardRef}
        className="my-auto w-full max-w-xs rounded-3xl bg-white p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1F7A8C] to-[#022B3A] text-white shadow-sm">
              <Smartphone className="h-5 w-5" />
            </span>
            <div>
              <h2 id="otp-modal-title" className="font-display text-base font-extrabold text-[#022B3A]">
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

        {verified ? (
          <div className="flex flex-col items-center py-6 text-center animate-fade-in">
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50">
              <svg viewBox="0 0 56 56" className="h-20 w-20" fill="none">
                <circle
                  cx="28"
                  cy="28"
                  r="26"
                  stroke="#D1FAE5"
                  strokeWidth="3.5"
                />
                <circle
                  cx="28"
                  cy="28"
                  r="26"
                  stroke="#10B981"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  transform="rotate(-90 28 28)"
                  className="otp-circle-anim"
                />
                <path
                  d="M17 29.5L24.5 37L40 20.5"
                  stroke="#10B981"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="otp-check-anim"
                />
              </svg>
            </div>
            <h3 className="mt-4 font-display text-lg font-extrabold text-emerald-700">
              Verified!
            </h3>
            <p className="mt-1 text-xs font-medium text-slate-500">
              {phone} confirmed successfully.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-bold text-white shadow-sm"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Verified</span>
            </button>
          </div>
        ) : (
        <>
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

        <div className="mt-4 space-y-3.5">
          {/* 6 Individual OTP Digit Boxes */}
          <div className="grid grid-cols-6 gap-2" aria-label="6-digit OTP code">
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputRefs.current[i] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                maxLength={1}
                value={d}
                onChange={(e) => setDigit(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                onPaste={handlePaste}
                aria-label={`Digit ${i + 1}`}
                className={`h-12 w-full rounded-xl border-2 text-center font-mono text-lg font-extrabold text-[#022B3A] transition-all focus:outline-none ${
                  d
                    ? 'border-[#1F7A8C] bg-[#BFDBF7]/15 shadow-xs'
                    : 'border-[#BFDBF7] bg-slate-50 focus:border-[#1F7A8C] focus:bg-white'
                }`}
              />
            ))}
          </div>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={verifying || code.length !== LENGTH}
            onClick={() => onVerify(code)}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1F7A8C] to-[#0E5A6A] text-sm font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.99] disabled:opacity-45"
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
        </div>
        </>
        )}
      </div>
    </div>
  );
}
