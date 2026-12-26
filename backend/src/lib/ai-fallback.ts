import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";

/**
 * Model tier definition.
 */
export interface ModelTier {
  readonly id: string;
  readonly provider: "anthropic" | "gemini";
}

/**
 * Fallback chain in exact order:
 * 1. gemini-3.8-flash      (Primary)
 * 2. gemini-3.5-flash-lite (Fallback 1 - fast & low cost)
 * 3. claude-sonnet-5-6     (Fallback 2)
 * 4. claude-haiku-5-5      (Fallback 3 - final backup)
 */
export const DEFAULT_FALLBACK_TIERS: readonly ModelTier[] = [
  { id: "gemini-3.8-flash", provider: "gemini" },
  { id: "gemini-3.5-flash-lite", provider: "gemini" },
  { id: "claude-sonnet-5-6", provider: "anthropic" },
  { id: "claude-haiku-5-5", provider: "anthropic" },
];

export const FALLBACK_TIERS = DEFAULT_FALLBACK_TIERS;

/** Per-call timeout for stuck calls (25 seconds). */
export const MODEL_TIMEOUT_MS = 25_000;

/** Stall timeout: fail if no new chunk arrives within 15 seconds. */
export const STALL_TIMEOUT_MS = 15_000;

/**
 * Normalizes Claude model IDs: maps dot notation in version segments to hyphens.
 */
export function normalizeModelId(model: string, provider: "anthropic" | "gemini"): string {
  const trimmed = model.trim();
  if (provider === "anthropic") {
    return trimmed.replace(/claude-([a-z]+)-(\d+)\.(\d+)/i, "claude-$1-$2-$3");
  }
  return trimmed;
}

/**
 * Resolves the active model fallback tiers.
 * Reads optional GEMINI_MODELS or AI_MODELS environment overrides (comma-separated).
 */
export function resolveFallbackTiers(): readonly ModelTier[] {
  const envOverride = process.env.AI_MODELS || process.env.GEMINI_MODELS;
  if (!envOverride || !envOverride.trim()) {
    return DEFAULT_FALLBACK_TIERS;
  }

  const items = envOverride
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  if (items.length === 0) {
    return DEFAULT_FALLBACK_TIERS;
  }

  return items.map((id) => {
    const isClaude = id.toLowerCase().startsWith("claude");
    const provider: "anthropic" | "gemini" = isClaude ? "anthropic" : "gemini";
    return {
      id: normalizeModelId(id, provider),
      provider,
    };
  });
}

/**
 * Joins a previous partial answer and a continuation text cleanly,
 * removing repeated words or partial word completions at the boundary,
 * and repairing spacing.
 */
export function joinContinuation(existing: string, continuation: string): string {
  if (!existing) return continuation;
  if (!continuation) return existing;

  const trimmedContinuation = continuation.trimStart();

  // 1. Check for suffix/prefix character overlap (up to 120 chars)
  const maxOverlap = Math.min(existing.length, trimmedContinuation.length, 120);
  for (let len = maxOverlap; len >= 3; len--) {
    const end = existing.slice(-len).toLowerCase();
    const start = trimmedContinuation.slice(0, len).toLowerCase();
    if (end === start) {
      return existing + trimmedContinuation.slice(len);
    }
  }

  // 2. Check for word boundary overlap
  const existingWords = existing.trimEnd().split(/\s+/);
  const continuationWords = trimmedContinuation.split(/\s+/);

  if (existingWords.length > 0 && continuationWords.length > 0) {
    const lastWordRaw = existingWords[existingWords.length - 1];
    const firstWordRaw = continuationWords[0];
    const lastWordClean = lastWordRaw.replace(/[^\w]/g, "").toLowerCase();
    const firstWordClean = firstWordRaw.replace(/[^\w]/g, "").toLowerCase();

    if (lastWordClean && firstWordClean) {
      if (lastWordClean === firstWordClean) {
        // Repeated word at boundary (e.g. "...take paracetamol" + "paracetamol twice daily")
        const afterFirstWord = trimmedContinuation.slice(firstWordRaw.length).trimStart();
        return `${existing.trimEnd()} ${afterFirstWord}`;
      }
      if (firstWordClean.startsWith(lastWordClean)) {
        // Incomplete word completed (e.g. "...take dehydra" + "dehydration is common")
        const existingWithoutLast = existing.trimEnd().slice(0, -lastWordRaw.length);
        return `${existingWithoutLast}${trimmedContinuation}`;
      }
    }
  }

  // 3. Fix spacing between existing and continuation
  const endsWithWhitespace = /\s$/.test(existing);
  const startsWithPunctuation = /^[\s.,!?;:)}\]"']/.test(continuation);

  if (!endsWithWhitespace && !startsWithPunctuation) {
    return `${existing} ${continuation}`;
  }

  return existing + continuation;
}

