import { useCallback, useEffect, useRef, useState } from 'react';

export type SpeechLocale = 'en-IN' | 'hi-IN';

export interface SpeechSegmentInput {
  readonly key: string;
  readonly text: string;
}

export interface SpeechRange {
  readonly start: number;
  readonly end: number;
}

interface OffsetSegment {
  readonly key: string;
  readonly start: number;
  readonly end: number;
}

interface WordToken {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface ToggleSpeakOptions {
  readonly id: string;
  readonly lang: SpeechLocale;
  readonly text?: string;
  readonly segments?: readonly SpeechSegmentInput[];
}

const MALE_VOICE_PATTERN =
  /\b(male|man|boy|rishi|prabhat|madhur|ravi|hemant|ajay|arjun|vikram|kunal|aarav|rohan|amit|rahul|suresh|rajesh|deepak|manish|daniel|david|mark|george|alex|fred|aaron|arthur|oliver|guy|ryan|andrew|brian|eric|christopher|steffan|roger|davis|tony|jason|matthew|joey|justin|kevin|russell|liam|thomas|james|william|charon|iapetus|samson|pablo|diego|henrik|reed|rocko|eddy|grandpa|junior|ralph|albert|bruce)\b/i;

const FEMALE_VOICE_PATTERN =
  /\b(female|woman|girl|zira|samantha|victoria|karen|moira|tessa|fiona|veena|lekha|heera|kalpana|swara|aditi|kavya|neerja|meera|ananya|priya|shruti|pooja|neha|hazel|susan|linda|aria|jenny|ava|emma|allison|kate|serena|sara|sarah|natasha|libby|sonia|clara|joanna|kendra|kimberly|salli|ivy|amy|nicole|raveena|mia|maya|nina|elena|elsa|sabina|paulina|monica|laura|maria|carmen|helena|katja|anna|amelie|audrey|alice|melina|kathy|vicki|grandma|shelley|sandy|flo|catherine|martha|nicky)\b/i;

const GOOGLE_DEFAULT_FEMALE_PATTERN = /^google\s+(हिन्दी|hindi|us english)$/i;

/**
 * Selects the best natural male voice matching the requested language.
 * Prefers Indian English / Hindi male voices and avoids female defaults.
 */
export function selectMaleVoice(
  voices: readonly SpeechSynthesisVoice[],
  lang: SpeechLocale,
): { voice?: SpeechSynthesisVoice; isExplicitMale: boolean } {
  if (!voices.length) {
    return { voice: undefined, isExplicitMale: false };
  }

  const targetLocale = lang.toLowerCase();
  const langPrefix = targetLocale.slice(0, 2);
  const matching = voices.filter((voice) =>
    voice.lang?.toLowerCase().startsWith(langPrefix),
  );

  if (!matching.length) {
    return { voice: undefined, isExplicitMale: false };
  }

  let bestVoice: SpeechSynthesisVoice | undefined;
  let bestScore = -Infinity;
  let bestIsMale = false;

  for (const voice of matching) {
    const name = voice.name || '';
    const voiceLang = (voice.lang || '').toLowerCase();
    const isMale = MALE_VOICE_PATTERN.test(name);
    const isFemale = FEMALE_VOICE_PATTERN.test(name);
    const isGoogleDefaultFemale = GOOGLE_DEFAULT_FEMALE_PATTERN.test(name);

    let score = 0;
    if (isMale) score += 100;
    if (isFemale) score -= 150;
    if (isGoogleDefaultFemale && !isMale) score -= 40;

    if (voiceLang === targetLocale) {
      score += 40;
    } else if (
      langPrefix === 'en' &&
      (voiceLang === 'en-gb' || voiceLang === 'en-us')
    ) {
      score += 15;
    }

    if (/natural|neural|online/i.test(name)) {
      score += 10;
    }

    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
      bestIsMale = isMale;
    }
  }

  return { voice: bestVoice, isExplicitMale: bestIsMale };
}

