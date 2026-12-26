import {
  MongoClient,
  type Collection,
  type Document,
  type Filter,
} from "mongodb";
import type {
  DiseaseDocument,
  DiseaseRecordMetadata,
  MedicineCategory,
} from "./types.js";

export interface MongoConfig {
  uri: string;
  dbName: string;
  collectionName: string;
  vectorIndexName: string;
}

export interface MongoDiseaseDocument {
  text: string;
  embedding: number[];
  metadata: DiseaseRecordMetadata;
  updated_at: string;
}

export interface MongoVectorSearchResult {
  text: string;
  metadata: DiseaseRecordMetadata;
  updated_at?: string;
  score: number;
}

export interface MongoVectorSearchFilter {
  medicine_category?: MedicineCategory;
  source?: string;
}

export interface MongoUpsertSummary {
  matched: number;
  modified: number;
  upserted: number;
  sourceCount: number;
  totalInCollection: number;
  dbName: string;
  collectionName: string;
  vectorIndexName: string;
}

export const UNIQUE_DISEASE_INDEX_NAME = "uq_source_disease_id";

/**
 * Checks whether all required MongoDB Atlas Vector Search environment variables are present.
 */
export function isMongoConfigured(): boolean {
  return Boolean(
    process.env.MONGODB_URI?.trim() &&
      process.env.MONGODB_DB_NAME?.trim() &&
      process.env.MONGODB_COLLECTION_NAME?.trim() &&
      process.env.MONGODB_VECTOR_INDEX_NAME?.trim(),
  );
}

/**
 * Reads MongoDB Atlas configuration strictly from process.env (never hardcoded).
 */
export function getMongoConfig(): MongoConfig {
  const uri = process.env.MONGODB_URI?.trim();
  const dbName = process.env.MONGODB_DB_NAME?.trim();
  const collectionName = process.env.MONGODB_COLLECTION_NAME?.trim();
  const vectorIndexName = process.env.MONGODB_VECTOR_INDEX_NAME?.trim();

  const missing: string[] = [];
  if (!uri) missing.push("MONGODB_URI");
  if (!dbName) missing.push("MONGODB_DB_NAME");
  if (!collectionName) missing.push("MONGODB_COLLECTION_NAME");
  if (!vectorIndexName) missing.push("MONGODB_VECTOR_INDEX_NAME");

  if (missing.length > 0) {
    throw new Error(
      `Missing required MongoDB environment variable(s): ${missing.join(", ")}`,
    );
  }

  return {
    uri: uri!,
    dbName: dbName!,
    collectionName: collectionName!,
    vectorIndexName: vectorIndexName!,
  };
}

/**
 * Returns the exact Atlas Vector Search index JSON definition for this collection.
 */
export function buildAtlasVectorSearchIndexDefinition(dimensions = 768) {
  return {
    fields: [
      {
        type: "vector",
        path: "embedding",
        numDimensions: dimensions,
        similarity: "cosine",
      },
      {
        type: "filter",
        path: "metadata.medicine_category",
      },
      {
        type: "filter",
        path: "metadata.source",
      },
    ],
  };
}

// Reusable singleton connection across requests
let cachedClient: MongoClient | null = null;
let cachedUri = "";
let clientPromise: Promise<MongoClient> | null = null;

/**
 * Returns a connected, reused MongoClient instance.
 * Automatically resets the cached promise on connection failure so subsequent calls can retry.
 */
export async function getMongoClient(): Promise<MongoClient> {
  const { uri } = getMongoConfig();

  if (cachedClient && cachedUri === uri) {
    return cachedClient;
  }

  if (clientPromise && cachedUri === uri) {
    return clientPromise;
  }

  if (cachedClient && cachedUri !== uri) {
    await closeMongoClient();
  }

  const client = new MongoClient(uri, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10_000,
    connectTimeoutMS: 10_000,
  });

  cachedUri = uri;
  clientPromise = client
    .connect()
    .then((connected) => {
      cachedClient = connected;
      return connected;
    })
    .catch((err) => {
      cachedClient = null;
      cachedUri = "";
      clientPromise = null;
      throw err;
    });

  return clientPromise;
}

/**
 * Closes the shared MongoDB connection cleanly (used by CLI scripts and graceful shutdown).
 */
export async function closeMongoClient(): Promise<void> {
  const client = cachedClient;
  cachedClient = null;
  cachedUri = "";
  clientPromise = null;

  if (client) {
    await client.close();
  }
}

