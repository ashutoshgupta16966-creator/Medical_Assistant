import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";

/**
 * Supported AI provider identifiers.
 */
export type AIProvider = "gemini" | "anthropic";

/**
 * Model tier definition in the fallback chain.
 */
export interface ModelTier {
  readonly id: string;
  readonly provider: AIProvider;
  readonly role: "primary" | "fallback_1" | "fallback_2" | "fallback_3" | "custom";
  readonly envVar?: string;
}

/**
 * Single centralized configuration for the interleaved multi-provider fallback chain.
 * Update model IDs or timeouts here (or via environment variables) without touching core logic.
 *
 * Interleaved order (Gemini first, alternating with Claude — never back-to-back same provider):
 * 1. Primary    (gemini):    gemini-3.8-flash      — Google's official replacement for gemini-2.5-pro
 * 2. Fallback 1 (anthropic): claude-sonnet-5-6     — latest stable Claude Sonnet
 * 3. Fallback 2 (gemini):    gemini-3.5-flash-lite — fast, lightweight Gemini backup (gemini-2.5-flash replacement)
 * 4. Fallback 3 (anthropic): claude-haiku-5-5      — latest stable, fastest Claude Haiku backup
 */
export const AI_FALLBACK_CONFIG = {
  /** Strict maximum timeout per model attempt (10 seconds). */
  timeoutMs: 10_000,
  /** Maximum idle time between stream chunks before aborting (capped at timeoutMs). */
  stallTimeoutMs: 10_000,
  /** Default interleaved model IDs. */
  defaultModels: {
    geminiPrimary: "gemini-3.8-flash",
    claudeSonnet: "claude-sonnet-5-6",
    geminiFlash: "gemini-3.5-flash-lite",
    claudeHaiku: "claude-haiku-5-5",
  },
  /** Environment variable names that can override model IDs without code changes. */
  envKeys: {
    geminiPrimary: "GEMINI_PRO_MODEL",
    claudeSonnet: "CLAUDE_SONNET_MODEL",
    geminiFlash: "GEMINI_FLASH_MODEL",
    claudeHaiku: "CLAUDE_HAIKU_MODEL",
    chainOverride: "AI_MODELS",
    legacyGeminiOverride: "GEMINI_MODELS",
  },
} as const;

export const DEFAULT_FALLBACK_TIERS: readonly ModelTier[] = [
  {
    id: AI_FALLBACK_CONFIG.defaultModels.geminiPrimary,
    provider: "gemini",
    role: "primary",
    envVar: AI_FALLBACK_CONFIG.envKeys.geminiPrimary,
  },
  {
    id: AI_FALLBACK_CONFIG.defaultModels.claudeSonnet,
    provider: "anthropic",
    role: "fallback_1",
    envVar: AI_FALLBACK_CONFIG.envKeys.claudeSonnet,
  },
  {
    id: AI_FALLBACK_CONFIG.defaultModels.geminiFlash,
    provider: "gemini",
    role: "fallback_2",
    envVar: AI_FALLBACK_CONFIG.envKeys.geminiFlash,
  },
  {
    id: AI_FALLBACK_CONFIG.defaultModels.claudeHaiku,
    provider: "anthropic",
    role: "fallback_3",
    envVar: AI_FALLBACK_CONFIG.envKeys.claudeHaiku,
  },
];

export const FALLBACK_TIERS = DEFAULT_FALLBACK_TIERS;

/** Per-call strict timeout for each model attempt (10 seconds). */
export const MODEL_TIMEOUT_MS = AI_FALLBACK_CONFIG.timeoutMs;

/** Stall timeout: abort if no new chunk arrives within this window (10 seconds). */
export const STALL_TIMEOUT_MS = AI_FALLBACK_CONFIG.stallTimeoutMs;

/**
 * Normalizes Claude model IDs: maps dot notation in version segments to hyphens.
 */
export function normalizeModelId(model: string, provider: AIProvider): string {
  const trimmed = model.trim();
  if (provider === "anthropic") {
    return trimmed.replace(/claude-([a-z]+)-(\d+)\.(\d+)/i, "claude-$1-$2-$3");
  }
  return trimmed;
}

/**
 * Infers the provider from a model ID string.
 */
export function inferProviderFromModelId(modelId: string): AIProvider {
  return modelId.trim().toLowerCase().startsWith("claude") ? "anthropic" : "gemini";
}

/**
 * Returns true if any two adjacent tiers use the same provider.
 */
