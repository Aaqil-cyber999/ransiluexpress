import { useEffect, useState } from 'react';
import { WifiOff, Wifi, RefreshCw } from 'lucide-react';

export function OfflineBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [dismissed, setDismissed] = useState(false);
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      setDismissed(false);
      setShowReconnected(false);
    };
    const handleOnline = () => {
      setIsOnline(true);
      setDismissed(false);
      setShowReconnected(true);
      window.setTimeout(() => setShowReconnected(false), 3200);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const handleRetry = () => {
    if (navigator.onLine) {
      setIsOnline(true);
      window.location.reload();
    } else {
      setDismissed(false);
    }
  };

  if (isOnline && showReconnected) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 left-4 right-4 z-[90] mx-auto max-w-sm animate-fade-in no-print"
      >
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-400/50 bg-[#0F172A]/95 px-4 py-2.5 text-xs font-semibold text-emerald-300 shadow-xl backdrop-blur-xl">
          <Wifi className="h-4 w-4" />
          <span>Back online — live schedules restored</span>
        </div>
      </div>
    );
  }

  if (isOnline || dismissed) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="offline-title"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-sm animate-fade-in no-print"
    >
      <div className="w-full max-w-xs rounded-3xl bg-white p-6 text-center shadow-2xl">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <WifiOff className="h-7 w-7" />
        </span>
        <h2 id="offline-title" className="mt-4 font-display text-lg font-extrabold text-[#0F172A]">
          Check your internet connection
        </h2>
        <p className="mt-1.5 text-xs font-medium leading-relaxed text-slate-600">
          You appear to be offline. Please check your Wi-Fi or mobile data and try again to load live
          seats and bookings.
        </p>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-[#FDE68A] transition hover:bg-[#1E3A5F] active:scale-95"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