/**
 * Returns the typed MongoDB collection configured for disease RAG entries.
 */
export async function getDiseaseCollection(): Promise<{
  collection: Collection<MongoDiseaseDocument>;
  config: MongoConfig;
}> {
  const config = getMongoConfig();
  const client = await getMongoClient();
  const collection = client
    .db(config.dbName)
    .collection<MongoDiseaseDocument>(config.collectionName);

  return { collection, config };
}

/**
 * Creates the unique compound index on { "metadata.source": 1, "metadata.disease_id": 1 } idempotently.
 */
export async function ensureDiseaseIndexes(
  collection: Collection<MongoDiseaseDocument>,
): Promise<void> {
  await collection.createIndex(
    { "metadata.source": 1, "metadata.disease_id": 1 },
    { unique: true, name: UNIQUE_DISEASE_INDEX_NAME },
  );
}

/**
 * Idempotently upserts embedded disease records into MongoDB Atlas without wiping other sources.
 */
export async function upsertDocumentsToMongo(
  documents: DiseaseDocument[],
  expectedDimensions = 768,
): Promise<MongoUpsertSummary> {
  if (documents.length === 0) {
    throw new Error("Cannot upsert empty document list to MongoDB.");
  }

  for (const doc of documents) {
    if (!Array.isArray(doc.embedding) || doc.embedding.length !== expectedDimensions) {
      throw new Error(
        `Document #${doc.metadata.disease_id} (${doc.metadata.source}) has invalid embedding length ` +
          `${doc.embedding?.length ?? 0}; expected ${expectedDimensions}.`,
      );
    }
  }

  const { collection, config } = await getDiseaseCollection();
  await ensureDiseaseIndexes(collection);

  const operations = documents.map((doc) => ({
    updateOne: {
      filter: {
        "metadata.source": doc.metadata.source,
        "metadata.disease_id": doc.metadata.disease_id,
      } as Filter<MongoDiseaseDocument>,
      update: {
        $set: {
          text: doc.text,
          embedding: doc.embedding!,
          metadata: {
            source: doc.metadata.source,
            disease_id: doc.metadata.disease_id,
            disease_name: doc.metadata.disease_name,
            medicine_category: doc.metadata.medicine_category,
            page_number: doc.metadata.page_number,
          },
          updated_at: doc.updated_at,
        },
      },
      upsert: true,
    },
  }));

  const bulkResult = await collection.bulkWrite(operations, { ordered: false });
  const sourceName = documents[0].metadata.source;
  const sourceCount = await collection.countDocuments({
    "metadata.source": sourceName,
  });
  const totalInCollection = await collection.countDocuments();

  return {
    matched: bulkResult.matchedCount,
    modified: bulkResult.modifiedCount,
    upserted: bulkResult.upsertedCount,
    sourceCount,
    totalInCollection,
    dbName: config.dbName,
    collectionName: config.collectionName,
    vectorIndexName: config.vectorIndexName,
  };
}

/**
 * Queries MongoDB Atlas Vector Search using $vectorSearch and returns top-k results with similarity scores.
 */
export async function searchDiseasesWithMongoVectorSearch(
  queryVector: number[],
  topK = 5,
  filters?: MongoVectorSearchFilter,
): Promise<MongoVectorSearchResult[]> {
  const { collection, config } = await getDiseaseCollection();

  const filterClauses: Document[] = [];
  if (filters?.medicine_category) {
    filterClauses.push({
      "metadata.medicine_category": { $eq: filters.medicine_category },
    });
  }
  if (filters?.source) {
    filterClauses.push({
      "metadata.source": { $eq: filters.source },
    });
  }

  const vectorSearchStage: Document = {
    $vectorSearch: {
      index: config.vectorIndexName,
      path: "embedding",
      queryVector,
      numCandidates: Math.max(topK * 15, 100),
      limit: topK,
      ...(filterClauses.length === 1
        ? { filter: filterClauses[0] }
        : filterClauses.length > 1
          ? { filter: { $and: filterClauses } }
          : {}),
    },
  };

  const pipeline: Document[] = [
    vectorSearchStage,
    {
      $project: {
        _id: 0,
        text: 1,
        metadata: 1,
        updated_at: 1,
        score: { $meta: "vectorSearchScore" },
      },
    },
  ];

  const rows = await collection
    .aggregate<MongoVectorSearchResult>(pipeline)
    .toArray();

  return rows;
}
