import fs from "node:fs";
import path from "node:path";
import {
  buildLocalTfIdfEmbeddings,
  DEFAULT_GEMINI_EMBEDDING_DIM,
  DEFAULT_GEMINI_EMBEDDING_MODEL,
  embedTextsWithGemini,
  LOCAL_EMBEDDING_MODEL,
} from "./embeddings.js";
import { parseDiseasesPdf, validateParsedDocuments } from "./parser.js";
import {
  loadKnowledgeBaseStore,
  resolveDefaultStorePath,
  saveKnowledgeBaseStore,
  upsertKnowledgeBaseDocuments,
} from "./store.js";
import {
  buildAtlasVectorSearchIndexDefinition,
  closeMongoClient,
  isMongoConfigured,
  upsertDocumentsToMongo,
} from "./mongo.js";
import { DISEASE_KB_SOURCE, type DiseaseDocument } from "./types.js";

function loadOptionalEnvFile(): void {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "backend/.env"),
    path.resolve(process.cwd(), "../.env"),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
      try {
        process.loadEnvFile(envPath);
      } catch {
        // Ignore malformed optional .env file
      }
    }
  }
}

function resolveDefaultPdfPath(): string {
  const cliArg = process.argv[2]?.trim();
  if (cliArg) return path.resolve(cliArg);

  const candidates = [
    path.resolve(process.cwd(), "backend/rag", DISEASE_KB_SOURCE),
    path.resolve(process.cwd(), "rag", DISEASE_KB_SOURCE),
    path.resolve(process.cwd(), "../rag", DISEASE_KB_SOURCE),
  ];

  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error(
      `Could not find "${DISEASE_KB_SOURCE}". Searched:\n${candidates.join("\n")}`,
    );
  }
  return found;
}

