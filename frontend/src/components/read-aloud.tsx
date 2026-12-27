import { useEffect, useRef } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { AutoScrollGuard, SpeechRange } from '@/hooks/use-read-aloud';

function isScrollableAncestor(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  const overflowY = style.overflowY;
  return (
    (overflowY === 'auto' || overflowY === 'scroll') &&
    element.scrollHeight > element.clientHeight
  );
}

function findScrollContainer(element: HTMLElement): HTMLElement | null {
  let parent = element.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    if (isScrollableAncestor(parent)) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

function getLineBucket(element: HTMLElement, container: HTMLElement | null): number {
  const rect = element.getBoundingClientRect();
  const scrollTop = container ? container.scrollTop : window.scrollY || 0;
  const containerTop = container ? container.getBoundingClientRect().top : 0;
  return Math.round((rect.top - containerTop + scrollTop) / 14);
}

function gentlyScrollLineIntoViewIfOutside(
  element: HTMLElement,
  container: HTMLElement | null,
  guard: AutoScrollGuard,
) {
  if (typeof element.getBoundingClientRect !== 'function') return;
  if (typeof element.scrollIntoView !== 'function') return;

  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;

  if (container) {
    const containerRect = container.getBoundingClientRect();
    const strictlyOutside =
      rect.bottom < containerRect.top || rect.top > containerRect.bottom;
    if (!strictlyOutside) return;
  } else {
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const strictlyOutside = rect.bottom < 0 || rect.top > viewportHeight;
    if (!strictlyOutside) return;
  }

  guard.markProgrammaticScroll();
  element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

export interface HighlightedSpeechTextProps {
  readonly text: string;
  readonly activeRange: SpeechRange | null;
  readonly autoScrollGuard?: AutoScrollGuard;
  readonly as?: 'p' | 'span';
  readonly className?: string;
  readonly testId?: string;
}

/**
 * Renders text with a live karaoke-style amber/gold word highlight while read-aloud
 * is actively playing. Never hijacks scrolling:
 * - Immediately stops auto-scrolling for the current playback session on any manual
 *   `touchstart`, `touchmove`, `wheel`, or manual `scroll`.
 * - Even before the user scrolls, only gently scrolls once per line change when that
 *   line is strictly outside the visible viewport — never on every word.
 */
export function HighlightedSpeechText({
  text,
  activeRange,
  autoScrollGuard,
  as = 'p',
  className,
  testId,
}: HighlightedSpeechTextProps) {
  const activeWordRef = useRef<HTMLElement | null>(null);
  const lastScrolledLineRef = useRef<number | null>(null);
  const lastSessionIdRef = useRef<number>(-1);
  const Tag = as;

  const hasValidRange =
    activeRange !== null &&
    activeRange.start >= 0 &&
    activeRange.end > activeRange.start &&
    activeRange.start < text.length;

  // Reset line tracking when playback stops or a brand-new playback session begins.
  useEffect(() => {
    const currentSession = autoScrollGuard?.sessionId ?? -1;
    if (!hasValidRange || currentSession !== lastSessionIdRef.current) {
      lastScrolledLineRef.current = null;
      lastSessionIdRef.current = currentSession;
    }
  }, [hasValidRange, autoScrollGuard?.sessionId]);

  // Attach user-interaction listeners on the scroll container + window while this block is actively reading.
  useEffect(() => {
    if (!hasValidRange || !autoScrollGuard) return;

    const markEl = activeWordRef.current;
    const container = markEl ? findScrollContainer(markEl) : null;

    const onUserInteract = () => {
      autoScrollGuard.markUserScrolled();
    };

    const onManualScroll = () => {
      if (!autoScrollGuard.isProgrammaticScroll()) {
        autoScrollGuard.markUserScrolled();
      }
    };

    const listenerOpts: AddEventListenerOptions = { passive: true };
    const targets: Array<HTMLElement | Window> = container ? [container, window] : [window];

    for (const target of targets) {
      target.addEventListener('touchstart', onUserInteract, listenerOpts);
      target.addEventListener('touchmove', onUserInteract, listenerOpts);
      target.addEventListener('wheel', onUserInteract, listenerOpts);
      target.addEventListener('scroll', onManualScroll, listenerOpts);
    }

    return () => {
      for (const target of targets) {
        target.removeEventListener('touchstart', onUserInteract);
        target.removeEventListener('touchmove', onUserInteract);
        target.removeEventListener('wheel', onUserInteract);
        target.removeEventListener('scroll', onManualScroll);
      }
    };
  }, [hasValidRange, autoScrollGuard]);

  // Gently scroll only once per line change if the user hasn't scrolled and line is strictly off-screen.
  useEffect(() => {
    if (!hasValidRange || !autoScrollGuard || !activeWordRef.current) return;
    if (!autoScrollGuard.shouldAutoScroll()) return;

    const markEl = activeWordRef.current;
    const container = findScrollContainer(markEl);
    const lineBucket = getLineBucket(markEl, container);

    if (lastScrolledLineRef.current === lineBucket) {
      return;
    }

    lastScrolledLineRef.current = lineBucket;
    gentlyScrollLineIntoViewIfOutside(markEl, container, autoScrollGuard);
  }, [hasValidRange, activeRange?.start, activeRange?.end, autoScrollGuard]);

  if (!hasValidRange || !activeRange) {
    return (
      <Tag className={className} data-testid={testId}>
        {text}
      </Tag>
    );
  }

  const clampedEnd = Math.min(activeRange.end, text.length);
  const before = text.slice(0, activeRange.start);
  const active = text.slice(activeRange.start, clampedEnd);
  const after = text.slice(clampedEnd);

  return (
    <Tag className={className} data-testid={testId}>
      {before}
      <mark
        ref={activeWordRef}
        data-tts-active="true"
        className="box-decoration-clone rounded-[0.3rem] bg-[#FACC15] px-0.5 -mx-0.5 text-[#0F172A] shadow-[0_0_10px_rgba(250,204,21,0.45)] transition-colors duration-150 dark:bg-[#FACC15] dark:text-[#0F172A]"
      >
        {active}
      </mark>
      {after}
    </Tag>
  );
}

export interface ReadAloudButtonProps {
  readonly isSpeaking: boolean;
  readonly isLoading?: boolean;
  readonly onClick: () => void;
  readonly ariaLabel: string;
  readonly title?: string;
  readonly testId: string;
  readonly variant?: 'icon' | 'pill';
  readonly label?: string;
}

/**
 * Shared speaker toggle button used identically across Health Chat and Home Screen.
 * Shows a subtle pulse while audio is loading/buffering before playback actually starts.
 */
export function ReadAloudButton({
  isSpeaking,
  isLoading = false,
  onClick,
  ariaLabel,
  title,
  testId,
  variant = 'icon',
  label,
}: ReadAloudButtonProps) {
  const Icon = isSpeaking ? VolumeX : Volume2;

  const stateClasses = isSpeaking
    ? 'border-amber-400 bg-[#FACC15] text-[#0F172A] shadow-[0_0_12px_rgba(250,204,21,0.38)] hover:bg-amber-300 dark:border-amber-300 dark:bg-[#FACC15] dark:text-[#0F172A] dark:hover:bg-amber-300'
    : 'border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 dark:border-teal-500/50 dark:bg-[#13353A] dark:text-[#5EEAD4] dark:hover:bg-[#18444A]';

  const layoutClasses =
    variant === 'pill'
      ? 'min-h-10 gap-2 rounded-xl px-3 py-2 text-xs font-bold'
      : 'size-8 rounded-full';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`focus-ring inline-flex items-center justify-center border transition-all duration-150 ${layoutClasses} ${stateClasses} ${isLoading ? 'animate-pulse' : ''}`}
      aria-label={ariaLabel}
      aria-pressed={isSpeaking}
      aria-busy={isLoading}
      data-state={isSpeaking ? 'on' : 'off'}
      data-loading={isLoading ? 'true' : 'false'}
      title={title ?? ariaLabel}
      data-testid={testId}
    >
      <Icon className={variant === 'pill' ? 'size-[15px]' : 'size-4'} aria-hidden="true" />
      {variant === 'pill' && label ? <span>{label}</span> : null}
    </button>
  );
}