function buildSpeechSequence(
  segments: readonly SpeechSegmentInput[],
  lang: SpeechLocale,
): { fullText: string; offsets: OffsetSegment[]; tokens: WordToken[] } {
  const separatorChar = lang === 'hi-IN' ? '।' : '.';
  const offsets: OffsetSegment[] = [];
  let fullText = '';

  for (const segment of segments) {
    const trimmed = segment.text.trim();
    if (!trimmed) continue;

    if (fullText.length > 0) {
      const endsWithPunctuation = /[.।!?;:]$/.test(fullText);
      fullText += endsWithPunctuation ? ' ' : `${separatorChar} `;
    }

    const start = fullText.length;
    fullText += trimmed;
    offsets.push({
      key: segment.key,
      start,
      end: fullText.length,
    });
  }

  const tokens: WordToken[] = [];
  const wordRegex = /\S+/g;
  let match: RegExpExecArray | null = wordRegex.exec(fullText);
  while (match !== null) {
    tokens.push({
      start: match.index,
      end: match.index + match[0].length,
      text: match[0],
    });
    match = wordRegex.exec(fullText);
  }

  return { fullText, offsets, tokens };
}

function findTokenIndexForChar(tokens: readonly WordToken[], charIndex: number): number {
  if (!tokens.length) return -1;

  for (let i = 0; i < tokens.length; i += 1) {
    if (charIndex >= tokens[i].start && charIndex < tokens[i].end) {
      return i;
    }
    if (tokens[i].start > charIndex) {
      return i;
    }
  }

  return tokens.length - 1;
}

