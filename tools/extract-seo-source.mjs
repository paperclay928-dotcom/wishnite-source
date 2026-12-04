#!/usr/bin/env node
/**
 * Extract the currently embedded Wishnite SEO registry and sitemap.
 *
 * This is intentionally read-only with respect to worker.js: it does not
 * rewrite routes, translate labels, or generate a deployment bundle.
 *
 * Usage:
 *   node tools/extract-seo-source.mjs
 *
 * Outputs:
 *   data/seo-registry.baseline.json
 *   data/sitemap.baseline.xml
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workerPath = path.join(root, "worker.js");
const worker = fs.readFileSync(workerPath, "utf8");

function readEmbedded(name) {
  const pattern = new RegExp(
    String.raw`const\\s+${name}\\s*=\\s*["']([A-Za-z0-9+/=]+)["']`
  );
  const match = worker.match(pattern);
  if (!match) throw new Error(`Could not find ${name} in worker.js`);
  return zlib.gunzipSync(Buffer.from(match[1], "base64")).toString("utf8");
}

const registryText = readEmbedded("REGISTRY_GZIP_B64");
const sitemapText = readEmbedded("SITEMAP_GZIP_B64");
const registry = JSON.parse(registryText);

if (!Array.isArray(registry)) {
  throw new Error("Embedded registry is not a JSON array");
}

const paths = registry.map((row) => row?.path).filter((value) => typeof value === "string");
const pathSet = new Set(paths);
const duplicatePaths = paths.filter((value, index) => paths.indexOf(value) !== index);
const sitemapPaths = [...sitemapText.matchAll(/<loc>[^<]*<\\/loc>/g)]
  .map((match) => match[0].replace(/^<loc>|<\\/loc>$/g, ""))
  .map((url) => {
    try { return new URL(url).pathname; } catch { return null; }
  })
  .filter(Boolean);
const sitemapSet = new Set(sitemapPaths);
const missingFromSitemap = paths.filter((value) => !sitemapSet.has(value));
const extraInSitemap = sitemapPaths.filter((value) => !pathSet.has(value));
const languageCounts = {};
for (const row of registry) {
  const code = String(row?.code || "unknown");
  languageCounts[code] = (languageCounts[code] || 0) + 1;
}

const report = {
  generatedAt: new Date().toISOString(),
  source: "worker.js embedded gzip/base64 constants",
  registryRows: registry.length,
  uniqueRegistryPaths: pathSet.size,
  sitemapLocations: sitemapPaths.length,
  uniqueSitemapPaths: sitemapSet.size,
  duplicateRegistryPaths: [...new Set(duplicatePaths)],
  duplicateSitemapPaths: [...new Set(sitemapPaths.filter((value, index) => sitemapPaths.indexOf(value) !== index))],
  registryPathsMissingFromSitemap: missingFromSitemap,
  sitemapPathsMissingFromRegistry: [...new Set(extraInSitemap)],
  languageCounts,
  note: "Baseline extraction only. It does not certify translation quality or change production routes."
};

if (report.duplicateRegistryPaths.length ||
    report.duplicateSitemapPaths.length ||
    report.registryPathsMissingFromSitemap.length ||
    report.sitemapPathsMissingFromRegistry.length) {
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
} else {
  fs.mkdirSync(path.join(root, "data"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "data", "seo-registry.baseline.json"),
    JSON.stringify(registry, null, 2) + "\n"
  );
  fs.writeFileSync(
    path.join(root, "data", "sitemap.baseline.xml"),
    sitemapText.endsWith("\n") ? sitemapText : sitemapText + "\n"
  );
  fs.writeFileSync(
    path.join(root, "data", "seo-extraction-report.json"),
    JSON.stringify(report, null, 2) + "\n"
  );
  console.log(JSON.stringify(report, null, 2));
}
