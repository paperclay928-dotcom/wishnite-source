#!/usr/bin/env node
/**
 * Export the exact embedded SEO registry and sitemap from worker.js.
 *
 * This is a recovery/export utility, not a translation generator. It does not
 * edit worker.js or invent/alter route data. Review and edit source data only
 * after a separately verified translation source has been established.
 *
 * Usage:
 *   node scripts/export-seo-source.mjs [worker.js] [output-directory]
 *
 * Defaults:
 *   input:  ./worker.js
 *   output: ./.seo-source/
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const inputPath = resolve(process.argv[2] || resolve(root, "worker.js"));
const outputDir = resolve(process.argv[3] || resolve(root, ".seo-source"));

function readConstant(source, name) {
  const pattern = new RegExp(
    String.raw`const\\s+${name}\\s*=\\s*["']([A-Za-z0-9+/=]+)["']`
  );
  const match = source.match(pattern);
  if (!match) throw new Error(`Could not find embedded constant ${name}`);
  return gunzipSync(Buffer.from(match[1], "base64")).toString("utf8");
}

const worker = await readFile(inputPath, "utf8");
const registryText = readConstant(worker, "REGISTRY_GZIP_B64");
const sitemapText = readConstant(worker, "SITEMAP_GZIP_B64");
const registry = JSON.parse(registryText);

if (!Array.isArray(registry)) {
  throw new Error("Decoded registry is not a JSON array");
}
const paths = registry.map((row) => row?.path);
if (paths.some((path) => typeof path !== "string" || !path.startsWith("/"))) {
  throw new Error("Registry contains a missing or invalid path");
}
const uniquePaths = new Set(paths);
if (uniquePaths.size !== paths.length) {
  throw new Error("Registry contains duplicate paths; export stopped");
}

const sitemapPaths = [...sitemapText.matchAll(/<loc>[^<]*?\/([^<]*)<\/loc>/g)];
const sitemapCount = (sitemapText.match(/<loc>/g) || []).length;
if (sitemapCount === 0) throw new Error("No sitemap <loc> entries found");

await mkdir(outputDir, { recursive: true });
await writeFile(resolve(outputDir, "registry.json"), JSON.stringify(registry, null, 2) + "\n");
await writeFile(resolve(outputDir, "sitemap.xml"), sitemapText);

const languages = {};
for (const row of registry) {
  const code = String(row.language || row.code || row.locale || "unknown");
  languages[code] = (languages[code] || 0) + 1;
}
const report = {
  registryRecords: registry.length,
  uniqueRegistryPaths: uniquePaths.size,
  sitemapLocEntries: sitemapCount,
  languageCounts: languages,
  files: ["registry.json", "sitemap.xml"],
  note: "Exact extraction from worker.js; not a translation source of truth."
};
await writeFile(resolve(outputDir, "export-report.json"), JSON.stringify(report, null, 2) + "\n");

console.log(JSON.stringify({ outputDir, ...report }, null, 2));