function estimateWordDurationMs(word: string, rate: number): number {
  const cleanLength = Math.max(1, word.replace(/[.,।!?;:()"'[\]{}]/g, '').length);
  const baseMs = Math.min(620, Math.max(175, cleanLength * 62));
  let pauseMs = 0;
  if (/[.।!?]$/.test(word)) {
    pauseMs = 240;
  } else if (/[,;:]$/.test(word)) {
    pauseMs = 120;
  }
  return Math.round((baseMs + pauseMs) / Math.max(0.5, rate));
}

function cancelBrowserSpeech() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Shared read-aloud hook with male voice selection, exact `onboundary`
 * word-by-word highlighting, smooth timing fallback for mobile browsers,
 * and immediate highlight reset on pause/stop/end/error/switch.
 */
export function useReadAloud() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeRange, setActiveRange] = useState<SpeechRange | null>(null);
  const [activeOffsets, setActiveOffsets] = useState<readonly OffsetSegment[]>([]);

  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const sessionIdRef = useRef(0);
  const fallbackTimerRef = useRef<number | null>(null);
  const startWatchTimerRef = useRef<number | null>(null);
  const boundaryFiredRef = useRef(false);
  const onStartFiredRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (startWatchTimerRef.current !== null) {
      window.clearTimeout(startWatchTimerRef.current);
      startWatchTimerRef.current = null;
    }
  }, []);

  const resetHighlight = useCallback(() => {
    clearTimers();
    setActiveId(null);
    setActiveRange(null);
    setActiveOffsets([]);
  }, [clearTimers]);

  const stop = useCallback(() => {
    sessionIdRef.current += 1;
    boundaryFiredRef.current = false;
    onStartFiredRef.current = false;
    cancelBrowserSpeech();
    resetHighlight();
  }, [resetHighlight]);

  // Keep browser voice list warm as Chrome/Edge load voices asynchronously.
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const loadVoices = () => {
      try {
        voicesRef.current = synth.getVoices?.() ?? [];
      } catch {
        voicesRef.current = [];
      }
    };
    loadVoices();
    synth.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  // Always cancel speech and clear timers on unmount.
  useEffect(() => () => stop(), [stop]);

  const startTimingFallback = useCallback(
    (sessionId: number, tokens: readonly WordToken[], startIdx: number, rate: number) => {
      let currentIdx = startIdx;

      const step = () => {
        if (sessionId !== sessionIdRef.current || boundaryFiredRef.current) return;
        if (currentIdx >= tokens.length) return;

        const token = tokens[currentIdx];
        setActiveRange({ start: token.start, end: token.end });

        const delay = estimateWordDurationMs(token.text, rate);
        currentIdx += 1;
        if (currentIdx < tokens.length) {
          fallbackTimerRef.current = window.setTimeout(step, delay);
        }
      };

      step();
    },
    [],
  );

  const toggleSpeak = useCallback(
    ({ id, lang, text, segments }: ToggleSpeakOptions) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

      if (activeId === id) {
        stop();
        return;
      }

      const inputSegments: readonly SpeechSegmentInput[] =
        segments && segments.length > 0
          ? segments
          : text
            ? [{ key: id, text }]
            : [];

      const { fullText, offsets, tokens } = buildSpeechSequence(inputSegments, lang);
      if (!fullText.trim()) return;

      // Cancel any previous utterance and reset previous highlight immediately.
      stop();

      const sessionId = sessionIdRef.current;
      const synth = window.speechSynthesis;
      const availableVoices =
        synth.getVoices?.() ?? voicesRef.current ?? [];
      if (availableVoices.length > 0) {
        voicesRef.current = availableVoices;
      }

      const { voice, isExplicitMale } = selectMaleVoice(availableVoices, lang);
      const rate = 0.96;

      const utterance = new SpeechSynthesisUtterance(fullText);
      utterance.lang = lang;
      if (voice) {
        utterance.voice = voice;
      }
      utterance.rate = rate;
      utterance.pitch = isExplicitMale ? 1.0 : 0.88;

      const scheduleFallbackIfNeeded = (delayMs: number, checkSpeaking: boolean) => {
        if (startWatchTimerRef.current !== null) {
          window.clearTimeout(startWatchTimerRef.current);
        }
        startWatchTimerRef.current = window.setTimeout(() => {
          if (sessionId !== sessionIdRef.current || boundaryFiredRef.current) return;
          if (checkSpeaking && !synth.speaking) return;
          startTimingFallback(sessionId, tokens, 0, rate);
        }, delayMs);
      };

      utterance.onstart = () => {
        if (sessionId !== sessionIdRef.current) return;
        onStartFiredRef.current = true;
        setActiveId(id);
        setActiveOffsets(offsets);
        if (tokens.length > 0) {
          setActiveRange({ start: tokens[0].start, end: tokens[0].end });
        }
        scheduleFallbackIfNeeded(320, false);
      };

      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        if (sessionId !== sessionIdRef.current) return;
        if (event.name && event.name !== 'word') return;

        boundaryFiredRef.current = true;
        clearTimers();

        const idx = findTokenIndexForChar(tokens, event.charIndex ?? 0);
        if (idx >= 0) {
          const token = tokens[idx];
          setActiveRange({ start: token.start, end: token.end });
        }
      };

      const handleFinish = () => {
        if (sessionId !== sessionIdRef.current) return;
        boundaryFiredRef.current = false;
        onStartFiredRef.current = false;
        resetHighlight();
      };

      utterance.onend = handleFinish;
      utterance.onerror = handleFinish;
      utterance.onpause = handleFinish;

      setActiveId(id);
      setActiveOffsets(offsets);
      setActiveRange(
        tokens.length > 0 ? { start: tokens[0].start, end: tokens[0].end } : null,
      );

      synth.speak(utterance);

      // Backup timer for mobile browsers that don't fire `onstart` or `onboundary`.
      scheduleFallbackIfNeeded(500, true);
    },
    [activeId, clearTimers, resetHighlight, startTimingFallback, stop],
  );

  const getSegmentRange = useCallback(
    (id: string, segmentKey?: string): SpeechRange | null => {
      if (activeId !== id || !activeRange) return null;
      const targetKey = segmentKey ?? id;
      const offset = activeOffsets.find((item) => item.key === targetKey);
      if (!offset) return null;

      const localStart = Math.max(activeRange.start, offset.start);
      const localEnd = Math.min(activeRange.end, offset.end);
      if (localEnd <= localStart) return null;

      return {
        start: localStart - offset.start,
        end: localEnd - offset.start,
      };
    },
    [activeId, activeOffsets, activeRange],
  );

  return {
    activeId,
    activeRange,
    isSpeaking: activeId !== null,
    toggleSpeak,
    stop,
    getSegmentRange,
  };
}
