import { useEffect, useState } from 'react';
import { Bus, ArrowRight } from 'lucide-react';

const PRELOAD_IMAGES = [
  'https://hxksqjqopqjotttpsqrr.supabase.co/storage/v1/object/public/bus-media/hero/user-highway-bus-hd.jpg',
  'https://hxksqjqopqjotttpsqrr.supabase.co/storage/v1/object/public/bus-media/fleet/ransilu-coach.jpg',
  `${import.meta.env.BASE_URL}images/hero-bus.jpg`,
];

export function AppSplashLoader() {
  const [progress, setProgress] = useState(8);
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [exiting, setExiting] = useState(false);

  const dismiss = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => setDismissed(true), 420);
  };

  useEffect(() => {
    let cancelled = false;
    let completed = 0;
    const total = PRELOAD_IMAGES.length + 1; // images + fonts

    const bump = () => {
      if (cancelled) return;
      completed += 1;
      const pct = Math.min(98, Math.round((completed / total) * 90) + 8);
      setProgress((prev) => Math.max(prev, pct));
    };

    // Smooth incremental animation so progress feels alive while fetching
    const ticker = window.setInterval(() => {
      setProgress((prev) => (prev < 88 ? prev + 2 : prev));
    }, 80);

    const imagePromises = PRELOAD_IMAGES.map(
      (src) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            bump();
            resolve();
          };
          img.onerror = () => {
            bump();
            resolve();
          };
          img.src = src;
        })
    );

    const fontPromise =
      typeof document !== 'undefined' && document.fonts?.ready
        ? document.fonts.ready.then(bump).catch(bump)
        : Promise.resolve().then(bump);

    const safetyTimeout = new Promise<void>((resolve) => window.setTimeout(resolve, 3500));

    Promise.race([Promise.all([...imagePromises, fontPromise]), safetyTimeout]).then(() => {
      if (cancelled) return;
      window.clearInterval(ticker);
      setProgress(100);
      setReady(true);
      // Auto-enter smoothly after showing 100% briefly
      window.setTimeout(dismiss, 450);
    });

    return () => {
      cancelled = true;
      window.clearInterval(ticker);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (dismissed) return null;

  const statusLabel =
    progress < 35
      ? 'Starting engine…'
      : progress < 70
        ? 'Loading scenic routes & coaches…'
        : progress < 100
          ? 'Preparing live seat maps…'
          : 'Ready to board!';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Ransilu Express"
      className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-all duration-400 ${
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 20% 20%, rgba(56, 189, 248, 0.22) 0%, transparent 45%), radial-gradient(circle at 80% 80%, rgba(253, 230, 138, 0.16) 0%, transparent 45%), linear-gradient(155deg, #0b1120 0%, #1e293b 50%, #0f172a 100%)',
      }}
    >
      <div className="w-full max-w-sm rounded-3xl border border-white/25 bg-white/10 backdrop-blur-2xl p-7 shadow-[0_24px_70px_rgba(0,0,0,0.5),inset_0_1.5px_0_rgba(255,255,255,0.35),inset_0_-1.5px_0_rgba(255,255,255,0.18)] text-center space-y-6">
        {/* Brand Emblem */}
        <div>
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ecf0f1] to-[#bdc3c7] text-[#2c3e50] shadow-lg">
            <Bus className="h-6 w-6" />
          </span>
          <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-white">
            Ransilu Express
          </h1>
          <p className="mt-0.5 text-[11px] font-bold uppercase tracking-[0.22em] text-[#7DD3FC]">
            Sri Lanka Intercity
          </p>
        </div>

        {/* Driving Coach Progress Track */}
        <div className="space-y-2.5">
          <div className="relative h-8 w-full">
            <div
              className="absolute bottom-1 -translate-x-1/2 transition-all duration-150 ease-out"
              style={{ left: `${Math.min(92, Math.max(8, progress))}%` }}
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FDE68A] text-[#0f172a] shadow-[0_0_16px_rgba(253,230,138,0.55)]">
                <Bus className="h-4 w-4" />
              </div>
            </div>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-white/15 border border-white/20">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#7DD3FC] via-[#ecf0f1] to-[#FDE68A] transition-all duration-150 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-[#cbd5e1]">{statusLabel}</span>
            <span className="font-mono text-[#FDE68A]">{progress}%</span>
          </div>
        </div>

        {/* Interactive Enter / Skip Button */}
        <button
          type="button"
          onClick={dismiss}
          className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border text-sm font-bold transition-all ${
            ready
              ? 'border-white bg-[#ecf0f1] text-[#0f172a] shadow-lg hover:bg-white'
              : 'border-white/35 bg-white/10 text-white hover:bg-white/20'
          }`}
        >
          <span>{ready ? 'Board Now' : 'Skip Loader'}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
