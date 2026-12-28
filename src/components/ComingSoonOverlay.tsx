import { useEffect, useRef, useState } from 'react';

/**
 * Public "Coming Soon" full-screen overlay featuring the trimmed 0–3s teaser video.
 * Flip COMING_SOON_ENABLED to `false` when ready to reveal the full website!
 */
export const COMING_SOON_ENABLED = true;

export function ComingSoonOverlay({ hidden = false }: { hidden?: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);

  // Lock page scroll & prevent mobile bounce so overlay stays strictly fixed
  useEffect(() => {
    if (!COMING_SOON_ENABLED || hidden) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPosition = body.style.position;
    const prevBodyWidth = body.style.width;
    const prevBodyHeight = body.style.height;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.width = '100%';
    body.style.height = '100%';
    body.style.overscrollBehavior = 'none';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.position = prevBodyPosition;
      body.style.width = prevBodyWidth;
      body.style.height = prevBodyHeight;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [hidden]);

  useEffect(() => {
    if (!COMING_SOON_ENABLED || hidden) return;
    const video = videoRef.current;
    if (!video) return;

    // Ensure muted property is explicitly set on the DOM node (fixes iOS Safari / Android autoplay)
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.controls = false;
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
      className="fixed inset-0 z-[150] flex h-[100dvh] w-screen touch-none flex-col items-center justify-center overflow-hidden overscroll-none bg-black/55 px-4 py-6 backdrop-blur-[4px]"
    >
      <div className="relative flex w-full max-w-[380px] flex-col items-center">
        <div className="relative aspect-[9/16] max-h-[80dvh] w-full overflow-hidden rounded-3xl">
          {/* Instant WebP frame shown immediately while video buffers */}
          <img
            src={`${import.meta.env.BASE_URL}videos/coming-soon-poster.webp`}
            alt="Ransilu Express Coming Soon"
            draggable={false}
            className={`pointer-events-none absolute inset-0 h-full w-full select-none object-cover mix-blend-screen transition-opacity duration-500 ${
              videoPlaying ? 'opacity-0' : 'opacity-100'
            }`}
          />

          {/* Compressed 0–3s video fades in seamlessly as soon as it starts playing */}
          <video
            ref={videoRef}
            src={`${import.meta.env.BASE_URL}videos/coming-soon.mp4`}
            autoPlay
            loop
            muted
            playsInline
            controls={false}
            preload="auto"
            disablePictureInPicture
            onTimeUpdate={(e) => {
              if (!videoPlaying && e.currentTarget.currentTime > 0.02) {
                setVideoPlaying(true);
              }
            }}
            onEnded={() => setVideoPlaying(false)}
            style={{ visibility: videoPlaying ? 'visible' : 'hidden' }}
            className={`coming-soon-video pointer-events-none relative h-full w-full select-none object-cover mix-blend-screen transition-opacity duration-300 ${
              videoPlaying ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </div>

        <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/30 bg-black/35 px-4 py-1.5 backdrop-blur-md">
          <span className="h-2 w-2 rounded-full bg-[#FDE68A] animate-pulse" />
          <span className="text-xs font-extrabold uppercase tracking-[0.18em] text-white drop-shadow">
            ransiluexpress.lk · Coming Soon
          </span>
        </div>
      </div>
    </div>
  );
}
