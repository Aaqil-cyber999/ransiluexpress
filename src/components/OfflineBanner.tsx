import { useEffect, useState } from 'react';
import { WifiOff, Wifi, RefreshCw } from 'lucide-react';

export function OfflineBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      setShowReconnected(false);
    };
    const handleOnline = () => {
      setIsOnline(true);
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

  if (isOnline && !showReconnected) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed bottom-4 left-4 right-4 z-[60] mx-auto max-w-md animate-fade-in no-print"
    >
      {!isOnline ? (
        <div className="liquid-glass-dark flex items-center justify-between gap-3 rounded-2xl border border-amber-300/40 px-4 py-3 text-xs text-[#ecf0f1] shadow-2xl">
          <div className="flex items-start gap-2.5">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-[#FDE68A]" />
            <div>
              <p className="font-bold text-white">No internet connection</p>
              <p className="text-[11px] text-[#bdc3c7]">
                Showing saved routes &amp; schedules from mobile cache.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#ecf0f1] px-3 py-1.5 text-[11px] font-bold text-[#2c3e50] hover:bg-white"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-400/50 bg-[#2c3e50]/90 backdrop-blur-xl px-4 py-2.5 text-xs font-semibold text-emerald-300 shadow-xl">
          <Wifi className="h-4 w-4" />
          <span>Back online — live schedules restored</span>
        </div>
      )}
    </div>
  );
}
