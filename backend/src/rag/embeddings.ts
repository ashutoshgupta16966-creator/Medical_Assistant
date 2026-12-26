import { GoogleGenAI } from "@google/genai";
import type { LocalTfIdfVocabulary } from "./types.js";

export const DEFAULT_GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
export const DEFAULT_GEMINI_EMBEDDING_DIM = 768;
export const LOCAL_EMBEDDING_MODEL = "tfidf-unigram-bigram-v1";

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "has",
  "have",
  "in",
  "is",
  "it",
  "more",
  "not",
  "of",
  "on",
  "or",
  "than",
  "that",
  "the",
  "this",
  "to",
  "when",
  "with",
  "you",
  "your",
  "my",
  "i",
  "me",
  "can",
  "do",
  "should",
  "what",
  "how",
  "about",
  "very",
  "also",
]);

/**
 * Lightweight normalization keeping medical acronyms/numbers intact
 * (e.g. spo2, b12, d3, hba1c, tsh, ors, att, dots, rx, otc).
 */
function stemToken(token: string): string {
  if (token.length <= 3) return token;
  if (/\d/.test(token)) return token;
  if (token.endsWith("ies") && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith("es") && /(sh|ch|ss|x|z)es$/.test(token)) return token.slice(0, -2);
  if (token.endsWith("s") && !token.endsWith("ss") && !token.endsWith("is") && !token.endsWith("us")) {
    return token.slice(0, -1);
  }
  return token;
}

/**
 * Tokenizes text into unigrams + informative bigrams for retrieval and local TF-IDF vectors.
 */
export function tokenizeText(text: string): { unigrams: string[]; bigrams: string[] } {
  const normalized = text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2010\u2011\u00AD-]/g, " ")
    .replace(/[^a-z0-9\s%<>]/g, " ");

  const rawTokens = normalized
    .split(/\s+/)
    .map((t) => t.replace(/^[%<>]+|[%<>]+$/g, "").trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const unigrams = rawTokens.map(stemToken);
  const bigrams: string[] = [];
  for (let i = 0; i < unigrams.length - 1; i += 1) {
    bigrams.push(`${unigrams[i]}_${unigrams[i + 1]}`);
  }

  return { unigrams, bigrams };
}

function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

/**
 * Computes cosine similarity between two equal-length numeric vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Builds deterministic L2-normalized TF-IDF embeddings (unigrams + bigrams)
 * with zero hash collisions, used when GEMINI_API_KEY is not configured.
 */
export function buildLocalTfIdfEmbeddings(texts: string[]): {
  vocab: LocalTfIdfVocabulary;
  embeddings: number[][];
} {
  const tokenLists = texts.map((text) => {
    const { unigrams, bigrams } = tokenizeText(text);
    return [...unigrams, ...bigrams];
  });

  const df = new Map<string, number>();
  for (const tokens of tokenLists) {
    const unique = new Set(tokens);
    for (const term of unique) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const terms = Array.from(df.keys()).sort();
  const termToIndex = new Map<string, number>();
  terms.forEach((term, idx) => termToIndex.set(term, idx));

  const docCount = texts.length;
  const idf = terms.map((term) => {
    const count = df.get(term) ?? 0;
    return Number((Math.log((docCount + 1) / (count + 1)) + 1).toFixed(6));
  });

  const embeddings = tokenLists.map((tokens) => {
    const vec = new Array<number>(terms.length).fill(0);
    const tf = new Map<string, number>();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
    }
    for (const [term, count] of tf.entries()) {
      const idx = termToIndex.get(term);
      if (idx === undefined) continue;
      // Weight bigrams slightly higher for phrase specificity (e.g. "low_platelet", "night_sweat")
      const phraseBoost = term.includes("_") ? 1.25 : 1;
      vec[idx] = (1 + Math.log(count)) * idf[idx] * phraseBoost;
    }
    return l2Normalize(vec);
  });

  return {
    vocab: {
      terms,
      idf,
      doc_count: docCount,
    },
    embeddings,
  };
}

