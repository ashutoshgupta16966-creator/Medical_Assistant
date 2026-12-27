import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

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

export interface WordToken {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface AutoScrollGuard {
  readonly sessionId: number;
  readonly shouldAutoScroll: () => boolean;
  readonly markUserScrolled: () => void;
  readonly isProgrammaticScroll: () => boolean;
  readonly markProgrammaticScroll: () => void;
}

export interface ToggleSpeakOptions {
  readonly id: string;
  readonly lang: SpeechLocale;
  readonly text?: string;
  readonly segments?: readonly SpeechSegmentInput[];
  /** Optional HTML audio URL (e.g. Gemini TTS audio). When omitted, uses Web Speech API. */
  readonly audioUrl?: string;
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

function getWordWeight(word: string): number {
  const cleanLength = Math.max(1, word.replace(/[.,।!?;:()"'[\]{}]/g, '').length);
  let pauseWeight = 0;
  if (/[.।!?]$/.test(word)) {
    pauseWeight = 3;
  } else if (/[,;:]$/.test(word)) {
    pauseWeight = 1.5;
  }
  return cleanLength + pauseWeight;
}

/**
 * Computes character-length-weighted cumulative progress ratios for each word
 * so HTML `<audio>` playback highlights track word length accurately.
 */
export function buildWeightedWordEndRatios(tokens: readonly WordToken[]): number[] {
  if (!tokens.length) return [];
  const weights = tokens.map((token) => getWordWeight(token.text));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;
  let cumulative = 0;
  return weights.map((w) => {
    cumulative += w;
    return cumulative / totalWeight;
  });
}

/**
 * Maps real HTML `<audio>` playback progress (`currentTime / duration`) to a word index
 * using character-length-weighted intervals.
 */
export function getWeightedTokenIndex(
  endRatios: readonly number[],
  currentTime: number,
  duration: number,
): number {
  if (!endRatios.length || !Number.isFinite(duration) || duration <= 0) {
    return -1;
  }
  const progress = Math.max(0, Math.min(1, currentTime / duration));
  for (let i = 0; i < endRatios.length; i += 1) {
    if (progress <= endRatios[i]) {
      return i;
    }
  }
  return endRatios.length - 1;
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
 * Shared read-aloud hook supporting both Web Speech API (`window.speechSynthesis`)
 * and optional HTML `<audio>` URLs:
 * - Never highlights on button tap; stays unhighlighted while loading/buffering.
 * - Starts highlighting only when playback actually begins (`onstart` / `playing`).
 * - Drives word highlights from `onboundary` (with calibrated `onstart`-only fallback
 *   that pauses on `onpause` and resumes on `onresume`), or from real character-weighted
 *   `audio.currentTime / audio.duration` progress frozen during `waiting`/`pause`.
 * - Tracks manual user scroll per playback session so auto-scroll yields immediately.
 */
export function useReadAloud() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [activeRange, setActiveRange] = useState<SpeechRange | null>(null);
  const [activeOffsets, setActiveOffsets] = useState<readonly OffsetSegment[]>([]);
  const [sessionId, setSessionId] = useState(0);

  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const sessionIdRef = useRef(0);
  const fallbackTimerRef = useRef<number | null>(null);
  const startWatchTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCleanupRef = useRef<(() => void) | null>(null);

  const boundaryFiredRef = useRef(false);
  const onStartFiredRef = useRef(false);
  const fallbackActiveRef = useRef(false);
  const fallbackTokensRef = useRef<readonly WordToken[]>([]);
  const fallbackIndexRef = useRef(0);
  const fallbackRateRef = useRef(0.96);
  const isPausedRef = useRef(false);

  const userHasScrolledRef = useRef(false);
  const lastProgrammaticScrollAtRef = useRef(0);

  const clearTimers = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (startWatchTimerRef.current !== null) {
      window.clearTimeout(startWatchTimerRef.current);
      startWatchTimerRef.current = null;
    }
    if (rafRef.current !== null && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const cleanupAudio = useCallback(() => {
    if (audioCleanupRef.current) {
      audioCleanupRef.current();
      audioCleanupRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore teardown errors in restricted environments.
      }
      audioRef.current = null;
    }
  }, []);

  const resetHighlight = useCallback(() => {
    clearTimers();
    fallbackActiveRef.current = false;
    fallbackTokensRef.current = [];
    fallbackIndexRef.current = 0;
    boundaryFiredRef.current = false;
    onStartFiredRef.current = false;
    isPausedRef.current = false;
    setActiveId(null);
    setIsPlaying(false);
    setIsPaused(false);
    setActiveRange(null);
    setActiveOffsets([]);
  }, [clearTimers]);

  const stop = useCallback(() => {
    sessionIdRef.current += 1;
    setSessionId(sessionIdRef.current);
    userHasScrolledRef.current = false;
    cleanupAudio();
    cancelBrowserSpeech();
    resetHighlight();
  }, [cleanupAudio, resetHighlight]);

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

  const runTimingFallback = useCallback((currentSessionId: number) => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }

    const tokens = fallbackTokensRef.current;
    const rate = fallbackRateRef.current;

    const step = () => {
      if (
        currentSessionId !== sessionIdRef.current ||
        boundaryFiredRef.current ||
        isPausedRef.current
      ) {
        return;
      }

      const idx = fallbackIndexRef.current;
      if (idx >= tokens.length) return;

      const token = tokens[idx];
      setActiveRange({ start: token.start, end: token.end });

      const delay = estimateWordDurationMs(token.text, rate);
      fallbackIndexRef.current = idx + 1;
      if (fallbackIndexRef.current < tokens.length) {
        fallbackTimerRef.current = window.setTimeout(step, delay);
      }
    };

    step();
  }, []);

  const toggleSpeak = useCallback(
    ({ id, lang, text, segments, audioUrl }: ToggleSpeakOptions) => {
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

      // Cancel any previous playback, clear old highlights, and reset manual scroll tracking.
      stop();

      const currentSessionId = sessionIdRef.current;

      // Optional HTML <audio> playback path (e.g. Gemini TTS audio).
      if (audioUrl && typeof Audio !== 'undefined') {
        const audio = new Audio(audioUrl);
        audioRef.current = audio;

        const endRatios = buildWeightedWordEndRatios(tokens);
        let isAudioPlaying = false;

        const updateFromAudioProgress = () => {
          if (currentSessionId !== sessionIdRef.current || !isAudioPlaying) return;
          const idx = getWeightedTokenIndex(endRatios, audio.currentTime, audio.duration);
          if (idx >= 0) {
            const token = tokens[idx];
            setActiveRange({ start: token.start, end: token.end });
          }
        };

        const tick = () => {
          if (currentSessionId !== sessionIdRef.current || !isAudioPlaying) return;
          updateFromAudioProgress();
          if (typeof window.requestAnimationFrame === 'function') {
            rafRef.current = window.requestAnimationFrame(tick);
          }
        };

        const stopRaf = () => {
          if (rafRef.current !== null && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
        };

        const onPlaying = () => {
          if (currentSessionId !== sessionIdRef.current) return;
          isAudioPlaying = true;
          isPausedRef.current = false;
          setIsPlaying(true);
          setIsPaused(false);
          updateFromAudioProgress();
          stopRaf();
          if (typeof window.requestAnimationFrame === 'function') {
            rafRef.current = window.requestAnimationFrame(tick);
          }
        };

        const onFreeze = () => {
          if (currentSessionId !== sessionIdRef.current) return;
          isAudioPlaying = false;
          isPausedRef.current = true;
          setIsPaused(true);
          stopRaf();
        };

        const onTimeUpdate = () => {
          updateFromAudioProgress();
        };

        const onFinish = () => {
          if (currentSessionId !== sessionIdRef.current) return;
          isAudioPlaying = false;
          cleanupAudio();
          resetHighlight();
        };

        audio.addEventListener('playing', onPlaying);
        audio.addEventListener('timeupdate', onTimeUpdate);
        audio.addEventListener('waiting', onFreeze);
        audio.addEventListener('pause', onFreeze);
        audio.addEventListener('ended', onFinish);
        audio.addEventListener('error', onFinish);

        audioCleanupRef.current = () => {
          audio.removeEventListener('playing', onPlaying);
          audio.removeEventListener('timeupdate', onTimeUpdate);
          audio.removeEventListener('waiting', onFreeze);
          audio.removeEventListener('pause', onFreeze);
          audio.removeEventListener('ended', onFinish);
          audio.removeEventListener('error', onFinish);
        };

        // Mark session active in loading/buffering state — keep activeRange null until `playing` fires.
        setActiveId(id);
        setActiveOffsets(offsets);
        setIsPlaying(false);
        setIsPaused(false);
        setActiveRange(null);

        void audio.play().catch(onFinish);
        return;
      }

      // Web Speech API path.
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

      const synth = window.speechSynthesis;
      const availableVoices = synth.getVoices?.() ?? voicesRef.current ?? [];
      if (availableVoices.length > 0) {
        voicesRef.current = availableVoices;
      }

      const { voice, isExplicitMale } = selectMaleVoice(availableVoices, lang);
      const rate = 0.96;

      fallbackTokensRef.current = tokens;
      fallbackIndexRef.current = 0;
      fallbackRateRef.current = rate;
      fallbackActiveRef.current = false;
      boundaryFiredRef.current = false;
      onStartFiredRef.current = false;
      isPausedRef.current = false;

      const utterance = new SpeechSynthesisUtterance(fullText);
      utterance.lang = lang;
      if (voice) {
        utterance.voice = voice;
      }
      utterance.rate = rate;
      utterance.pitch = isExplicitMale ? 1.0 : 0.88;

      utterance.onstart = () => {
        if (currentSessionId !== sessionIdRef.current) return;
        onStartFiredRef.current = true;
        isPausedRef.current = false;
        setIsPlaying(true);
        setIsPaused(false);

        if (tokens.length > 0 && !boundaryFiredRef.current) {
          setActiveRange({ start: tokens[0].start, end: tokens[0].end });
          fallbackIndexRef.current = 1;
        }

        // Start calibrated fallback only inside `onstart` if `onboundary` never fires.
        if (startWatchTimerRef.current !== null) {
          window.clearTimeout(startWatchTimerRef.current);
        }
        startWatchTimerRef.current = window.setTimeout(() => {
          if (
            currentSessionId !== sessionIdRef.current ||
            boundaryFiredRef.current ||
            isPausedRef.current
          ) {
            return;
          }
          fallbackActiveRef.current = true;
          runTimingFallback(currentSessionId);
        }, 380);
      };

      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        if (currentSessionId !== sessionIdRef.current) return;
        if (event.name && event.name !== 'word') return;

        boundaryFiredRef.current = true;
        fallbackActiveRef.current = false;
        isPausedRef.current = false;
        setIsPlaying(true);
        setIsPaused(false);
        clearTimers();

        const idx = findTokenIndexForChar(tokens, event.charIndex ?? 0);
        if (idx >= 0) {
          const token = tokens[idx];
          fallbackIndexRef.current = idx + 1;
          setActiveRange({ start: token.start, end: token.end });
        }
      };

      utterance.onpause = () => {
        if (currentSessionId !== sessionIdRef.current) return;
        isPausedRef.current = true;
        setIsPaused(true);
        clearTimers();
      };

      utterance.onresume = () => {
        if (currentSessionId !== sessionIdRef.current) return;
        isPausedRef.current = false;
        setIsPaused(false);
        if ((fallbackActiveRef.current || onStartFiredRef.current) && !boundaryFiredRef.current) {
          fallbackActiveRef.current = true;
          runTimingFallback(currentSessionId);
        }
      };

      const handleFinish = () => {
        if (currentSessionId !== sessionIdRef.current) return;
        resetHighlight();
      };

      utterance.onend = handleFinish;
      utterance.onerror = handleFinish;

      // Stay in loading/buffering state on tap — DO NOT highlight any word until `onstart` fires.
      setActiveId(id);
      setActiveOffsets(offsets);
      setIsPlaying(false);
      setIsPaused(false);
      setActiveRange(null);

      synth.speak(utterance);
    },
    [activeId, cleanupAudio, clearTimers, resetHighlight, runTimingFallback, stop],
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

  const autoScrollGuard = useMemo<AutoScrollGuard>(
    () => ({
      sessionId,
      shouldAutoScroll: () => !userHasScrolledRef.current,
      markUserScrolled: () => {
        userHasScrolledRef.current = true;
      },
      isProgrammaticScroll: () => Date.now() - lastProgrammaticScrollAtRef.current < 900,
      markProgrammaticScroll: () => {
        lastProgrammaticScrollAtRef.current = Date.now();
      },
    }),
    [sessionId],
  );

  return {
    activeId,
    isSpeaking: activeId !== null,
    isLoading: activeId !== null && !isPlaying && !isPaused,
    isPlaying,
    isPaused,
    activeRange,
    autoScrollGuard,
    toggleSpeak,
    stop,
    getSegmentRange,
  };
}