/**
 * Builds the continuation instruction prompt for the next tier when partialText exists.
 */
export function buildContinuationInstruction(partialText: string): string {
  return (
    `Here is the answer written so far:\n${partialText}\n\n` +
    `Continue exactly from where it stopped. Do not repeat anything already written. ` +
    `Do not restart, do not apologise, do not mention any error or model change. ` +
    `Keep the same language and style. ` +
    `If the text stopped in the middle of a word or sentence, finish that sentence first.`
  );
}

export interface ImagePayload {
  readonly mimeType: string;
  readonly base64: string;
}

export interface TierLogEntry {
  readonly model: string;
  readonly provider: "anthropic" | "gemini";
  readonly startIso: string;
  readonly endIso: string;
  readonly elapsedMs: number;
  readonly result: "success" | "timeout" | "stalled" | "error" | "empty" | "skipped_no_key";
  readonly errorType?: string;
  readonly errorBody?: string;
  readonly emptyDetails?: string;
  readonly charsCollectedSoFar: number;
  readonly continuationUsed: boolean;
}

export interface FallbackChainOptions {
  readonly systemPrompt: string;
  readonly originalUserPrompt: string;
  readonly imagePayload?: ImagePayload;
  readonly onTierLog?: (log: TierLogEntry) => void;
}

export interface FallbackChainResult {
  readonly text: string;
  readonly completed: boolean;
  readonly totalElapsedMs: number;
  readonly answeredBy?: string;
}

interface StreamAttemptResult {
  readonly completed: boolean;
  readonly text: string;
  readonly failureReason?: "timeout" | "stall" | "error" | "empty";
  readonly error?: unknown;
  readonly emptyDetails?: string;
}

/**
 * Redacts API keys and bearer tokens before logging any error body to Render logs.
 */
function redactSecrets(input: string): string {
  let out = input;
  for (const secret of [process.env.GEMINI_API_KEY, process.env.ANTHROPIC_API_KEY]) {
    if (secret && secret.trim().length > 4) {
      out = out.split(secret.trim()).join("[REDACTED]");
    }
  }
  return out
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/\bsk-[A-Za-z0-9_-]{16,}/g, "[REDACTED]")
    .replace(/AIza[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/([?&]key=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]");
}

/**
 * Extracts a safe, single-line HTTP error response body for Render diagnostics.
 */
export function formatLlmErrorBody(err: unknown, maxLength = 800): string {
  if (!err) return "";

  const rec = typeof err === "object" ? (err as Record<string, unknown>) : null;
  const parts: string[] = [];

  if (rec) {
    if (typeof rec.status === "number") parts.push(`status=${rec.status}`);
    if (typeof rec.requestID === "string" && rec.requestID) parts.push(`requestId=${rec.requestID}`);
    if (rec.error !== undefined && rec.error !== null) {
      try {
        parts.push(`body=${JSON.stringify(rec.error)}`);
      } catch {
        parts.push(`body=${String(rec.error)}`);
      }
    } else if (rec.body !== undefined && rec.body !== null) {
      try {
        parts.push(`body=${typeof rec.body === "string" ? rec.body : JSON.stringify(rec.body)}`);
      } catch {
        parts.push(`body=${String(rec.body)}`);
      }
    }
    if (rec.errorDetails !== undefined && rec.errorDetails !== null) {
      try {
        parts.push(`details=${JSON.stringify(rec.errorDetails)}`);
      } catch {
        parts.push(`details=${String(rec.errorDetails)}`);
      }
    }
  }

  const msg = err instanceof Error ? err.message : String(err);
  if (parts.length === 0 || (msg && !parts.some((p) => p.includes(msg.slice(0, 40))))) {
    parts.push(`message=${msg}`);
  }

  const combined = redactSecrets(parts.join(" | ").replace(/\s+/g, " ").trim());
  return combined.length > maxLength ? `${combined.slice(0, maxLength)}...` : combined;
}

async function streamAnthropic(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  imagePayload: ImagePayload | undefined,
  onChunk: (chunk: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY_MISSING");

  const anthropic = new Anthropic({ apiKey });
  const normalizedModel = normalizeModelId(model, "anthropic");

  let content: Array<
    | { type: "text"; text: string }
    | {
        type: "image";
        source: {
          type: "base64";
          media_type: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
          data: string;
        };
      }
  >;

  if (imagePayload) {
    const validMime =
      imagePayload.mimeType === "image/png" ||
      imagePayload.mimeType === "image/webp" ||
      imagePayload.mimeType === "image/gif"
        ? (imagePayload.mimeType as "image/png" | "image/webp" | "image/gif")
        : ("image/jpeg" as const);

    content = [
      {
        type: "image",
        source: {
          type: "base64",
          media_type: validMime,
          data: imagePayload.base64,
        },
      },
      {
        type: "text",
        text: userPrompt,
      },
    ];
  } else {
    content = [{ type: "text", text: userPrompt }];
  }

  const responseStream = await anthropic.messages.create(
    {
      model: normalizedModel,
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: "user", content }],
      stream: true,
    },
    { signal },
  );

  for await (const chunk of responseStream) {
    if (chunk.type === "content_block_delta" && chunk.delta.type === "text_delta") {
      const text = chunk.delta.text;
      if (text) {
        onChunk(text);
      }
    } else if ((chunk as { type?: string }).type === "error") {
      const streamErr = new Error(
        `Anthropic stream error: ${JSON.stringify(chunk)}`,
      );
      throw streamErr;
    }
  }
}