/**
 * Projects a search query into the exact local TF-IDF vector space saved with the store.
 */
export function embedQueryWithLocalTfIdf(
  query: string,
  vocab: LocalTfIdfVocabulary,
): number[] {
  const { unigrams, bigrams } = tokenizeText(query);
  const tokens = [...unigrams, ...bigrams];
  const termToIndex = new Map<string, number>();
  vocab.terms.forEach((term, idx) => termToIndex.set(term, idx));

  const tf = new Map<string, number>();
  for (const token of tokens) {
    tf.set(token, (tf.get(token) ?? 0) + 1);
  }

  const vec = new Array<number>(vocab.terms.length).fill(0);
  for (const [term, count] of tf.entries()) {
    const idx = termToIndex.get(term);
    if (idx === undefined) continue;
    const phraseBoost = term.includes("_") ? 1.25 : 1;
    vec[idx] = (1 + Math.log(count)) * vocab.idf[idx] * phraseBoost;
  }

  return l2Normalize(vec);
}

function parseRetryDelayMs(err: unknown): number {
  const raw = err instanceof Error ? err.message : String(err);
  const match = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i)
    ?? raw.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (match?.[1]) {
    return Math.ceil(Number(match[1]) * 1000) + 3_000;
  }
  return 60_000;
}

function isRateLimitError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 429) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED");
}

/**
 * Generates dense vector embeddings via Google Gemini (`gemini-embedding-001`).
 * Automatically waits and retries on HTTP 429 free-tier rate limits (e.g. 100 requests/min).
 */
export async function embedTextsWithGemini(
  texts: string[],
  apiKey: string,
  model = process.env.RAG_EMBEDDING_MODEL || DEFAULT_GEMINI_EMBEDDING_MODEL,
  dimensions = Number(process.env.RAG_EMBEDDING_DIM) || DEFAULT_GEMINI_EMBEDDING_DIM,
): Promise<number[][]> {
  const ai = new GoogleGenAI({ apiKey });
  const batchSize = 15;
  const results: number[][] = [];
  const maxRetries = 3;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    let response: Awaited<ReturnType<typeof ai.models.embedContent>> | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        response = await ai.models.embedContent({
          model,
          contents: batch,
          config: {
            outputDimensionality: dimensions,
          },
        });
        break;
      } catch (err) {
        if (isRateLimitError(err) && attempt < maxRetries) {
          const waitMs = parseRetryDelayMs(err);
          console.warn(
            `[rag:embed] Rate limit hit at ${i}/${texts.length} — waiting ${(waitMs / 1000).toFixed(1)}s before retry (${attempt + 1}/${maxRetries})...`,
          );
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          continue;
        }
        throw err;
      }
    }

    const embeddings = response?.embeddings;
    if (!embeddings || embeddings.length !== batch.length) {
      throw new Error(
        `Gemini embedContent returned ${embeddings?.length ?? 0} vectors for batch of ${batch.length}.`,
      );
    }

    for (const item of embeddings) {
      if (!item.values || item.values.length === 0) {
        throw new Error("Gemini embedContent returned an empty embedding vector.");
      }
      results.push(l2Normalize(item.values));
    }

    if (texts.length > batchSize) {
      console.log(`[rag:embed] Progress: ${results.length}/${texts.length}`);
    }
  }

  return results;
}

/**
 * Embeds a single runtime query with Gemini using the same model/dimensions as the store.
 */
export async function embedQueryWithGemini(
  query: string,
  apiKey: string,
  model = DEFAULT_GEMINI_EMBEDDING_MODEL,
  dimensions = DEFAULT_GEMINI_EMBEDDING_DIM,
): Promise<number[]> {
  const vectors = await embedTextsWithGemini([query], apiKey, model, dimensions);
  return vectors[0];
}
