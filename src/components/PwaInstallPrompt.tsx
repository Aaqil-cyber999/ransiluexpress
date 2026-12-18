import { useEffect, useState } from 'react';
import { Download, Smartphone, Share, PlusSquare, MoreVertical, X, ArrowLeft, CheckCircle2 } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'ransilu_pwa_prompt_dismissed_v1';

export function PwaInstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [platformView, setPlatformView] = useState<'choose' | 'android' | 'iphone'>('choose');
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setVisible(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    let timer: number | undefined;
    try {
      if (!localStorage.getItem(DISMISS_KEY)) {
        // Show gracefully after splash loader clears
        timer = window.setTimeout(() => setVisible(true), 2800);
      }
    } catch {
      timer = window.setTimeout(() => setVisible(true), 2800);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const handleClose = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleAndroidClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') {
        handleClose();
        return;
      }
    }
    setPlatformView('android');
  };

  if (!visible || installed) return null;

  return (
    <div
      role="dialog"
      aria-label="Install Ransilu Express App"
      className="fixed bottom-4 left-3 right-3 z-50 mx-auto max-w-sm animate-fade-in no-print"
    >
      <div className="rounded-3xl bg-[#0f172a] border border-slate-700 p-4 sm:p-5 text-[#ecf0f1] shadow-[0_24px_60px_rgba(0,0,0,0.5)]">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {platformView !== 'choose' ? (
              <button
                type="button"
                aria-label="Back"
                onClick={() => setPlatformView('choose')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white hover:bg-white/20"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ecf0f1] text-[#2c3e50]">
                <Download className="h-4 w-4" />
              </div>
            )}
            <div>
              <h3 className="font-display text-sm font-extrabold text-white">
                {platformView === 'choose'
                  ? 'Install Ransilu Express App'
                  : platformView === 'android'
                    ? 'Install on Android'
                    : 'Install on iPhone'}
              </h3>
              <p className="text-[11px] text-[#bdc3c7]">
                {platformView === 'choose'
                  ? 'Faster bookings & offline schedules'
                  : 'Follow these quick steps'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close install prompt"
            onClick={handleClose}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {platformView === 'choose' && (
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleAndroidClick}
              className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-emerald-400/50 bg-emerald-500/20 py-3 text-white hover:bg-emerald-500/35 transition-all"
            >
              <Smartphone className="h-5 w-5 text-emerald-300" />
              <span className="text-xs font-extrabold">Install Android</span>
            </button>
            <button
              type="button"
              onClick={() => setPlatformView('iphone')}
              className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-sky-300/50 bg-sky-500/20 py-3 text-white hover:bg-sky-500/35 transition-all"
            >
              <Share className="h-5 w-5 text-[#7DD3FC]" />
              <span className="text-xs font-extrabold">Install iPhone</span>
            </button>
          </div>
        )}

        {platformView === 'android' && (
          <ol className="mt-4 space-y-2.5 text-xs text-[#ecf0f1]">
            <li className="flex items-start gap-2.5 rounded-xl bg-white/10 p-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FDE68A] text-[10px] font-extrabold text-[#0f172a]">1</span>
              <span>
                Open this site in <strong>Google Chrome</strong> and tap the{' '}
                <MoreVertical className="inline h-3.5 w-3.5 text-[#FDE68A]" /> <strong>Menu</strong> (top right).
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl bg-white/10 p-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FDE68A] text-[10px] font-extrabold text-[#0f172a]">2</span>
              <span>
                Tap <strong>&ldquo;Install app&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl bg-white/10 p-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FDE68A] text-[10px] font-extrabold text-[#0f172a]">3</span>
              <span>
                Tap <strong>Install</strong> <CheckCircle2 className="inline h-3.5 w-3.5 text-emerald-300" /> to add it to your phone.
              </span>
            </li>
          </ol>
        )}

        {platformView === 'iphone' && (
          <ol className="mt-4 space-y-2.5 text-xs text-[#ecf0f1]">
            <li className="flex items-start gap-2.5 rounded-xl bg-white/10 p-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7DD3FC] text-[10px] font-extrabold text-[#0f172a]">1</span>
              <span>
                Open in <strong>Safari</strong> and tap the{' '}
                <Share className="inline h-3.5 w-3.5 text-[#7DD3FC]" /> <strong>Share</strong> button at the bottom.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl bg-white/10 p-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7DD3FC] text-[10px] font-extrabold text-[#0f172a]">2</span>
              <span>
                Scroll down and tap <PlusSquare className="inline h-3.5 w-3.5 text-[#7DD3FC]" />{' '}
                <strong>&ldquo;Add to Home Screen&rdquo;</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl bg-white/10 p-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7DD3FC] text-[10px] font-extrabold text-[#0f172a]">3</span>
              <span>
                Tap <strong>&ldquo;Add&rdquo;</strong> (top right) <CheckCircle2 className="inline h-3.5 w-3.5 text-emerald-300" /> to finish.
              </span>
            </li>
          </ol>
        )}

        {platformView !== 'choose' && (
          <button
            type="button"
            onClick={handleClose}
            className="mt-3 w-full rounded-xl bg-[#ecf0f1] py-2 text-xs font-extrabold text-[#0f172a] hover:bg-white"
          >
            Got it
          </button>
        )}
      </div>
    </div>
  );
}
