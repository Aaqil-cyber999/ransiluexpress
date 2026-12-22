import { useEffect, useState } from 'react';

const PRELOAD_IMAGES = [
  'https://hxksqjqopqjotttpsqrr.supabase.co/storage/v1/object/public/bus-media/hero/user-highway-bus-hd.jpg',
  'https://hxksqjqopqjotttpsqrr.supabase.co/storage/v1/object/public/bus-media/fleet/ransilu-coach.jpg',
  `${import.meta.env.BASE_URL}images/hero-bus.webp`,
];

export function AppSplashLoader() {
  const [progress, setProgress] = useState(5);
  const [dismissed, setDismissed] = useState(false);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let completed = 0;
    const total = PRELOAD_IMAGES.length + 2; // 3 images + fonts + window load

    const bump = () => {
      if (cancelled) return;
      completed += 1;
      const pct = Math.min(99, Math.round((completed / total) * 100));
      setProgress((prev) => Math.max(prev, pct));
    };

    // Wait for every image to download AND decode into GPU memory
    const imagePromises = PRELOAD_IMAGES.map(
      (src) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.decoding = 'sync';
          img.src = src;

          const finish = () => {
            if (typeof img.decode === 'function') {
              img.decode().catch(() => {}).finally(() => {
                bump();
                resolve();
              });
            } else {
              bump();
              resolve();
            }
          };

          if (img.complete && img.naturalWidth > 0) {
            finish();
          } else {
            img.onload = finish;
            img.onerror = () => {
              bump();
              resolve();
            };
          }
        })
    );

    const fontPromise =
      typeof document !== 'undefined' && document.fonts?.ready
        ? document.fonts.ready.then(bump).catch(bump)
        : Promise.resolve().then(bump);

    const windowLoadPromise = new Promise<void>((resolve) => {
      if (document.readyState === 'complete') {
        bump();
        resolve();
      } else {
        window.addEventListener(
          'load',
          () => {
            bump();
            resolve();
          },
          { once: true }
        );
      }
    });

    // Safety cap only for dead/stalled networks (12s)
    const safetyTimeout = new Promise<void>((resolve) => window.setTimeout(resolve, 12000));

    Promise.race([
      Promise.all([...imagePromises, fontPromise, windowLoadPromise]),
      safetyTimeout,
    ]).then(() => {
      if (cancelled) return;
      setProgress(100);
      window.setTimeout(() => {
        if (cancelled) return;
        setExiting(true);
        window.setTimeout(() => {
          if (!cancelled) setDismissed(true);
        }, 380);
      }, 220);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  if (dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Ransilu Express"
      className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-all duration-380 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 25% 20%, rgba(56, 189, 248, 0.18) 0%, transparent 45%), radial-gradient(circle at 75% 80%, rgba(253, 230, 138, 0.12) 0%, transparent 45%), linear-gradient(155deg, #0b1120 0%, #1e293b 50%, #0f172a 100%)',
      }}
    >
      <div className="w-full max-w-[260px] rounded-3xl border border-white/20 bg-white/10 backdrop-blur-2xl px-6 py-6 shadow-[0_20px_60px_rgba(0,0,0,0.45)] flex flex-col items-center text-center gap-4">
        {/* Progressive Logo Color-Fill Reveal */}
        <div className="relative rounded-2xl bg-white px-4 py-3 shadow-lg overflow-hidden">
          <img
            src={`${import.meta.env.BASE_URL}images/ransilu-logo.webp`}
            alt=""
            aria-hidden="true"
            className="h-12 w-auto object-contain opacity-20 grayscale select-none"
          />
          <img
            src={`${import.meta.env.BASE_URL}images/ransilu-logo.webp`}
            alt="Ransilu Express"
            className="absolute inset-0 m-auto h-12 w-auto object-contain transition-[clip-path] duration-300 ease-out"
            style={{ clipPath: `inset(0 ${100 - progress}% 0 0)` }}
          />
        </div>

        {/* Sleek Filling Track (no percentage numbers) */}
        <div className="w-full space-y-2">
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/15 ring-1 ring-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#EF4444] via-[#FDE68A] to-[#7DD3FC] transition-[width] duration-300 ease-out shadow-[0_0_12px_rgba(253,230,138,0.6)]"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-[11px] font-semibold tracking-wide text-sky-100/85">
            {progress < 40
              ? 'Preparing your journey…'
              : progress < 100
                ? 'Loading live seats…'
                : 'Ready to board'}
          </p>
        </div>
      </div>
    </div>
  );
}
