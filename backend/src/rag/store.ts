import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type {
  DiseaseDocument,
  KnowledgeBaseStore,
  LocalTfIdfVocabulary,
  UpsertSummary,
} from "./types.js";

export const DEFAULT_STORE_FILENAME = "knowledge-base.json";

/**
 * Resolves the default RAG JSON store path cleanly from repo root, backend/, or bundled dist/.
 */
export function resolveDefaultStorePath(): string {
  const envStorePath = process.env.RAG_STORE_PATH?.trim();
  if (envStorePath) {
    if (path.isAbsolute(envStorePath)) {
      return envStorePath;
    }

    const envCandidates = [
      path.resolve(process.cwd(), envStorePath),
      path.resolve(process.cwd(), "..", envStorePath),
    ];
    if (typeof __dirname !== "undefined") {
      envCandidates.push(path.resolve(__dirname, "../..", envStorePath));
      envCandidates.push(path.resolve(__dirname, "../../..", envStorePath));
    }

    const foundEnvPath = envCandidates.find((p) => fs.existsSync(p));
    if (foundEnvPath) return foundEnvPath;

    // Avoid creating backend/backend/rag/... when running inside backend/
    if (
      path.basename(process.cwd()).toLowerCase() === "backend" &&
      envStorePath.replace(/\\/g, "/").startsWith("backend/")
    ) {
      return path.resolve(process.cwd(), "..", envStorePath);
    }

    return path.resolve(process.cwd(), envStorePath);
  }

  const candidates = [
    path.resolve(process.cwd(), "backend/rag", DEFAULT_STORE_FILENAME),
    path.resolve(process.cwd(), "rag", DEFAULT_STORE_FILENAME),
    path.resolve(process.cwd(), "../rag", DEFAULT_STORE_FILENAME),
  ];

  // When running bundled server from backend/dist/index.mjs, __dirname is backend/dist
  if (typeof __dirname !== "undefined") {
    candidates.unshift(path.resolve(__dirname, "../rag", DEFAULT_STORE_FILENAME));
  }

  const existing = candidates.find((p) => fs.existsSync(p));
  if (existing) return existing;

  // Fallback for initial write during ingestion
  const backendDir = fs.existsSync(path.resolve(process.cwd(), "backend/rag"))
    ? path.resolve(process.cwd(), "backend/rag")
    : path.resolve(process.cwd(), "rag");

  return path.join(backendDir, DEFAULT_STORE_FILENAME);
}

/**
 * Loads the persisted knowledge base store if present, otherwise returns null.
 */
export async function loadKnowledgeBaseStore(
  storePath = resolveDefaultStorePath(),
): Promise<KnowledgeBaseStore | null> {
  try {
    const raw = await fsp.readFile(storePath, "utf8");
    const parsed = JSON.parse(raw) as KnowledgeBaseStore;
    if (!parsed || !Array.isArray(parsed.documents)) {
      return null;
    }
    return parsed;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

/**
 * Idempotently upserts documents keyed by `source` + `disease_id`.
 * Preserves documents belonging to other sources so existing knowledge base data is never wiped.
 */
export function upsertKnowledgeBaseDocuments(
  existing: KnowledgeBaseStore | null,
  incoming: DiseaseDocument[],
  meta: {
    embedding_provider: "gemini" | "local-tfidf";
    embedding_model: string;
    dimensions: number;
    local_vocab?: LocalTfIdfVocabulary;
  },
): { store: KnowledgeBaseStore; summary: UpsertSummary } {
  const byKey = new Map<string, DiseaseDocument>();

  if (existing) {
    for (const doc of existing.documents) {
      const key = `${doc.metadata.source}::${doc.metadata.disease_id}`;
      byKey.set(key, doc);
    }
  }

  let inserted = 0;
  let updated = 0;

  for (const doc of incoming) {
    const key = `${doc.metadata.source}::${doc.metadata.disease_id}`;
    const normalizedDoc: DiseaseDocument = {
      ...doc,
      id: key,
    };
    if (byKey.has(key)) {
      updated += 1;
    } else {
      inserted += 1;
    }
    byKey.set(key, normalizedDoc);
  }

  const documents = Array.from(byKey.values()).sort((a, b) => {
    const sourceCompare = a.metadata.source.localeCompare(b.metadata.source);
    if (sourceCompare !== 0) return sourceCompare;
    return a.metadata.disease_id - b.metadata.disease_id;
  });

  const sources = Array.from(new Set(documents.map((d) => d.metadata.source))).sort();

  const store: KnowledgeBaseStore = {
    schema_version: 1,
    updated_at: new Date().toISOString(),
    embedding_provider: meta.embedding_provider,
    embedding_model: meta.embedding_model,
    dimensions: meta.dimensions,
    ...(meta.local_vocab ? { local_vocab: meta.local_vocab } : {}),
    documents,
  };

  return {
    store,
    summary: {
      inserted,
      updated,
      total: documents.length,
      sources,
    },
  };
}

export async function saveKnowledgeBaseStore(
  store: KnowledgeBaseStore,
  storePath = resolveDefaultStorePath(),
): Promise<void> {
  await fsp.mkdir(path.dirname(storePath), { recursive: true });
  await fsp.writeFile(storePath, JSON.stringify(store), "utf8");
}
