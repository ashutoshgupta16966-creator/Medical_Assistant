import { Share, Smartphone, X } from 'lucide-react';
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
  const [iosDialogOpen, setIosDialogOpen] = useState(false);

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
      setIosDialogOpen(false);
    };

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      if (checkStandalone()) {
        setIsStandalone(true);
        setDeferredPrompt(null);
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

  if (isStandalone || (!deferredPrompt && !isIosSafari)) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') {
        setIsStandalone(true);
      }
      return;
    }

    if (isIosSafari) {
      setIosDialogOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        aria-label="Install app"
        title="Install app"
        data-testid="button-install-app"
        className="focus-ring fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#0b7266]/20 bg-[#075e54] text-[#dff7ef] shadow-[0_10px_28px_rgba(7,94,84,0.28)] transition-all hover:scale-[1.03] hover:bg-[#097266] active:scale-95 dark:border-[#2b6258] dark:bg-[#0c6b60] dark:text-[#e6faf4] dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)] dark:hover:bg-[#0f7d70] sm:bottom-6 sm:right-6"
      >
        <Smartphone size={21} strokeWidth={2} aria-hidden="true" />
      </button>

      {iosDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          data-testid="dialog-ios-install"
          onClick={() => setIosDialogOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl border border-[#cfe3dc] bg-white p-5 text-[#173d37] shadow-xl dark:border-[#273942] dark:bg-[#192328] dark:text-[#e5edf0]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e1f3ed] text-[#075e54] dark:bg-[#14362f] dark:text-[#38c8a8]">
                  <Share size={18} aria-hidden="true" />
                </span>
                <h2 id="ios-install-title" className="font-display text-sm font-extrabold">
                  Install app
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIosDialogOpen(false)}
                aria-label="Close install instructions"
                className="focus-ring rounded-lg p-1 text-[#607a74] hover:bg-[#eef9fb] dark:text-[#9bb2b9] dark:hover:bg-[#202d33]"
              >
                <X size={16} />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#4f6d67] dark:text-[#b2c7c2]">
              Tap Share, then Add to Home Screen.
            </p>
            <button
              type="button"
              onClick={() => setIosDialogOpen(false)}
              className="focus-ring mt-4 w-full rounded-xl bg-[#075e54] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#097266] dark:bg-[#0c6b60] dark:hover:bg-[#0f7d70]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
