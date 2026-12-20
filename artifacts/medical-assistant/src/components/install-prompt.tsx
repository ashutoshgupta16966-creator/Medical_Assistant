import {
  Download,
  HeartPulse,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function checkStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
    nav.standalone === true
  );
}

function checkIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isWebkit = /WebKit/i.test(ua);
  const isNonSafariIos = /CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua);
  return isIos && isWebkit && !isNonSafariIos;
}

export function InstallPromptButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => checkStandalone());
  const [isIosSafari, setIsIosSafari] = useState<boolean>(() => checkIosSafari());
  const [installDialogOpen, setInstallDialogOpen] = useState(false);

  useEffect(() => {
    setIsStandalone(checkStandalone());
    setIsIosSafari(checkIosSafari());

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setInstallDialogOpen(false);
    };

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      if (checkStandalone()) {
        setIsStandalone(true);
        setDeferredPrompt(null);
        setInstallDialogOpen(false);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery?.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery?.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  useEffect(() => {
    if (!installDialogOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setInstallDialogOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [installDialogOpen]);

  if (isStandalone || (!deferredPrompt && !isIosSafari)) {
    return null;
  }

  const handleFloatingButtonClick = () => {
    setInstallDialogOpen(true);
  };

  const handleNativeInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setInstallDialogOpen(false);
    if (choice.outcome === 'accepted') {
      setIsStandalone(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleFloatingButtonClick}
        aria-label="Install app"
        title="Install app"
        data-testid="button-install-app"
        className="focus-ring fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#0b7266]/20 bg-[#075e54] text-[#dff7ef] shadow-[0_10px_28px_rgba(7,94,84,0.28)] transition-all hover:scale-[1.03] hover:bg-[#097266] active:scale-95 dark:border-[#2b6258] dark:bg-[#0c6b60] dark:text-[#e6faf4] dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)] dark:hover:bg-[#0f7d70] sm:bottom-6 sm:right-6"
      >
        <Smartphone size={21} strokeWidth={2} aria-hidden="true" />
      </button>

      {installDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          data-testid="dialog-install-app"
          onClick={() => setInstallDialogOpen(false)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-3xl border border-white/60 bg-white text-slate-900 shadow-[0_24px_64px_rgba(79,70,229,0.28)] dark:border-slate-700/70 dark:bg-[#171d24] dark:text-slate-100"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Vibrant multi-colour gradient header */}
            <div className="relative overflow-hidden bg-gradient-to-br from-cyan-500 via-indigo-500 to-fuchsia-500 px-5 pb-6 pt-5 text-white">
              <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-amber-300/35 blur-2xl" />
              <div className="pointer-events-none absolute -bottom-10 -left-8 h-28 w-28 rounded-full bg-emerald-300/30 blur-2xl" />

              <div className="relative flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/95 shadow-lg ring-2 ring-white/40">
                    <HeartPulse size={24} className="text-rose-500" strokeWidth={2.3} aria-hidden="true" />
                  </span>
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-xs">
                      <Sparkles size={10} aria-hidden="true" />
                      Install App
                    </span>
                    <h2 id="pwa-install-title" className="font-display mt-1 text-lg font-extrabold leading-tight">
                      Medical Assistant
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInstallDialogOpen(false)}
                  aria-label="Close install dialog"
                  className="focus-ring rounded-xl bg-white/20 p-1.5 text-white transition-colors hover:bg-white/30"
                >
                  <X size={16} />
                </button>
              </div>
              <p className="relative mt-2.5 text-xs font-medium text-white/90">
                Keep instant medicine scan &amp; health guidance right on your home screen.
              </p>
            </div>

            {/* Colourful feature highlights + action area */}
            <div className="space-y-3 p-5">
              <div className="grid grid-cols-1 gap-2">
                <div className="flex items-center gap-3 rounded-2xl border border-sky-200/80 bg-sky-50/90 px-3 py-2.5 dark:border-sky-800/60 dark:bg-sky-950/40">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-xs">
                    <Zap size={15} aria-hidden="true" />
                  </span>
                  <span className="text-xs font-semibold text-sky-950 dark:text-sky-100">
                    Fast 1-tap launch in fullscreen mode
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-2xl border border-violet-200/80 bg-violet-50/90 px-3 py-2.5 dark:border-violet-800/60 dark:bg-violet-950/40">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-xs">
                    <Sparkles size={15} aria-hidden="true" />
                  </span>
                  <span className="text-xs font-semibold text-violet-950 dark:text-violet-100">
                    Medicine scanner &amp; bilingual Health Chat
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/90 px-3 py-2.5 dark:border-amber-800/60 dark:bg-amber-950/40">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-rose-500 text-white shadow-xs">
                    <ShieldCheck size={15} aria-hidden="true" />
                  </span>
                  <span className="text-xs font-semibold text-amber-950 dark:text-amber-100">
                    Lightweight &amp; always up to date
                  </span>
                </div>
              </div>

              {deferredPrompt ? (
                <div className="pt-1.5 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleNativeInstall}
                    data-testid="button-confirm-install"
                    className="focus-ring flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-pink-500 px-4 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-500/25 transition-all hover:brightness-110 active:scale-[0.98]"
                  >
                    <Download size={16} aria-hidden="true" />
                    Download &amp; Install App
                  </button>
                  <button
                    type="button"
                    onClick={() => setInstallDialogOpen(false)}
                    className="focus-ring w-full rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    Maybe later
                  </button>
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-sky-50 via-indigo-50 to-pink-50 p-3.5 dark:border-indigo-800/60 dark:from-sky-950/40 dark:via-indigo-950/40 dark:to-pink-950/35">
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-900 dark:text-indigo-200">
                      <Share size={15} className="shrink-0 text-sky-500" aria-hidden="true" />
                      <span>Tap Share, then Add to Home Screen</span>
                      <PlusSquare size={15} className="ml-auto shrink-0 text-pink-500" aria-hidden="true" />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInstallDialogOpen(false)}
                    className="focus-ring w-full rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-pink-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 transition-all hover:brightness-110 active:scale-[0.98]"
                  >
                    Got it
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
