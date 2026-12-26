export const DISEASE_KB_SOURCE = "105+ Common Diseases RAG Knowledge Base.pdf";

export type MedicineCategory =
  | "OTC"
  | "Rx"
  | "OTC/Rx"
  | "Lifestyle / Screening";

export interface DiseaseRecordMetadata {
  source: string;
  disease_id: number;
  disease_name: string;
  medicine_category: MedicineCategory;
  page_number: number;
}

export interface DiseaseDocument {
  /** Deterministic idempotent key: `${source}::${disease_id}` */
  id: string;
  /** Retrieval-optimized formatted text combining all 4 columns */
  text: string;
  disease_name: string;
  symptoms: string;
  common_medicine: string;
  precautions: string;
  metadata: DiseaseRecordMetadata;
  embedding?: number[];
  embedding_provider?: string;
  embedding_model?: string;
  updated_at: string;
}

export interface LocalTfIdfVocabulary {
  terms: string[];
  idf: number[];
  doc_count: number;
}

export interface KnowledgeBaseStore {
  schema_version: 1;
  updated_at: string;
  embedding_provider: "gemini" | "local-tfidf";
  embedding_model: string;
  dimensions: number;
  /** Stored only when embedding_provider === "local-tfidf" so query vectors match stored doc vectors exactly */
  local_vocab?: LocalTfIdfVocabulary;
  documents: DiseaseDocument[];
}

export interface RetrievalResult {
  document: DiseaseDocument;
  score: number;
  vectorScore: number;
  lexicalScore: number;
  matchMode: "mongodb-vector-search" | "hybrid-gemini" | "hybrid-local" | "lexical";
}

export interface UpsertSummary {
  inserted: number;
  updated: number;
  total: number;
  sources: string[];
}