export function hasBackToBackProvider(tiers: readonly ModelTier[]): boolean {
  for (let i = 1; i < tiers.length; i += 1) {
    if (tiers[i].provider === tiers[i - 1].provider) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves the active model fallback tiers.
 *
 * Precedence:
 * 1. Full comma-separated override via `AI_MODELS` (or legacy `GEMINI_MODELS`)
 * 2. Per-slot overrides via `GEMINI_PRO_MODEL`, `CLAUDE_SONNET_MODEL`,
 *    `GEMINI_FLASH_MODEL`, `CLAUDE_HAIKU_MODEL`
 * 3. `AI_FALLBACK_CONFIG.defaultModels`
 */
export function resolveFallbackTiers(
  env: NodeJS.ProcessEnv = process.env,
): readonly ModelTier[] {
  const envOverride =
    env[AI_FALLBACK_CONFIG.envKeys.chainOverride] ||
    env[AI_FALLBACK_CONFIG.envKeys.legacyGeminiOverride];

  if (envOverride && envOverride.trim()) {
    const items = envOverride
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean);

    if (items.length > 0) {
      const tiers: ModelTier[] = items.map((id) => {
        const provider = inferProviderFromModelId(id);
        return {
          id: normalizeModelId(id, provider),
          provider,
          role: "custom",
        };
      });

      if (hasBackToBackProvider(tiers)) {
        console.warn(
          `[ai-fallback] Configured ${AI_FALLBACK_CONFIG.envKeys.chainOverride} override has back-to-back tiers from the same provider: [${tiers
            .map((t) => `${t.id}(${t.provider})`)
            .join(" -> ")}]. Interleaving gemini and anthropic is recommended for cross-provider reliability.`,
        );
      }

      return tiers;
    }
  }

  const resolveSlot = (envVar: string, fallbackId: string, provider: AIProvider): string => {
    const value = env[envVar]?.trim();
    return normalizeModelId(value || fallbackId, provider);
  };

  return [
    {
      id: resolveSlot(
        AI_FALLBACK_CONFIG.envKeys.geminiPrimary,
        AI_FALLBACK_CONFIG.defaultModels.geminiPrimary,
        "gemini",
      ),
      provider: "gemini",
      role: "primary",
      envVar: AI_FALLBACK_CONFIG.envKeys.geminiPrimary,
    },
    {
      id: resolveSlot(
        AI_FALLBACK_CONFIG.envKeys.claudeSonnet,
        AI_FALLBACK_CONFIG.defaultModels.claudeSonnet,
        "anthropic",
      ),
      provider: "anthropic",
      role: "fallback_1",
      envVar: AI_FALLBACK_CONFIG.envKeys.claudeSonnet,
    },
    {
      id: resolveSlot(
        AI_FALLBACK_CONFIG.envKeys.geminiFlash,
        AI_FALLBACK_CONFIG.defaultModels.geminiFlash,
        "gemini",
      ),
      provider: "gemini",
      role: "fallback_2",
      envVar: AI_FALLBACK_CONFIG.envKeys.geminiFlash,
    },
    {
      id: resolveSlot(
        AI_FALLBACK_CONFIG.envKeys.claudeHaiku,
        AI_FALLBACK_CONFIG.defaultModels.claudeHaiku,
        "anthropic",
      ),
      provider: "anthropic",
      role: "fallback_3",
      envVar: AI_FALLBACK_CONFIG.envKeys.claudeHaiku,
    },
  ];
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
        const afterFirstWord = trimmedContinuation.slice(firstWordRaw.length).trimStart();
        return `${existing.trimEnd()} ${afterFirstWord}`;
      }
      if (firstWordClean.startsWith(lastWordClean)) {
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
 * Normalizes model text output across providers so callers receive a consistent format.
 */
export function normalizeModelOutput(text: string): string {
  if (!text) return "";
  return text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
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

export interface FallbackMessage {
  readonly role: "user" | "assistant";
  readonly content: string;
}

export interface TierLogEntry {
  readonly model: string;
  readonly provider: AIProvider;
  readonly startIso: string;
  readonly endIso: string;
  readonly elapsedMs: number;
  readonly latencyMs: number;
  readonly result: "success" | "timeout" | "stalled" | "error" | "empty" | "skipped_no_key";
  readonly errorCode?: number | string;
  readonly errorType?: string;
  readonly errorBody?: string;
  readonly emptyDetails?: string;
  readonly charsCollectedSoFar: number;
  readonly continuationUsed: boolean;
}

export interface FallbackChainOptions {
  readonly systemPrompt: string;
  readonly originalUserPrompt?: string;
  readonly messages?: readonly FallbackMessage[];
  readonly imagePayload?: ImagePayload;
  readonly timeoutMs?: number;
  readonly onTierLog?: (log: TierLogEntry) => void;
}

export interface GenerateWithFallbackInput extends FallbackChainOptions {
  readonly tiers?: readonly ModelTier[];
}

export interface FallbackChainResult {
  readonly text: string;
  readonly completed: boolean;
  readonly totalElapsedMs: number;
  readonly answeredBy?: string;
  readonly answeredProvider?: AIProvider;
  readonly attempts: readonly TierLogEntry[];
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
 * Extracts a structured error code (HTTP status, network code, timeout, etc.) for logs.
 */
export function extractErrorInfo(
  err: unknown,
  failureReason?: StreamAttemptResult["failureReason"],
): { errorCode?: number | string; errorType?: string; errorBody?: string } {
  if (failureReason === "timeout") {
    return {
      errorCode: "TIMEOUT",
      errorType: "timeout",
      errorBody: err ? formatLlmErrorBody(err) : undefined,
    };
  }
  if (failureReason === "stall") {
    return {
      errorCode: "STALLED",
      errorType: "stalled",
      errorBody: err ? formatLlmErrorBody(err) : undefined,
    };
  }
  if (failureReason === "empty") {
    return {
      errorCode: "EMPTY",
      errorType: "empty",
    };
  }
  if (!err) {
    return {};
  }

  const errObj = err as {
    status?: number;
    statusCode?: number;
    code?: string | number;
    name?: string;
    message?: string;
    cause?: { code?: string };
  };

  const httpStatus =
    typeof errObj.status === "number"
      ? errObj.status
      : typeof errObj.statusCode === "number"
        ? errObj.statusCode
        : undefined;

  let errorCode: number | string | undefined = httpStatus;
  let errorType: string | undefined;

  if (typeof httpStatus === "number") {
    errorType = `HTTP ${httpStatus}`;
  } else if (errObj.code !== undefined && errObj.code !== null && String(errObj.code).trim()) {
    errorCode = String(errObj.code);
    errorType = String(errObj.code);
  } else if (errObj.cause?.code) {
    errorCode = String(errObj.cause.code);
    errorType = String(errObj.cause.code);
  } else if (
    typeof errObj.message === "string" &&
    /fetch failed|network|econnreset|etimedout|enotfound|socket hang up/i.test(errObj.message)
  ) {
    errorCode = "NETWORK_ERROR";
    errorType = "network_error";
  } else if (errObj.name && errObj.name !== "Error") {
    errorCode = errObj.name;
    errorType = errObj.name;
  } else if (errObj.message) {
    errorCode = "ERROR";
    errorType = redactSecrets(errObj.message).slice(0, 40);
  } else {
    errorCode = "ERROR";
    errorType = "error";
  }

  return {
    errorCode,
    errorType,
    errorBody: formatLlmErrorBody(err),
  };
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

/**
 * Normalizes prompt or message history into a non-empty message list ending with a user turn.
 */
function buildMessagesForTier(
  options: FallbackChainOptions,
  continuationInstruction?: string,
): FallbackMessage[] {
  const base: FallbackMessage[] =
    options.messages && options.messages.length > 0
      ? options.messages.map((m) => ({ role: m.role, content: m.content }))
      : [{ role: "user", content: options.originalUserPrompt ?? "" }];

  if (!continuationInstruction) {
    return base;
  }

  const last = base[base.length - 1];
  if (last && last.role === "user") {
    return [
      ...base.slice(0, -1),
      { role: "user", content: `${last.content}\n\n${continuationInstruction}` },
    ];
  }

  return [...base, { role: "user", content: continuationInstruction }];
}

async function streamAnthropic(
  model: string,
  systemPrompt: string,
  messages: readonly FallbackMessage[],
  imagePayload: ImagePayload | undefined,
  timeoutMs: number,
  onChunk: (chunk: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY_MISSING");

  // maxRetries: 0 ensures immediate failover to the next interleaved provider instead of retrying Anthropic back-to-back.
  const anthropic = new Anthropic({ apiKey, maxRetries: 0, timeout: timeoutMs });
  const normalizedModel = normalizeModelId(model, "anthropic");

  type AnthropicBlock =
    | { type: "text"; text: string }
    | {
        type: "image";
        source: {
          type: "base64";
          media_type: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
          data: string;
        };
      };

  const validMime =
    imagePayload &&
    (imagePayload.mimeType === "image/png" ||
      imagePayload.mimeType === "image/webp" ||
      imagePayload.mimeType === "image/gif")
      ? (imagePayload.mimeType as "image/png" | "image/webp" | "image/gif")
      : ("image/jpeg" as const);

  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }

  const anthropicMessages: Array<{
    role: "user" | "assistant";
    content: string | AnthropicBlock[];
  }> = messages.map((msg, idx) => {
    if (imagePayload && idx === lastUserIdx) {
      return {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: validMime,
              data: imagePayload.base64,
            },
          },
          { type: "text", text: msg.content },
        ],
      };
    }
    return { role: msg.role, content: msg.content };
  });

  if (imagePayload && lastUserIdx === -1) {
    anthropicMessages.push({
      role: "user",
      content: [
        {
          type: "image",
          source: {
            type: "base64",
            media_type: validMime,
            data: imagePayload.base64,
          },
        },
        { type: "text", text: "" },
      ],
    });
  }

  // Omit deprecated sampling params (temperature/top_p/top_k) for Claude 5.x compatibility.
  const responseStream = await anthropic.messages.create(
    {
      model: normalizedModel,
      max_tokens: 4096,
      system: systemPrompt,
      messages: anthropicMessages,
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
      throw new Error(`Anthropic stream error: ${JSON.stringify(chunk)}`);
    }
  }
}

async function streamGemini(
  model: string,
  systemPrompt: string,
  messages: readonly FallbackMessage[],
  imagePayload: ImagePayload | undefined,
  timeoutMs: number,
  onChunk: (chunk: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY_MISSING");

  // retryOptions.attempts = 1 disables internal SDK retries so failover immediately advances to Claude.
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
      retryOptions: { attempts: 1 },
    },
  });

  type GeminiPart =
    | { text: string }
    | { inlineData: { mimeType: string; data: string } };

  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }

  const contents: Array<{ role: "user" | "model"; parts: GeminiPart[] }> = messages.map(
    (msg, idx) => {
      const parts: GeminiPart[] = [];
      if (imagePayload && idx === lastUserIdx) {
        parts.push({
          inlineData: {
            mimeType: imagePayload.mimeType,
            data: imagePayload.base64,
          },
        });
      }
      parts.push({ text: msg.content });
      return {
        role: msg.role === "assistant" ? "model" : "user",
        parts,
      };
    },
  );

  if (imagePayload && lastUserIdx === -1) {
    contents.push({
      role: "user",
      parts: [
        {
          inlineData: {
            mimeType: imagePayload.mimeType,
            data: imagePayload.base64,
          },
        },
        { text: "" },
      ],
    });
  }

  // Omit deprecated sampling params (temperature/topP/topK) for Gemini 3.x+/4.x compatibility.
  const responseStream = await ai.models.generateContentStream({
    model,
    contents,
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
  messages: readonly FallbackMessage[],
  imagePayload: ImagePayload | undefined,
  timeoutMs: number,
): Promise<StreamAttemptResult> {
  const abortController = new AbortController();
  let accumulated = "";
  let failureReason: StreamAttemptResult["failureReason"];
  let overallTimer: NodeJS.Timeout | undefined;
  let stallTimer: NodeJS.Timeout | undefined;

  const effectiveStallMs = Math.min(AI_FALLBACK_CONFIG.stallTimeoutMs, timeoutMs);

  function resetStallTimer() {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      failureReason = "stall";
      abortController.abort(new Error("STREAM_STALLED"));
    }, effectiveStallMs);
  }

  overallTimer = setTimeout(() => {
    failureReason = "timeout";
    abortController.abort(new Error(`CALL_TIMEOUT_${timeoutMs}MS`));
  }, timeoutMs);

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
        messages,
        imagePayload,
        timeoutMs,
        onChunk,
        abortController.signal,
      );
    } else {
      streamMeta = await streamGemini(
        tier.id,
        systemPrompt,
        messages,
        imagePayload,
        timeoutMs,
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
 * Executes the multi-model interleaved fallback chain across tiers in order.
 * Fails over immediately (no delay) on 429, 5xx, network errors, timeouts,
 * stalls, empty responses, or provider/billing errors.
 * If a tier fails after emitting partialText, seamlessly continues on the next tier.
 */
export async function executeFallbackChain(
  tiers: readonly ModelTier[],
  options: FallbackChainOptions,
): Promise<FallbackChainResult> {
  const requestStart = Date.now();
  const timeoutMs = options.timeoutMs ?? AI_FALLBACK_CONFIG.timeoutMs;
  const attempts: TierLogEntry[] = [];
  let partialText = "";
  let successfullyCompleted = false;
  let answeredBy: string | undefined;
  let answeredProvider: AIProvider | undefined;

  for (const tier of tiers) {
    const hasKey =
      tier.provider === "anthropic"
        ? Boolean(process.env.ANTHROPIC_API_KEY)
        : Boolean(process.env.GEMINI_API_KEY);

    if (!hasKey) {
      const nowIso = new Date().toISOString();
      const entry: TierLogEntry = {
        model: tier.id,
        provider: tier.provider,
        startIso: nowIso,
        endIso: nowIso,
        elapsedMs: 0,
        latencyMs: 0,
        result: "skipped_no_key",
        errorCode: "NO_API_KEY",
        charsCollectedSoFar: partialText.length,
        continuationUsed: partialText.length > 0,
      };
      attempts.push(entry);
      options.onTierLog?.(entry);
      continue;
    }

    const continuationUsed = partialText.trim().length > 0;
    const messagesForTier = buildMessagesForTier(
      options,
      continuationUsed ? buildContinuationInstruction(partialText) : undefined,
    );

    const tierStartDate = new Date();
    const tierStart = Date.now();
    const result = await executeTierWithTimeouts(
      tier,
      options.systemPrompt,
      messagesForTier,
      options.imagePayload,
      timeoutMs,
    );
    const tierEndDate = new Date();
    const elapsedMs = Date.now() - tierStart;

    if (result.text && result.text.length > 0) {
      partialText = continuationUsed
        ? joinContinuation(partialText, result.text)
        : result.text;
      answeredBy = tier.id;
      answeredProvider = tier.provider;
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

    const { errorCode, errorType, errorBody } = extractErrorInfo(
      result.error,
      result.failureReason,
    );

    const entry: TierLogEntry = {
      model: tier.id,
      provider: tier.provider,
      startIso: tierStartDate.toISOString(),
      endIso: tierEndDate.toISOString(),
      elapsedMs,
      latencyMs: elapsedMs,
      result: logResult,
      errorCode,
      errorType,
      errorBody,
      emptyDetails: result.emptyDetails,
      charsCollectedSoFar: partialText.length,
      continuationUsed,
    };
    attempts.push(entry);
    options.onTierLog?.(entry);

    if (result.completed) {
      successfullyCompleted = true;
      break;
    }
  }

  const totalElapsedMs = Date.now() - requestStart;
  return {
    text: normalizeModelOutput(partialText),
    completed: successfullyCompleted,
    totalElapsedMs,
    answeredBy,
    answeredProvider,
    attempts,
  };
}

/**
 * Clean modular entry point for calling the interleaved multi-provider fallback chain.
 * Accepts prompt or message history (plus optional imagePayload) and returns
 * normalized output along with metadata indicating which model/provider answered.
 */
export async function generateWithFallback(
  input: GenerateWithFallbackInput,
): Promise<FallbackChainResult> {
  const tiers = input.tiers ?? resolveFallbackTiers();
  const timeoutMs = input.timeoutMs ?? AI_FALLBACK_CONFIG.timeoutMs;
  const onTierLog =
    input.onTierLog ??
    ((log: TierLogEntry) => {
      if (log.result === "timeout") {
        console.warn(
          `[Chat] Tier ${log.model} timed out after ${timeoutMs}ms — switching to next tier`,
        );
        return;
      }
      console.log(
        `[ai-fallback] Model: ${log.model} (${log.provider}) | ` +
          `Result: ${log.result}${log.errorCode !== undefined ? ` [${log.errorCode}]` : ""} | ` +
          `Latency: ${log.latencyMs}ms | Chars: ${log.charsCollectedSoFar}` +
          (log.errorBody ? ` | ErrorBody: ${log.errorBody}` : "") +
          (log.emptyDetails ? ` | EmptyDetails: ${log.emptyDetails}` : ""),
      );
    });

  return executeFallbackChain(tiers, {
    systemPrompt: input.systemPrompt,
    originalUserPrompt: input.originalUserPrompt,
    messages: input.messages,
    imagePayload: input.imagePayload,
    timeoutMs,
    onTierLog,
  });
}
