import fs from "node:fs";
import path from "node:path";
import { closeMongoClient } from "./mongo.js";
import { retrieveDiseaseContext } from "./retriever.js";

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

const DEFAULT_QUERIES = [
  "high fever, severe joint pain, low platelets",
  "persistent cough for more than 2 weeks with night sweats",
  "pain moving from navel to lower right stomach",
];

async function main(): Promise<void> {
  loadOptionalEnvFile();
  const argQuery = process.argv.slice(2).join(" ").trim();
  const queries = argQuery ? [argQuery] : DEFAULT_QUERIES;

  for (const query of queries) {
    console.log(`\n=== Query: "${query}" ===`);
    const results = await retrieveDiseaseContext(query, 3);
    if (results.length === 0) {
      console.log("  No matching entries found.");
      continue;
    }

    for (let i = 0; i < results.length; i += 1) {
      const r = results[i];
      const m = r.document.metadata;
      console.log(
        `  #${i + 1} [score=${r.score.toFixed(4)} | vec=${r.vectorScore.toFixed(4)} | lex=${r.lexicalScore.toFixed(4)} | mode=${r.matchMode}]`,
      );
      console.log(
        `     id=${m.disease_id} | name="${m.disease_name}" | category="${m.medicine_category}" | page=${m.page_number} | source="${m.source}"`,
      );
      console.log(`     text: ${r.document.text}`);
    }
  }
}

main()
  .catch((err) => {
    console.error("[rag:query] Failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeMongoClient().catch(() => undefined);
  });