async function streamGemini(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  imagePayload: ImagePayload | undefined,
  onChunk: (chunk: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY_MISSING");

  const ai = new GoogleGenAI({ apiKey });

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (imagePayload) {
    parts.push({
      inlineData: {
        mimeType: imagePayload.mimeType,
        data: imagePayload.base64,
      },
    });
  }
  parts.push({ text: userPrompt });

  // Omit deprecated sampling params (temperature/topP/topK) for Gemini 3.x compatibility
  const responseStream = await ai.models.generateContentStream({
    model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: systemPrompt,
      abortSignal: signal,
    },
  });

  let chunkCount = 0;
  let blockReason: string | undefined;
  const finishReasons: string[] = [];
  let sawThoughtPart = false;
  let candidatesCount = 0;

  for await (const chunk of responseStream) {
    chunkCount += 1;
    const text = chunk.text;
    if (text) {
      onChunk(text);
    }

    if (chunk.promptFeedback?.blockReason) {
      blockReason = String(chunk.promptFeedback.blockReason);
    }
    if (Array.isArray(chunk.candidates) && chunk.candidates.length > 0) {
      candidatesCount = Math.max(candidatesCount, chunk.candidates.length);
      const first = chunk.candidates[0];
      if (first?.finishReason) {
        finishReasons.push(String(first.finishReason));
      }
      const candParts = first?.content?.parts;
      if (Array.isArray(candParts)) {
        for (const p of candParts) {
          if ((p as { thought?: boolean }).thought) {
            sawThoughtPart = true;
          }
        }
      }
    }
  }

  return `chunks=${chunkCount}, candidates=${candidatesCount}, finish=${JSON.stringify(finishReasons)}, blockReason=${blockReason ?? "none"}, sawThought=${sawThoughtPart}`;
}

