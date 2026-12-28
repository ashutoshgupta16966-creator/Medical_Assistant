import {
  Accessibility,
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

  const headerPillBase =
    'focus-ring flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-center transition-colors md:min-h-[40px] md:flex-row md:gap-1.5 md:rounded-lg md:px-3 md:py-1.5';
  const headerPillIdle =
    'border-[var(--line)] bg-[var(--surface-card)] text-[var(--ink)] hover:bg-[var(--surface-hover)]';

  return (
    <div
      className={`min-h-[100dvh] bg-[var(--surface-canvas)] text-[var(--ink)] transition-colors duration-200 ${largeText ? 'large-text' : ''}`}
      data-text-size={largeText ? 'large' : 'normal'}
    >
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--surface-card)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-2.5 px-3 py-2.5 sm:px-6 md:flex-row md:items-center md:justify-between md:py-3 lg:px-8">
          {/* Brand + Service Status Row */}
          <div className="flex w-full items-center justify-between gap-2 md:w-auto">
            <Link
              href="/"
              className="focus-ring flex min-w-0 items-center gap-2.5 rounded-lg"
              data-testid="link-brand"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)] text-[var(--brand-ink)] sm:h-10 sm:w-10"
                aria-hidden="true"
              >
                <HeartPulse size={20} strokeWidth={2.2} />
              </span>
              <span className="min-w-0">
                <span className="font-display block truncate text-[17px] font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-[18px]">
                  Medical Assistant
                </span>
                <span className="hidden text-[11px] font-medium text-[var(--ink-muted)] sm:block">
                  Plain-language family health guide
                </span>
              </span>
            </Link>

            <div
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)]"
              data-testid="status-service"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health.isLoading
                    ? 'soft-pulse bg-[var(--warn-icon)]'
                    : serviceReady
                    ? 'bg-emerald-600 dark:bg-emerald-400'
                    : 'bg-[var(--warn-icon)]'
                }`}
                aria-hidden="true"
              />
              <span>{health.isLoading ? 'Checking' : serviceReady ? 'Ready' : 'Offline'}</span>
            </div>
          </div>

          {/* Control Bar — Clean 5-column mobile bar, compact row on desktop */}
          <div className="grid w-full grid-cols-5 gap-1.5 md:flex md:w-auto md:items-center md:gap-2">
            <button
              type="button"
              onClick={() => setLargeText((current) => !current)}
              className={`${headerPillBase} ${
                largeText
                  ? 'border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-ink)]'
                  : headerPillIdle
              }`}
              aria-pressed={largeText}
              data-state={largeText ? 'on' : 'off'}
              aria-label={largeText ? 'Use normal text' : 'Use large text'}
              title="Accessibility: Toggle Large Text"
              data-testid="button-toggle-text-size"
            >
              <span className="font-display text-[14px] font-extrabold leading-none md:hidden" aria-hidden="true">
                Aa
              </span>
              <Accessibility size={16} className="hidden shrink-0 md:block" aria-hidden="true" />
              <span className="text-[11px] font-semibold leading-[1.1] md:whitespace-nowrap md:text-xs">
                {largeText ? 'Normal' : 'Large Text'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className={`${headerPillBase} ${headerPillIdle}`}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              data-testid="button-toggle-theme"
            >
              {isDark ? (
                <Sun size={17} className="shrink-0 text-[var(--warn-icon)] md:h-4 md:w-4" aria-hidden="true" />
              ) : (
                <Moon size={17} className="shrink-0 text-[var(--ink)] md:h-4 md:w-4" aria-hidden="true" />
              )}
              <span className="text-[11px] font-semibold leading-[1.1] md:whitespace-nowrap md:text-xs">
                {isDark ? 'Light' : 'Dark'}
              </span>
            </button>

            <Link
              href="/history"
              className={`${headerPillBase} ${
                location === '/history'
                  ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-ink)]'
                  : headerPillIdle
              }`}
              aria-label="History of recent scans"
              title="Recent Scan History"
              data-testid="link-history-header"
            >
              <History size={17} className="shrink-0 md:h-4 md:w-4" aria-hidden="true" />
              <span className="text-[11px] font-semibold leading-[1.1] md:whitespace-nowrap md:text-xs">
                History
              </span>
            </Link>

            <Link
              href="/chat"
              className={`${headerPillBase} ${
                location === '/chat'
                  ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-ink)]'
                  : headerPillIdle
              }`}
              aria-label="Health Chat & Symptom Checker"
              title="Health Chat / Symptom Checker"
              data-testid="link-chat-header"
            >
              <MessageCircle size={17} className="shrink-0 md:h-4 md:w-4" aria-hidden="true" />
              <span className="text-[11px] font-semibold leading-[1.1] md:whitespace-nowrap md:text-xs">
                Health Chat
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className={`${headerPillBase} ${
                qrModalOpen
                  ? 'border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-ink)]'
                  : headerPillIdle
              }`}
              aria-label="Show app QR code"
              title="Show App QR Code"
              data-testid="button-open-qr"
            >
              <QrCode size={17} className="shrink-0 md:h-4 md:w-4" aria-hidden="true" />
              <span className="text-[11px] font-semibold leading-[1.1] md:whitespace-nowrap md:text-xs">
                QR
              </span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid min-h-[calc(100dvh-68px)] max-w-[1280px] lg:grid-cols-[240px_1fr]">
        {/* Desktop Sidebar */}
        <aside className="hidden border-r border-[var(--line)] bg-[var(--surface-card)]/60 px-4 py-6 lg:block">
          <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Menu
          </p>
          <nav className="space-y-1" aria-label="Main navigation">
            <Link
              href="/"
              className={`focus-ring flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                location === '/'
                  ? 'bg-[var(--brand)] text-[var(--brand-ink)]'
                  : 'text-[var(--ink)] hover:bg-[var(--surface-hover)]'
              }`}
              data-testid="link-scan-nav"
            >
              <ScanLine size={18} aria-hidden="true" />
              Scan an image
            </Link>
            <Link
              href="/history"
              className={`focus-ring flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                location === '/history'
                  ? 'bg-[var(--brand)] text-[var(--brand-ink)]'
                  : 'text-[var(--ink)] hover:bg-[var(--surface-hover)]'
              }`}
              data-testid="link-history-nav"
            >
              <ClipboardList size={18} aria-hidden="true" />
              Recent scans
            </Link>
            <Link
              href="/chat"
              className={`focus-ring flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                location === '/chat'
                  ? 'bg-[var(--brand)] text-[var(--brand-ink)]'
                  : 'text-[var(--ink)] hover:bg-[var(--surface-hover)]'
              }`}
              data-testid="link-chat-nav"
            >
              <MessageCircle size={18} aria-hidden="true" />
              Health chat
            </Link>
          </nav>

          {/* Guidance Card */}
          <div className="mt-8 rounded-[16px] border border-[var(--warn-line)] bg-[var(--warn-bg)] p-4 text-[var(--warn-ink)]">
            <div className="flex items-center gap-2">
              <ShieldCheck size={17} className="shrink-0 text-[var(--warn-icon)]" aria-hidden="true" />
              <p className="font-display text-[13px] font-bold">
                Guidance only
              </p>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed">
              This app helps you understand medicines and symptoms. Always confirm treatment with a doctor or pharmacist.
            </p>
          </div>

          <EmergencyCard />
        </aside>

        {/* Main Content */}
        <main className="min-w-0 px-4 pb-24 pt-6 sm:px-6 lg:px-10 lg:py-8">
          {children}
          <div className="mt-8 lg:hidden">
            <EmergencyCard />
          </div>
        </main>
      </div>

      <InstallPromptButton />

      {/* QR Modal — Clean high-contrast black-on-white scannable code */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
          data-testid="dialog-qr-code"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-[20px] border border-[var(--line)] bg-[var(--surface-card)] p-6 text-[var(--ink)] shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-ink)]"
                  aria-hidden="true"
                >
                  <QrCode size={20} />
                </span>
                <div>
                  <h2 id="qr-modal-title" className="font-display text-base font-bold text-[var(--ink)]">
                    Open on mobile
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Point your phone camera at this code
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                aria-label="Close QR code modal"
                data-testid="button-close-qr"
                className="focus-ring flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center">
              <div className="qr-white-frame flex items-center justify-center rounded-[14px] border border-[var(--line)] p-4">
                <QRCodeSVG
                  value={qrUrl}
                  size={212}
                  bgColor="#ffffff"
                  fgColor="#000000"
                  level="M"
                  title="App QR code"
                />
              </div>
              <p
                data-testid="text-qr-footer-url"
                className="mt-3 w-full break-all rounded-xl border border-[var(--line)] bg-[var(--surface-subtle)] px-3 py-2 text-center text-xs font-medium text-[var(--ink)] select-all"
              >
                {QR_FOOTER_URL}
              </p>
              <p className="mt-2 text-center text-xs text-[var(--ink-muted)]">
                मोबाइल पर खोलने के लिए इस QR कोड को स्कैन करें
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
      className="mt-5 rounded-[16px] border border-[var(--danger-line)] bg-[var(--danger-bg)] p-4 text-[var(--danger-ink)]"
      data-testid="card-emergency-helpline"
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.06em]">
            Emergency help
          </p>
          <p className="mt-1 font-display text-sm font-bold">
            India Emergency: 108 / 112
          </p>
          <p className="mt-0.5 text-xs font-semibold">
            Poison Control: 1800 116 117
          </p>
          <p className="mt-1.5 text-xs leading-relaxed">
            For severe symptoms, overdose, or breathing trouble, call right away or go to the nearest hospital.
          </p>
          <p className="mt-1.5 text-xs leading-relaxed">
            गंभीर लक्षण या ओवरडोज़ में तुरंत 108 / 112 पर कॉल करें या नज़दीकी अस्पताल जाएं।
          </p>
          <a
            href="tel:1800116117"
            className="focus-ring mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--danger-action)] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[var(--danger-action-hover)]"
            data-testid="link-emergency-call"
          >
            <PhoneCall size={14} aria-hidden="true" />
            Call 1800 116 117
          </a>
        </div>
      </div>
    </section>
  );
}
