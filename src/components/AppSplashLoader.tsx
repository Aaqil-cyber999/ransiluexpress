import { useEffect, useRef, useState } from 'react';

const PRELOAD_IMAGES = [
  'https://hxksqjqopqjotttpsqrr.supabase.co/storage/v1/object/public/bus-media/hero/user-highway-bus-hd.jpg',
  'https://hxksqjqopqjotttpsqrr.supabase.co/storage/v1/object/public/bus-media/fleet/ransilu-coach.jpg',
  `${import.meta.env.BASE_URL}images/hero-bus.webp`,
];

export function AppSplashLoader() {
  const [progress, setProgress] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [exiting, setExiting] = useState(false);

  const targetRef = useRef(0);
  const currentRef = useRef(0);
  const assetsDoneRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let rafId = 0;
    let lastTime = performance.now();
    let completed = 0;
    const total = PRELOAD_IMAGES.length + 2; // 3 images + fonts + window load

    const bump = () => {
      if (cancelled) return;
      completed += 1;
      const pct = Math.min(96, Math.round((completed / total) * 96));
      if (pct > targetRef.current) {
        targetRef.current = pct;
      }
    };

    // Smooth continuous animation loop (never stops-and-jumps)
    const tick = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.06, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (assetsDoneRef.current) {
        // Glide smoothly to 100% once everything is ready
        currentRef.current += (100 - currentRef.current) * Math.min(1, dt * 6.5) + dt * 28;
        if (currentRef.current >= 99.6) {
          currentRef.current = 100;
          setProgress(100);
          window.setTimeout(() => {
            if (cancelled) return;
            setExiting(true);
            window.setTimeout(() => {
              if (!cancelled) setDismissed(true);
            }, 380);
          }, 160);
          return;
        }
      } else {
        // Gentle steady creep even while network requests are in flight
        const creepCeiling = Math.min(92, Math.max(targetRef.current + 12, 35));
        const speed = targetRef.current > currentRef.current ? 32 : 11;
        currentRef.current += Math.min(speed * dt, Math.max(0, creepCeiling - currentRef.current));
      }

      setProgress(currentRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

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
      assetsDoneRef.current = true;
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  if (dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Ransilu Express"
      className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-380 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 25% 20%, rgba(56, 189, 248, 0.18) 0%, transparent 45%), radial-gradient(circle at 75% 80%, rgba(253, 230, 138, 0.12) 0%, transparent 45%), linear-gradient(155deg, #0b1120 0%, #1e293b 50%, #0f172a 100%)',
      }}
    >
      {/* Pure, continuous logo color-fill reveal (no bar underneath) */}
      <div className="relative rounded-2xl bg-white px-5 py-4 shadow-[0_22px_60px_rgba(0,0,0,0.45)] overflow-hidden">
        <img
          src={`${import.meta.env.BASE_URL}images/ransilu-logo.webp`}
          alt=""
          aria-hidden="true"
          className="h-14 sm:h-16 w-auto object-contain opacity-15 grayscale select-none"
        />
        <img
          src={`${import.meta.env.BASE_URL}images/ransilu-logo.webp`}
          alt="Ransilu Express"
          className="absolute inset-0 m-auto h-14 sm:h-16 w-auto object-contain will-change-[clip-path]"
          style={{ clipPath: `inset(0 ${Math.max(0, 100 - progress)}% 0 0)` }}
        />
      </div>
    </div>
  );
}
