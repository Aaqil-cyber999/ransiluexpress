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
      <div className="w-full max-w-[230px] rounded-2xl border border-white/20 bg-white/10 backdrop-blur-2xl px-5 py-5 shadow-[0_18px_50px_rgba(0,0,0,0.45)] flex flex-col items-center text-center gap-3.5">
        <div className="rounded-xl bg-white px-3 py-2 shadow-md">
          <img
            src={`${import.meta.env.BASE_URL}images/ransilu-logo.webp`}
            alt="Ransilu Express"
            className="h-10 w-auto object-contain"
          />
        </div>

        <p className="font-display text-sm font-extrabold tracking-tight text-white">
          Ransilu Express
        </p>

        {/* Centered Compact Progress Bar */}
        <div className="w-full space-y-1.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#7DD3FC] via-white to-[#FDE68A] transition-all duration-200 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="font-mono text-[11px] font-bold text-[#FDE68A]">
            {progress < 100 ? `Loading ${progress}%` : 'Ready'}
          </p>
        </div>
      </div>
    </div>
  );
}
