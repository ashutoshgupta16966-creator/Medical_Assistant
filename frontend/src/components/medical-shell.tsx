import {
  Accessibility,
  Activity,
  ClipboardList,
  HeartPulse,
  History,
  MessageCircle,
  Moon,
  PhoneCall,
  QrCode,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { QRCodeSVG } from 'qrcode.react';
import { useHealthCheck } from '@workspace/api-client-react';
import { useTheme } from '@/hooks/use-theme';
import { InstallPromptButton } from '@/components/install-prompt';

interface MedicalShellProps {
  children: React.ReactNode;
}

const QR_FOOTER_URL = 'https://medical-assistant-lfky.onrender.com';

export function MedicalShell({ children }: MedicalShellProps) {
  const [location] = useLocation();
  const [largeText, setLargeText] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const { toggleTheme, isDark } = useTheme();
  const health = useHealthCheck();
  const serviceReady = health.data?.status === 'ok' || health.data?.status === 'healthy';
  const qrUrl =
    typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null'
      ? window.location.origin
      : '/';

  useEffect(() => {
    if (!qrModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setQrModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [qrModalOpen]);

  return (
    <div
      className={`min-h-[100dvh] bg-[#F2F9F8] text-foreground transition-colors duration-200 dark:bg-[#09191C] dark:text-[#EAF6F6] ${largeText ? 'large-text' : ''}`}
      data-text-size={largeText ? 'large' : 'normal'}
    >
      <header className="sticky top-0 z-30 border-b border-[#D2E8E4] bg-white/95 backdrop-blur-md transition-colors duration-200 dark:border-[#1F4248] dark:bg-[#0C2125]/95">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-2 px-3 py-2.5 md:h-[72px] md:flex-row md:items-center md:justify-between md:px-6 md:py-0 lg:px-10">
          <div className="flex items-center justify-between gap-2">
            <Link href="/" className="focus-ring group flex min-w-0 items-center gap-2.5 rounded-lg sm:gap-3" data-testid="link-brand">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[13px] bg-gradient-to-br from-[#0D9488] to-[#06B6D4] text-white shadow-[0_8px_20px_rgba(13,148,136,0.22)] transition-transform duration-200 group-hover:-rotate-3 sm:h-10 sm:w-10">
                <HeartPulse size={20} strokeWidth={2.2} />
              </span>
              <span className="min-w-0">
                <span className="font-display block whitespace-nowrap text-[15px] font-extrabold tracking-[-.03em] text-[#113A36] dark:text-[#ECF9F9] sm:text-[17px]">
                  Medical Assistant
                </span>
                <span className="hidden text-[10px] font-semibold uppercase tracking-[.16em] text-[#5B7D78] dark:text-[#90B8BD] sm:block">
                  A clearer next step
                </span>
              </span>
            </Link>

            <div
              className="flex items-center gap-1.5 rounded-full border border-[#D2E8E4] bg-[#F2F9F8] px-2.5 py-1 text-[10px] font-semibold text-[#3C6865] dark:border-[#1F4248] dark:bg-[#102A2E] dark:text-[#A6C8CC] md:hidden"
              aria-hidden="true"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  health.isLoading
                    ? 'soft-pulse bg-[#d2a748]'
                    : serviceReady
                    ? 'bg-[#10B981]'
                    : 'bg-[#d97706]'
                }`}
              />
              {health.isLoading ? 'Checking' : serviceReady ? 'Ready' : 'Offline'}
            </div>
          </div>

          <div className="grid w-full grid-cols-5 gap-1.5 md:flex md:w-auto md:items-center md:gap-2">
            {/* 1. Accessibility / Large Text Toggle */}
            <button
              type="button"
              onClick={() => setLargeText((current) => !current)}
              className={`focus-ring flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-center transition-all md:min-h-0 md:flex-row md:gap-1.5 md:rounded-full md:px-3 md:py-2 ${
                largeText
                  ? 'border-[#0D9488] bg-gradient-to-r from-[#0D9488] to-[#06B6D4] text-white shadow-sm dark:border-[#22D3EE]'
                  : 'border-[#D2E8E4] bg-[#F2F9F8] text-[#355E5B] hover:bg-[#E4F3F1] dark:border-[#1F4248] dark:bg-[#102A2E] dark:text-[#C4E2E5] dark:hover:bg-[#15373C]'
              }`}
              aria-pressed={largeText}
              data-state={largeText ? 'on' : 'off'}
              aria-label={largeText ? 'Use normal text' : 'Use large text'}
              title="Accessibility: Toggle Large Text"
              data-testid="button-toggle-text-size"
            >
              <Accessibility size={15} className="shrink-0" />
              <span className="whitespace-nowrap text-[10px] font-bold leading-tight md:text-xs">
                {largeText ? 'Normal' : 'Large Text'}
              </span>
            </button>

            {/* 2. Dark / Light Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="focus-ring flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border border-[#D2E8E4] bg-[#F2F9F8] px-1.5 py-1 text-center text-[#355E5B] transition-colors hover:bg-[#E4F3F1] dark:border-[#1F4248] dark:bg-[#102A2E] dark:text-[#C4E2E5] dark:hover:bg-[#15373C] md:min-h-0 md:flex-row md:gap-1.5 md:rounded-full md:px-3 md:py-2"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              data-testid="button-toggle-theme"
            >
              {isDark ? (
                <Sun size={15} className="shrink-0 text-amber-400" />
              ) : (
                <Moon size={15} className="shrink-0 text-[#355E5B]" />
              )}
              <span className="whitespace-nowrap text-[10px] font-bold leading-tight md:text-xs">
                {isDark ? 'Light' : 'Dark'}
              </span>
            </button>

            {/* Service status indicator on wider screens */}
            <div
              className="hidden items-center gap-2 rounded-full border border-[#D2E8E4] bg-[#F2F9F8] px-3 py-1.5 text-xs font-semibold text-[#3C6865] dark:border-[#1F4248] dark:bg-[#102A2E] dark:text-[#A6C8CC] xl:flex"
              data-testid="status-service"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  health.isLoading
                    ? 'soft-pulse bg-[#d2a748]'
                    : serviceReady
                    ? 'bg-[#10B981]'
                    : 'bg-[#d97706]'
                }`}
              />
              {health.isLoading ? 'Checking' : serviceReady ? 'Ready' : 'Check connection'}
            </div>

            {/* 3. History Button */}
            <Link
              href="/history"
              className={`focus-ring flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-center transition-all md:min-h-0 md:flex-row md:gap-1.5 md:rounded-full md:px-3.5 md:py-2 ${
                location === '/history'
                  ? 'border-amber-500 bg-amber-500 text-white shadow-sm dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950'
                  : 'border-[#D2E8E4] bg-[#F2F9F8] text-[#355E5B] hover:bg-[#E4F3F1] dark:border-[#1F4248] dark:bg-[#102A2E] dark:text-[#C4E2E5] dark:hover:bg-[#15373C]'
              }`}
              aria-label="History of recent scans"
              title="Recent Scan History"
              data-testid="link-history-header"
            >
              <History size={15} className="shrink-0" />
              <span className="whitespace-nowrap text-[10px] font-bold leading-tight md:text-xs">History</span>
            </Link>

            {/* 4. Health Chat Button */}
            <Link
              href="/chat"
              className={`focus-ring flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-center transition-all md:min-h-0 md:flex-row md:gap-1.5 md:rounded-full md:px-3.5 md:py-2 ${
                location === '/chat'
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm dark:border-indigo-400 dark:bg-indigo-400 dark:text-slate-950'
                  : 'border-[#D2E8E4] bg-[#F2F9F8] text-[#355E5B] hover:bg-[#E4F3F1] dark:border-[#1F4248] dark:bg-[#102A2E] dark:text-[#C4E2E5] dark:hover:bg-[#15373C]'
              }`}
              aria-label="Health Chat & Symptom Checker"
              title="Health Chat / Symptom Checker"
              data-testid="link-chat-header"
            >
              <MessageCircle size={15} className="shrink-0" />
              <span className="whitespace-nowrap text-[10px] font-bold leading-tight md:text-xs">Health Chat</span>
            </Link>

            {/* 5. Compact QR Code Button */}
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className={`focus-ring flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1 text-center transition-all md:min-h-0 md:flex-row md:gap-1.5 md:rounded-full md:px-3.5 md:py-2 ${
                qrModalOpen
                  ? 'border-[#0D9488] bg-gradient-to-r from-[#0D9488] to-[#06B6D4] text-white shadow-sm dark:border-[#22D3EE]'
                  : 'border-[#D2E8E4] bg-[#F2F9F8] text-[#355E5B] hover:bg-[#E4F3F1] dark:border-[#1F4248] dark:bg-[#102A2E] dark:text-[#C4E2E5] dark:hover:bg-[#15373C]'
              }`}
              aria-label="Show app QR code"
              title="Show App QR Code"
              data-testid="button-open-qr"
            >
              <QrCode size={15} className="shrink-0" />
              <span className="whitespace-nowrap text-[10px] font-bold leading-tight md:text-xs">QR</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid min-h-[calc(100dvh-72px)] max-w-[1320px] lg:grid-cols-[224px_1fr]">
        <aside className="hidden border-r border-[#D2E8E4] bg-white/60 px-5 py-8 transition-colors duration-200 dark:border-[#1F4248] dark:bg-[#0B1E22]/75 lg:block">
          <p className="mb-4 px-3 text-[10px] font-bold uppercase tracking-[.2em] text-[#5B7D78] dark:text-[#90B8BD]">
            Workspace
          </p>
          <nav className="space-y-1.5" aria-label="Main navigation">
            <Link
              href="/"
              className={`focus-ring flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold transition-all ${
                location === '/'
                  ? 'bg-gradient-to-r from-[#0D9488] to-[#06B6D4] text-white shadow-[0_6px_16px_rgba(13,148,136,0.22)]'
                  : 'text-[#3C615D] hover:bg-white hover:text-[#0D9488] dark:text-[#B4D4D8] dark:hover:bg-[#102A2E] dark:hover:text-[#2DD4BF]'
              }`}
              data-testid="link-scan-nav"
            >
              <ScanLine size={18} />
              Scan an image
            </Link>
            <Link
              href="/history"
              className={`focus-ring flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold transition-all ${
                location === '/history'
                  ? 'bg-amber-500 text-white shadow-[0_6px_16px_rgba(245,158,11,0.25)] dark:bg-amber-400 dark:text-slate-950'
                  : 'text-[#3C615D] hover:bg-white hover:text-amber-700 dark:text-[#B4D4D8] dark:hover:bg-[#102A2E] dark:hover:text-amber-300'
              }`}
              data-testid="link-history-nav"
            >
              <ClipboardList size={18} />
              Recent scans
            </Link>
            <Link
              href="/chat"
              className={`focus-ring flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold transition-all ${
                location === '/chat'
                  ? 'bg-indigo-600 text-white shadow-[0_6px_16px_rgba(79,70,229,0.25)] dark:bg-indigo-500'
                  : 'text-[#3C615D] hover:bg-white hover:text-indigo-700 dark:text-[#B4D4D8] dark:hover:bg-[#102A2E] dark:hover:text-indigo-300'
              }`}
              data-testid="link-chat-nav"
            >
              <MessageCircle size={18} />
              Health chat
            </Link>
          </nav>

          {/* Disclaimer / Guidance card — Amber accent stripe */}
          <div className="mt-10 rounded-2xl border border-[#EDE2C2] border-l-4 border-l-amber-500 border-t-2 border-t-amber-500 bg-white p-4 shadow-xs transition-colors duration-200 dark:border-[#1F4248] dark:border-l-amber-400 dark:border-t-amber-400 dark:bg-[#102A2E]">
            <ShieldCheck size={19} className="mb-2.5 text-amber-600 dark:text-amber-400" />
            <p className="font-display text-sm font-bold leading-snug text-[#183F3A] dark:text-[#ECF9F9]">
              Your health comes first.
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#587670] dark:text-[#A6C8CC]">
              Use this as a guide, not a diagnosis. A doctor or pharmacist can help you decide what to do next.
            </p>
          </div>

          <div className="mt-5 flex items-center gap-2 px-3 text-[11px] font-medium text-[#5B7D78] dark:text-[#90B8BD]">
            <Activity size={13} />
            Private in-session scans
          </div>
          <EmergencyCard />
        </aside>

        <main className="min-w-0 px-4 pb-24 pt-6 sm:px-8 lg:px-12 lg:py-10">
          {children}
          <div className="mt-8 lg:hidden">
            <EmergencyCard />
          </div>
        </main>
      </div>
      <InstallPromptButton />
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
          data-testid="dialog-qr-code"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-3xl border border-[#D2E8E4] border-t-4 border-t-[#0D9488] bg-white p-6 text-[#113A36] shadow-2xl dark:border-[#1F4248] dark:border-t-[#2DD4BF] dark:bg-[#102A2E] dark:text-[#ECF9F9]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0D9488] to-[#06B6D4] text-white shadow-sm">
                  <QrCode size={20} aria-hidden="true" />
                </span>
                <div>
                  <h2 id="qr-modal-title" className="font-display text-base font-extrabold">
                    Open on Mobile
                  </h2>
                  <p className="text-xs text-[#5B7D78] dark:text-[#A6C8CC]">
                    Scan this QR code to open the app
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                aria-label="Close QR code modal"
                data-testid="button-close-qr"
                className="focus-ring rounded-xl p-1.5 text-[#5B7D78] transition-colors hover:bg-[#F2F9F8] dark:text-[#A6C8CC] dark:hover:bg-[#15373C]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center">
              <div
                className="qr-white-frame flex items-center justify-center rounded-2xl border border-[#D2E8E4] p-4 shadow-sm"
                style={{ backgroundColor: '#ffffff' }}
              >
                <QRCodeSVG
                  value={qrUrl}
                  size={216}
                  bgColor="#ffffff"
                  fgColor="#000000"
                  level="M"
                  title="App QR code"
                />
              </div>
              <p
                data-testid="text-qr-footer-url"
                className="mt-3 max-w-full break-all rounded-xl border border-[#D2E8E4] bg-[#F2F9F8] px-3 py-1.5 text-center text-xs font-semibold text-[#0F766E] select-all dark:border-[#1F4248] dark:bg-[#09191C] dark:text-[#5EEAD4]"
              >
                {QR_FOOTER_URL}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EmergencyCard() {
  return (
    <section
      className="mt-8 rounded-2xl border border-[#F5C6C4] border-l-4 border-l-[#EF4444] border-t-2 border-t-[#EF4444] bg-white p-4 shadow-xs transition-colors duration-200 dark:border-[#5C2B2C] dark:border-l-[#FF6B6B] dark:border-t-[#FF6B6B] dark:bg-[#102A2E]"
      data-testid="card-emergency-helpline"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FEE2E2] text-[#DC2626] dark:bg-[#3D1F21] dark:text-[#FF8585]">
          <ShieldAlert size={18} />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#DC2626] dark:text-[#FF8585]">
            Emergency help
          </p>
          <p className="mt-1 font-display text-sm font-extrabold text-[#7F1D1D] dark:text-[#FECACA]">
            Poison Control: 1800 116 117
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#7C4444] dark:text-[#E5B8B8]">
            In case of overdose or severe reaction, call now or go to the nearest hospital.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[#7C4444] dark:text-[#E5B8B8]">
            ओवरडोज़ या गंभीर प्रतिक्रिया में तुरंत कॉल करें या नज़दीकी अस्पताल जाएं।
          </p>
          <a
            href="tel:1800116117"
            className="focus-ring mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#F5C6C4] bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-bold text-[#DC2626] transition-colors hover:bg-[#FEE2E2] dark:border-[#6B3133] dark:bg-[#331B1C] dark:text-[#FFB4B4] dark:hover:bg-[#422224]"
            data-testid="link-emergency-call"
          >
            <PhoneCall size={13} /> Call 1800 116 117
          </a>
        </div>
      </div>
    </section>
  );
}
