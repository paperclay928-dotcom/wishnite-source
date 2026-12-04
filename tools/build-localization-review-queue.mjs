#!/usr/bin/env node
/**
 * Create a translation-review queue without writing or guessing translations.
 * Input:  data/seo-registry.baseline.json
 * Output: data/localization-review-queue.csv
 *         data/localization-review-summary.json
 */
import fs from "node:fs";

const input = "data/seo-registry.baseline.json";
if (!fs.existsSync(input)) throw new Error("Run the baseline extraction first.");
const rows = JSON.parse(fs.readFileSync(input, "utf8"));
if (!Array.isArray(rows) || rows.length !== 3200) throw new Error("Expected 3,200 routes.");

const quote = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
const header = [
  "language_code","language_name","source_occasion","current_localized_name",
  "current_title","current_description","current_url_path",
  "proposed_localized_name","proposed_slug","proposed_url_suffix",
  "review_status","review_note"
];
const queue = rows
  .filter(row => row.code !== "en" && String(row.localizedName || "").trim() === String(row.occasion || "").trim())
  .map(row => ({
    language_code: row.code,
    language_name: row.language || "",
    source_occasion: row.occasion || "",
    current_localized_name: row.localizedName || "",
    current_title: row.title || "",
    current_description: row.description || "",
    current_url_path: row.path || "",
    proposed_localized_name: "",
    proposed_slug: "",
    proposed_url_suffix: "",
    review_status: "translation-needed",
    review_note: "No translation supplied. Review with a fluent speaker; keep current URL unchanged until approved."
  }));

const csv = [
  header.map(quote).join(","),
  ...queue.map(row => header.map(key => quote(row[key])).join(","))
].join("\n") + "\n";
fs.mkdirSync("data", { recursive: true });
fs.writeFileSync("data/localization-review-queue.csv", csv);

const byLanguage = {};
for (const row of queue) byLanguage[row.language_code] = (byLanguage[row.language_code] || 0) + 1;
const summary = {
  generatedAt: new Date().toISOString(),
  totalBaselineRoutes: rows.length,
  nonEnglishRecordsQueued: queue.length,
  countsByLanguage: byLanguage,
  output: "data/localization-review-queue.csv",
  policy: "Review queue only. Proposed translation fields are blank; no route, title, description, or production data is modified."
};
fs.writeFileSync("data/localization-review-summary.json", JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
