/**
 * Public "Coming Soon" full-screen overlay featuring the trimmed 0–3s teaser video.
 * Flip COMING_SOON_ENABLED to `false` when ready to reveal the full website!
 */
export const COMING_SOON_ENABLED = true;

export function ComingSoonOverlay({ hidden = false }: { hidden?: boolean }) {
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
            src={`${import.meta.env.BASE_URL}videos/coming-soon.mp4`}
            poster={`${import.meta.env.BASE_URL}videos/coming-soon-poster.webp`}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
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