async function main(): Promise<void> {
  loadOptionalEnvFile();

  const pdfPath = resolveDefaultPdfPath();
  const storePath = resolveDefaultStorePath();

  console.log(`[rag:ingest] Parsing PDF: ${pdfPath}`);
  const { documents, repairedArtifacts, pageCount } = await parseDiseasesPdf(pdfPath);

  console.log(
    `[rag:ingest] Parsed ${documents.length} rows across ${pageCount} pages. ` +
      `Repaired ${repairedArtifacts.length} encoding/hyphen artifact(s).`,
  );
  for (const fix of repairedArtifacts) {
    console.log(
      `[rag:ingest] Artifact fixed on #${fix.disease_id} (${fix.field}): ` +
        `"${fix.before}" -> "${fix.after}"`,
    );
  }

  validateParsedDocuments(documents, 105);

  const forceLocal = process.env.RAG_EMBEDDING_PROVIDER?.toLowerCase() === "local";
  const geminiKey = !forceLocal ? process.env.GEMINI_API_KEY?.trim() : "";

  let embeddingProvider: "gemini" | "local-tfidf";
  let embeddingModel: string;
  let dimensions: number;
  let localVocab = undefined;
  let embeddedDocs: DiseaseDocument[];

  if (geminiKey) {
    embeddingModel = process.env.RAG_EMBEDDING_MODEL?.trim() || DEFAULT_GEMINI_EMBEDDING_MODEL;
    dimensions = Number(process.env.RAG_EMBEDDING_DIM) || DEFAULT_GEMINI_EMBEDDING_DIM;
    embeddingProvider = "gemini";
    console.log(
      `[rag:ingest] Generating Gemini embeddings (${embeddingModel}, dim=${dimensions}) for ${documents.length} records...`,
    );
    const vectors = await embedTextsWithGemini(
      documents.map((d) => d.text),
      geminiKey,
      embeddingModel,
      dimensions,
    );
    embeddedDocs = documents.map((doc, idx) => ({
      ...doc,
      embedding: vectors[idx],
      embedding_provider: embeddingProvider,
      embedding_model: embeddingModel,
    }));
  } else {
    embeddingProvider = "local-tfidf";
    embeddingModel = LOCAL_EMBEDDING_MODEL;
    console.log(
      `[rag:ingest] GEMINI_API_KEY not set — generating deterministic local TF-IDF embeddings (${embeddingModel}) for ${documents.length} records. ` +
        `Re-run with GEMINI_API_KEY set to upgrade to ${DEFAULT_GEMINI_EMBEDDING_MODEL} vectors idempotently.`,
    );
    const { vocab, embeddings } = buildLocalTfIdfEmbeddings(documents.map((d) => d.text));
    localVocab = vocab;
    dimensions = vocab.terms.length;
    embeddedDocs = documents.map((doc, idx) => ({
      ...doc,
      embedding: embeddings[idx],
      embedding_provider: embeddingProvider,
      embedding_model: embeddingModel,
    }));
  }

  const existingStore = await loadKnowledgeBaseStore(storePath);
  const { store, summary } = upsertKnowledgeBaseDocuments(existingStore, embeddedDocs, {
    embedding_provider: embeddingProvider,
    embedding_model: embeddingModel,
    dimensions,
    local_vocab: localVocab,
  });

  await saveKnowledgeBaseStore(store, storePath);

  const categoryCounts = new Map<string, number>();
  const pageCounts = new Map<number, number>();
  for (const doc of store.documents.filter((d) => d.metadata.source === DISEASE_KB_SOURCE)) {
    categoryCounts.set(
      doc.metadata.medicine_category,
      (categoryCounts.get(doc.metadata.medicine_category) ?? 0) + 1,
    );
    pageCounts.set(
      doc.metadata.page_number,
      (pageCounts.get(doc.metadata.page_number) ?? 0) + 1,
    );
  }

  console.log(`[rag:ingest] Saved store: ${storePath}`);
  console.log(
    `[rag:ingest] Upsert summary: inserted=${summary.inserted}, updated=${summary.updated}, total=${summary.total}`,
  );
  console.log(
    `[rag:ingest] Embedding backend: provider=${store.embedding_provider}, model=${store.embedding_model}, dimensions=${store.dimensions}`,
  );
  console.log(
    `[rag:ingest] Categories:`,
    Object.fromEntries(categoryCounts.entries()),
  );
  console.log(
    `[rag:ingest] Rows per page:`,
    Object.fromEntries(Array.from(pageCounts.entries()).sort((a, b) => a[0] - b[0])),
  );

  // Sync to MongoDB Atlas if configured (requires 768-dim / dense Gemini vectors for Atlas Vector Search)
  if (isMongoConfigured()) {
    if (embeddingProvider !== "gemini") {
      console.warn(
        "[rag:ingest] Skipping MongoDB sync because embeddings are local-tfidf (not Gemini dense vectors). Set GEMINI_API_KEY and re-run.",
      );
    } else {
      console.log(
        `[rag:ingest] Syncing ${embeddedDocs.length} records to MongoDB Atlas (dim=${dimensions})...`,
      );
      const mongoSummary = await upsertDocumentsToMongo(embeddedDocs, dimensions);
      console.log(
        `[rag:ingest] MongoDB upsert complete: db="${mongoSummary.dbName}", collection="${mongoSummary.collectionName}", ` +
          `matched=${mongoSummary.matched}, modified=${mongoSummary.modified}, upserted=${mongoSummary.upserted}, ` +
          `sourceCount=${mongoSummary.sourceCount}, totalInCollection=${mongoSummary.totalInCollection}`,
      );
      console.log(
        `[rag:ingest] Atlas Vector Search index name="${mongoSummary.vectorIndexName}" definition JSON:\n` +
          JSON.stringify(buildAtlasVectorSearchIndexDefinition(dimensions), null, 2),
      );
    }
  } else {
    console.log(
      "[rag:ingest] MongoDB env vars not fully set — skipping MongoDB Atlas sync.",
    );
  }
}

main()
  .catch((err) => {
    console.error("[rag:ingest] Failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeMongoClient().catch(() => undefined);
  });
