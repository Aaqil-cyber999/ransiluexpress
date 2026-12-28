import { useEffect, useRef } from 'react';

/**
 * Public "Coming Soon" full-screen overlay featuring the trimmed 0–3s teaser video.
 * Flip COMING_SOON_ENABLED to `false` when ready to reveal the full website!
 */
export const COMING_SOON_ENABLED = true;

export function ComingSoonOverlay({ hidden = false }: { hidden?: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!COMING_SOON_ENABLED || hidden) return;
    const video = videoRef.current;
    if (!video) return;

    // Ensure muted property is explicitly set on the DOM node (fixes iOS Safari / Android autoplay)
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', 'true');

    const tryPlay = () => {
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    };

    tryPlay();
    video.addEventListener('loadeddata', tryPlay);
    video.addEventListener('canplay', tryPlay);
    window.addEventListener('touchstart', tryPlay, { passive: true, once: true });
    window.addEventListener('click', tryPlay, { once: true });

    return () => {
      video.removeEventListener('loadeddata', tryPlay);
      video.removeEventListener('canplay', tryPlay);
      window.removeEventListener('touchstart', tryPlay);
      window.removeEventListener('click', tryPlay);
    };
  }, [hidden]);

  if (!COMING_SOON_ENABLED || hidden) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ransilu Express Coming Soon"
      className="fixed inset-0 z-[150] flex flex-col items-center justify-center bg-black/42 px-4 py-6 backdrop-blur-[1.5px]"
    >
      <div className="relative flex w-full max-w-[380px] flex-col items-center">
        <div className="relative aspect-[9/16] max-h-[80vh] w-full overflow-hidden rounded-3xl border border-white/25 bg-black/35 shadow-[0_28px_80px_rgba(0,0,0,0.5)]">
          <video
            ref={videoRef}
            src={`${import.meta.env.BASE_URL}videos/coming-soon.mp4`}
            poster={`${import.meta.env.BASE_URL}videos/coming-soon-poster.webp`}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            className="h-full w-full object-cover"
          />
        </div>

        <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/45 px-4 py-1.5 backdrop-blur-md">
          <span className="h-2 w-2 rounded-full bg-[#FDE68A] animate-pulse" />
          <span className="text-xs font-extrabold uppercase tracking-[0.18em] text-white">
            ransiluexpress.lk · Coming Soon
          </span>
        </div>
      </div>
    </div>
  );
}
