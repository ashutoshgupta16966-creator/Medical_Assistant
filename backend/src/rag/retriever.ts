import fs from "node:fs";
import {
  cosineSimilarity,
  DEFAULT_GEMINI_EMBEDDING_DIM,
  DEFAULT_GEMINI_EMBEDDING_MODEL,
  embedQueryWithGemini,
  embedQueryWithLocalTfIdf,
  tokenizeText,
} from "./embeddings.js";
import {
  isMongoConfigured,
  searchDiseasesWithMongoVectorSearch,
  type MongoVectorSearchFilter,
} from "./mongo.js";
import { resolveDefaultStorePath } from "./store.js";
import type { DiseaseDocument, KnowledgeBaseStore, RetrievalResult } from "./types.js";

/**
 * Safety guardrails preserved from the 105+ Common Diseases RAG Knowledge Base PDF.
 * Included whenever the assistant answers using retrieved entries from this dataset.
 */
export const RAG_SAFETY_SYSTEM_RULES = `Safety Guardrails for Disease Knowledge Base Reference:
- All information from the retrieved knowledge base is strictly for educational and reference use, NOT a medical diagnosis or prescription.
- Whenever a retrieved entry is marked (Rx) or its medicine_category is "Rx" or "OTC/Rx", explicitly state that those medicines require a licensed doctor's prescription.
- Explicitly warn users never to self-medicate antibiotics, steroids, or chronic disease drugs.
- For emergency or red-flag symptoms — including confusion in heat stroke, bleeding in dengue, SpO2 < 94%, suspected appendicitis (pain moving from navel to lower-right stomach with fever/vomiting), fainting in hypoglycemia, chest pain, severe breathlessness, or severe allergic swelling — clearly urge calling India emergency services **108** or **112** immediately or going to the nearest emergency room.
- Ground answers accurately in the retrieved reference entries without inventing dosages or overriding emergency advice.`;

let cachedStore: KnowledgeBaseStore | null = null;
let cachedPath = "";
let cachedMtimeMs = -1;

