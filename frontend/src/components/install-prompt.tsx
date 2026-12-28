import {
  Download,
  HeartPulse,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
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
        onClick={() => setInstallDialogOpen(true)}
        aria-label="Install app"
        title="Install app"
        data-testid="button-install-app"
        className="focus-ring fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-ink)] shadow-lg transition-transform hover:bg-[var(--brand-hover)] active:scale-95 sm:bottom-6 sm:right-6"
      >
        <Smartphone size={21} strokeWidth={2} aria-hidden="true" />
      </button>

      {installDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          data-testid="dialog-install-app"
          onClick={() => setInstallDialogOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-[20px] border border-[var(--line)] bg-[var(--surface-card)] p-6 text-[var(--ink)] shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)] text-[var(--brand-ink)]"
                  aria-hidden="true"
                >
                  <HeartPulse size={22} strokeWidth={2.2} />
                </span>
                <div>
                  <h2 id="pwa-install-title" className="font-display text-lg font-bold text-[var(--ink)]">
                    Install Medical Assistant
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    One tap from your home screen
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInstallDialogOpen(false)}
                aria-label="Close install dialog"
                className="focus-ring flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 space-y-2.5">
              <div className="flex items-center gap-3 rounded-[14px] border border-[var(--line)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
                <Zap size={16} className="shrink-0 text-[var(--brand)]" aria-hidden="true" />
                <span className="text-sm font-medium text-[var(--ink)]">
                  Opens fullscreen in one tap
                </span>
              </div>
              <div className="flex items-center gap-3 rounded-[14px] border border-[var(--line)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
                <ShieldCheck size={16} className="shrink-0 text-[var(--brand)]" aria-hidden="true" />
                <span className="text-sm font-medium text-[var(--ink)]">
                  Medicine scan &amp; bilingual Health Chat
                </span>
              </div>
            </div>

            {deferredPrompt ? (
              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleNativeInstall}
                  data-testid="button-confirm-install"
                  className="focus-ring flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-3 text-sm font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-hover)]"
                >
                  <Download size={17} aria-hidden="true" />
                  Install app
                </button>
                <button
                  type="button"
                  onClick={() => setInstallDialogOpen(false)}
                  className="focus-ring min-h-[40px] w-full rounded-xl px-3 py-2 text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                >
                  Not now
                </button>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <div className="flex items-center gap-2.5 rounded-[14px] border border-[var(--line)] bg-[var(--brand-soft)] p-3.5 text-sm font-medium text-[var(--brand-soft-ink)]">
                  <Share size={16} className="shrink-0" aria-hidden="true" />
                  <span>Tap Share, then Add to Home Screen</span>
                  <PlusSquare size={16} className="ml-auto shrink-0" aria-hidden="true" />
                </div>
                <button
                  type="button"
                  onClick={() => setInstallDialogOpen(false)}
                  className="focus-ring min-h-[44px] w-full rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-hover)]"
                >
                  Got it
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
