import { useEffect, useRef } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { SpeechRange } from '@/hooks/use-read-aloud';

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

function scrollIntoViewIfNeeded(element: HTMLElement | null) {
  if (!element || typeof element.scrollIntoView !== 'function') return;
  if (typeof element.getBoundingClientRect !== 'function') return;

  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;

  const container = findScrollContainer(element);
  const margin = 32;

  if (container) {
    const containerRect = container.getBoundingClientRect();
    const isOutOfView =
      rect.top < containerRect.top + margin ||
      rect.bottom > containerRect.bottom - margin;
    if (isOutOfView) {
      element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    return;
  }

  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const isOutOfViewport = rect.top < margin || rect.bottom > viewportHeight - margin;
  if (isOutOfViewport) {
    element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

export interface HighlightedSpeechTextProps {
  readonly text: string;
  readonly activeRange: SpeechRange | null;
  readonly as?: 'p' | 'span';
  readonly className?: string;
  readonly testId?: string;
}

/**
 * Renders text with a live karaoke-style amber/gold word highlight while read-aloud
 * is active. Smoothly auto-scrolls if the active line moves out of view.
 */
export function HighlightedSpeechText({
  text,
  activeRange,
  as = 'p',
  className,
  testId,
}: HighlightedSpeechTextProps) {
  const activeWordRef = useRef<HTMLElement | null>(null);
  const Tag = as;

  const hasValidRange =
    activeRange !== null &&
    activeRange.start >= 0 &&
    activeRange.end > activeRange.start &&
    activeRange.start < text.length;

  useEffect(() => {
    if (hasValidRange && activeWordRef.current) {
      scrollIntoViewIfNeeded(activeWordRef.current);
    }
  }, [hasValidRange, activeRange?.start, activeRange?.end]);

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
  readonly onClick: () => void;
  readonly ariaLabel: string;
  readonly title?: string;
  readonly testId: string;
  readonly variant?: 'icon' | 'pill';
  readonly label?: string;
}

/**
 * Shared speaker toggle button used identically across Health Chat and Home Screen.
 */
export function ReadAloudButton({
  isSpeaking,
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
      className={`focus-ring inline-flex items-center justify-center border transition-all duration-150 ${layoutClasses} ${stateClasses}`}
      aria-label={ariaLabel}
      aria-pressed={isSpeaking}
      data-state={isSpeaking ? 'on' : 'off'}
      title={title ?? ariaLabel}
      data-testid={testId}
    >
      <Icon className={variant === 'pill' ? 'size-[15px]' : 'size-4'} aria-hidden="true" />
      {variant === 'pill' && label ? <span>{label}</span> : null}
    </button>
  );
}