function loadStoreCached(): KnowledgeBaseStore | null {
  const storePath = resolveDefaultStorePath();
  try {
    const stat = fs.statSync(storePath);
    if (
      cachedStore &&
      cachedPath === storePath &&
      cachedMtimeMs === stat.mtimeMs
    ) {
      return cachedStore;
    }
    const raw = fs.readFileSync(storePath, "utf8");
    const parsed = JSON.parse(raw) as KnowledgeBaseStore;
    if (!parsed || !Array.isArray(parsed.documents)) {
      return null;
    }
    cachedStore = parsed;
    cachedPath = storePath;
    cachedMtimeMs = stat.mtimeMs;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Computes normalized BM25-inspired lexical overlap + bigram bonus so specific
 * medical symptoms (e.g. "low platelets", "night sweats", "lower-right") score sharply.
 */
function computeLexicalScore(
  queryUnigrams: string[],
  queryBigrams: string[],
  docText: string,
  diseaseName: string,
  symptoms: string,
  idfLookup: Map<string, number>,
): number {
  if (queryUnigrams.length === 0) return 0;

  const { unigrams: docUnigrams, bigrams: docBigrams } = tokenizeText(docText);
  const nameTokens = new Set(tokenizeText(diseaseName).unigrams);
  const symptomTokens = new Set(tokenizeText(symptoms).unigrams);

  const tf = new Map<string, number>();
  for (const t of docUnigrams) tf.set(t, (tf.get(t) ?? 0) + 1);
  const docBigramSet = new Set(docBigrams);

  const k1 = 1.5;
  const b = 0.75;
  const avgDocLen = 28;
  const docLen = Math.max(docUnigrams.length, 1);

  let rawScore = 0;
  let maxPossible = 0;
  const uniqueQuery = Array.from(new Set(queryUnigrams));

  for (const q of uniqueQuery) {
    const idf = idfLookup.get(q) ?? 1;
    const freq = tf.get(q) ?? 0;
    maxPossible += idf * 1.4;

    if (freq > 0) {
      const bm25 = (freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (docLen / avgDocLen)));
      let fieldBoost = 1;
      if (nameTokens.has(q)) fieldBoost += 0.35;
      if (symptomTokens.has(q)) fieldBoost += 0.25;
      rawScore += idf * Math.min(bm25, 1.4) * fieldBoost;
    }
  }

  let bigramHits = 0;
  const uniqueBigrams = Array.from(new Set(queryBigrams));
  for (const bg of uniqueBigrams) {
    if (docBigramSet.has(bg)) bigramHits += 1;
  }
  const bigramRatio = uniqueBigrams.length > 0 ? bigramHits / uniqueBigrams.length : 0;

  const normalizedBm25 = maxPossible > 0 ? Math.min(1, rawScore / maxPossible) : 0;
  return Math.min(1, normalizedBm25 * 0.75 + bigramRatio * 0.25);
}

function parseStructuredTextFields(text: string): {
  symptoms: string;
  common_medicine: string;
  precautions: string;
} {
  const symptomsMatch = text.match(/Symptoms:\s*(.*?)\s*\|\s*Common Medicine:/i);
  const medicineMatch = text.match(/Common Medicine:\s*(.*?)\s*\|\s*Precautions:/i);
  const precautionsMatch = text.match(/Precautions:\s*(.*)$/i);
  return {
    symptoms: symptomsMatch?.[1]?.trim() ?? "",
    common_medicine: medicineMatch?.[1]?.trim() ?? "",
    precautions: precautionsMatch?.[1]?.trim() ?? "",
  };
}

/**
 * Retrieves the top-k most relevant disease records using MongoDB Atlas `$vectorSearch`
 * when configured (falling back cleanly to the local JSON store if MongoDB or the vector
 * index is unavailable). Never throws when the store is absent—returns [] gracefully.
 */
export async function retrieveDiseaseContext(
  query: string,
  topK = 5,
  filters?: MongoVectorSearchFilter,
): Promise<RetrievalResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  // 1. Primary path: MongoDB Atlas Vector Search ($vectorSearch)
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (isMongoConfigured() && geminiKey) {
    const embeddingModel =
      process.env.RAG_EMBEDDING_MODEL?.trim() || DEFAULT_GEMINI_EMBEDDING_MODEL;
    const embeddingDim =
      Number(process.env.RAG_EMBEDDING_DIM) || DEFAULT_GEMINI_EMBEDDING_DIM;

    try {
      const queryVector = await embedQueryWithGemini(
        trimmed,
        geminiKey,
        embeddingModel,
        embeddingDim,
      );
      const mongoRows = await searchDiseasesWithMongoVectorSearch(
        queryVector,
        topK,
        filters,
      );

      if (mongoRows.length > 0) {
        return mongoRows.map((row) => {
          const fields = parseStructuredTextFields(row.text);
          const document: DiseaseDocument = {
            id: `${row.metadata.source}::${row.metadata.disease_id}`,
            text: row.text,
            disease_name: row.metadata.disease_name,
            symptoms: fields.symptoms,
            common_medicine: fields.common_medicine,
            precautions: fields.precautions,
            metadata: row.metadata,
            updated_at: row.updated_at ?? "",
          };
          const score = Number((row.score ?? 0).toFixed(4));
          return {
            document,
            score,
            vectorScore: score,
            lexicalScore: 0,
            matchMode: "mongodb-vector-search",
          };
        });
      }

      console.warn(
        "[rag] MongoDB $vectorSearch returned 0 results (ensure the Atlas Vector Search index exists and is Active). Falling back to local store.",
      );
    } catch (err) {
      console.warn(
        "[rag] MongoDB $vectorSearch failed; falling back to local store:",
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  // 2. Fallback path: Local knowledge-base.json hybrid retrieval
  const store = loadStoreCached();
  if (!store || store.documents.length === 0) return [];

  const candidateDocs = store.documents.filter((doc) => {
    if (filters?.medicine_category && doc.metadata.medicine_category !== filters.medicine_category) {
      return false;
    }
    if (filters?.source && doc.metadata.source !== filters.source) {
      return false;
    }
    return true;
  });
  if (candidateDocs.length === 0) return [];

  const { unigrams: queryUnigrams, bigrams: queryBigrams } = tokenizeText(trimmed);

  // Build IDF lookup across current corpus for BM25 lexical scoring
  const df = new Map<string, number>();
  for (const doc of candidateDocs) {
    const uniqueTerms = new Set(tokenizeText(doc.text).unigrams);
    for (const term of uniqueTerms) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }
  const docCount = candidateDocs.length;
  const idfLookup = new Map<string, number>();
  for (const [term, count] of df.entries()) {
    idfLookup.set(term, Math.log((docCount + 1) / (count + 1)) + 1);
  }

  let queryVector: number[] | null = null;
  let matchMode: RetrievalResult["matchMode"] = "lexical";

  if (
    store.embedding_provider === "gemini" &&
    process.env.GEMINI_API_KEY?.trim()
  ) {
    try {
      queryVector = await embedQueryWithGemini(
        trimmed,
        process.env.GEMINI_API_KEY.trim(),
        store.embedding_model,
        store.dimensions,
      );
      matchMode = "hybrid-gemini";
    } catch (err) {
      console.warn(
        "[rag] Gemini query embedding failed; falling back to lexical retrieval:",
        err instanceof Error ? err.message : String(err),
      );
    }
  } else if (store.embedding_provider === "local-tfidf" && store.local_vocab) {
    queryVector = embedQueryWithLocalTfIdf(trimmed, store.local_vocab);
    matchMode = "hybrid-local";
  }

  const scored: RetrievalResult[] = candidateDocs.map((doc) => {
    const vectorScore =
      queryVector &&
      doc.embedding &&
      doc.embedding.length === queryVector.length &&
      doc.embedding_provider === store.embedding_provider
        ? Math.max(0, cosineSimilarity(queryVector, doc.embedding))
        : 0;

    const lexicalScore = computeLexicalScore(
      queryUnigrams,
      queryBigrams,
      doc.text,
      doc.disease_name,
      doc.symptoms,
      idfLookup,
    );

    const score =
      matchMode === "hybrid-gemini"
        ? vectorScore * 0.65 + lexicalScore * 0.35
        : matchMode === "hybrid-local"
          ? vectorScore * 0.55 + lexicalScore * 0.45
          : lexicalScore;

    return {
      document: doc,
      score: Number(score.toFixed(4)),
      vectorScore: Number(vectorScore.toFixed(4)),
      lexicalScore: Number(lexicalScore.toFixed(4)),
      matchMode,
    };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * Formats retrieved disease chunks into a concise reference block for LLM prompting.
 */
export function buildRagContextBlock(results: RetrievalResult[]): string {
  if (results.length === 0) return "";

  const entries = results.map(({ document: doc, score }) => {
    const m = doc.metadata;
    const rxNote =
      m.medicine_category === "Rx" || m.medicine_category === "OTC/Rx"
        ? " [PRESCRIPTION REQUIRED - (Rx)]"
        : "";
    return `- [#${m.disease_id} | Page ${m.page_number} | Category: ${m.medicine_category}${rxNote} | Relevance: ${score.toFixed(3)}] ${doc.text}`;
  });

  return (
    `Retrieved medical reference entries (educational/reference use only; ` +
    `flag any Rx items as requiring a licensed doctor's prescription, warn against ` +
    `self-medicating antibiotics/steroids/chronic drugs, and advise calling India emergency ` +
    `numbers 108 or 112 for red-flag/emergency symptoms):\n` +
    entries.join("\n")
  );
}