async function executeTierWithTimeouts(
  tier: ModelTier,
  systemPrompt: string,
  userPrompt: string,
  imagePayload: ImagePayload | undefined,
): Promise<StreamAttemptResult> {
  const abortController = new AbortController();
  let accumulated = "";
  let failureReason: StreamAttemptResult["failureReason"];
  let overallTimer: NodeJS.Timeout | undefined;
  let stallTimer: NodeJS.Timeout | undefined;

  function resetStallTimer() {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      failureReason = "stall";
      abortController.abort(new Error("STREAM_STALLED"));
    }, STALL_TIMEOUT_MS);
  }

  overallTimer = setTimeout(() => {
    failureReason = "timeout";
    abortController.abort(new Error("CALL_TIMEOUT"));
  }, MODEL_TIMEOUT_MS);

  resetStallTimer();

  const onChunk = (chunk: string) => {
    accumulated += chunk;
    resetStallTimer();
  };

  try {
    let streamMeta = "";
    if (tier.provider === "anthropic") {
      await streamAnthropic(
        tier.id,
        systemPrompt,
        userPrompt,
        imagePayload,
        onChunk,
        abortController.signal,
      );
    } else {
      streamMeta = await streamGemini(
        tier.id,
        systemPrompt,
        userPrompt,
        imagePayload,
        onChunk,
        abortController.signal,
      );
    }

    if (!accumulated || accumulated.trim().length === 0) {
      return {
        completed: false,
        text: "",
        failureReason: "empty",
        emptyDetails: streamMeta || "stream returned no text chunks",
      };
    }

    return { completed: true, text: accumulated };
  } catch (err: unknown) {
    if (!failureReason) {
      failureReason = "error";
    }
    return {
      completed: false,
      text: accumulated,
      failureReason,
      error: err,
    };
  } finally {
    if (overallTimer) clearTimeout(overallTimer);
    if (stallTimer) clearTimeout(stallTimer);
  }
}

/**
 * Executes the multi-model fallback chain across tiers in order.
 * If a tier fails with partialText, continues seamlessly on the next tier.
 */
export async function executeFallbackChain(
  tiers: readonly ModelTier[],
  options: FallbackChainOptions,
): Promise<FallbackChainResult> {
  const requestStart = Date.now();
  let partialText = "";
  let successfullyCompleted = false;
  let answeredBy: string | undefined;

  for (const tier of tiers) {
    const hasKey =
      tier.provider === "anthropic"
        ? Boolean(process.env.ANTHROPIC_API_KEY)
        : Boolean(process.env.GEMINI_API_KEY);

    if (!hasKey) {
      const nowIso = new Date().toISOString();
      options.onTierLog?.({
        model: tier.id,
        provider: tier.provider,
        startIso: nowIso,
        endIso: nowIso,
        elapsedMs: 0,
        result: "skipped_no_key",
        charsCollectedSoFar: partialText.length,
        continuationUsed: partialText.length > 0,
      });
      continue;
    }

    const continuationUsed = partialText.trim().length > 0;
    const promptForTier = continuationUsed
      ? `${options.originalUserPrompt}\n\n${buildContinuationInstruction(partialText)}`
      : options.originalUserPrompt;

    const tierStartDate = new Date();
    const tierStart = Date.now();
    const result = await executeTierWithTimeouts(
      tier,
      options.systemPrompt,
      promptForTier,
      options.imagePayload,
    );
    const tierEndDate = new Date();
    const elapsedMs = Date.now() - tierStart;

    if (result.text && result.text.length > 0) {
      partialText = continuationUsed
        ? joinContinuation(partialText, result.text)
        : result.text;
      answeredBy = tier.id;
    }

    let logResult: TierLogEntry["result"] = "error";
    if (result.completed) {
      logResult = "success";
    } else if (result.failureReason === "timeout") {
      logResult = "timeout";
    } else if (result.failureReason === "stall") {
      logResult = "stalled";
    } else if (result.failureReason === "empty") {
      logResult = "empty";
    }

    let errorType: string | undefined;
    let errorBody: string | undefined;
    if (result.error) {
      const errObj = result.error as { status?: number; name?: string; message?: string };
      if (typeof errObj.status === "number") {
        errorType = `HTTP ${errObj.status}`;
      } else if (errObj.name && errObj.name !== "Error") {
        errorType = errObj.name;
      } else if (errObj.message) {
        errorType = redactSecrets(errObj.message).slice(0, 40);
      } else {
        errorType = "error";
      }
      errorBody = formatLlmErrorBody(result.error);
    }

    options.onTierLog?.({
      model: tier.id,
      provider: tier.provider,
      startIso: tierStartDate.toISOString(),
      endIso: tierEndDate.toISOString(),
      elapsedMs,
      result: logResult,
      errorType,
      errorBody,
      emptyDetails: result.emptyDetails,
      charsCollectedSoFar: partialText.length,
      continuationUsed,
    });

    if (result.completed) {
      successfullyCompleted = true;
      break;
    }
  }

  const totalElapsedMs = Date.now() - requestStart;
  return {
    text: partialText,
    completed: successfullyCompleted,
    totalElapsedMs,
    answeredBy,
  };
}
