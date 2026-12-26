import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build as esbuild } from "esbuild";

const entryArg = process.argv[2];
if (!entryArg) {
  console.error("Usage: node ./scripts/run-ts.mjs <entry.ts> [...args]");
  process.exit(1);
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const entryPath = path.resolve(process.cwd(), entryArg);
const forwardedArgs = process.argv.slice(3);
// Place temp bundle inside scripts/ so Node ESM resolves workspace node_modules cleanly without touching dist/
const tempOut = path.join(
  scriptDir,
  `.tmp-rag-${path.basename(entryArg, ".ts")}-${Date.now()}.mjs`,
);

try {
  await esbuild({
    entryPoints: [entryPath],
    platform: "node",
    bundle: true,
    format: "esm",
    outfile: tempOut,
    external: ["pdfjs-dist", "pdfjs-dist/*", "mongodb", "@google/genai", "@anthropic-ai/sdk", "sharp"],
    logLevel: "warning",
  });

  process.argv = [process.argv[0], entryPath, ...forwardedArgs];
  await import(pathToFileURL(tempOut).href);
} finally {
  await fs.rm(tempOut, { force: true }).catch(() => undefined);
}
