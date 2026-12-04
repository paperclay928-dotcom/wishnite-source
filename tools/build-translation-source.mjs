#!/usr/bin/env node
/**
 * Build an editable, lossless translation working file from the extracted
 * production baseline. Existing values are copied verbatim; no translations,
 * slugs, titles, descriptions, or URL suffixes are invented.
 *
 * Usage: node tools/build-translation-source.mjs
 * Input:  data/seo-registry.baseline.json
 * Output: data/seo-translations.source.json
 */
import fs from "node:fs";

const input = "data/seo-registry.baseline.json";
const output = "data/seo-translations.source.json";
if (!fs.existsSync(input)) {
  throw new Error("Missing " + input + ". Run tools/extract-seo-source.mjs first.");
}
const rows = JSON.parse(fs.readFileSync(input, "utf8"));
if (!Array.isArray(rows) || rows.length !== 3200) {
  throw new Error("Expected exactly 3,200 baseline registry rows.");
}

const expectedLanguages = [
  "en","hi","mr","gu","hinglish","ta","te","bn","pa","kn",
  "ml","ur","es","fr","de","pt","it","ar","ja","ko"
];
const languages = [...new Set(rows.map(row => row.code))].sort();
if (expectedLanguages.some(code => !languages.includes(code)) || languages.length !== 20) {
  throw new Error("The baseline must contain the expected 20 language codes.");
}
const occasionKeys = [...new Set(rows.map(row => row.occasion))].sort();
if (occasionKeys.length !== 160) {
  throw new Error("Expected exactly 160 unique source occasions; found " + occasionKeys.length);
}
const pairs = new Set();
const records = rows.map(row => {
  const pair = row.code + "|" + row.occasion;
  if (pairs.has(pair)) throw new Error("Duplicate language/occasion pair: " + pair);
  pairs.add(pair);
  const parts = String(row.path || "").split("/").filter(Boolean);
  const finalPart = parts.at(-1) || "";
  let decoded = finalPart;
  try { decoded = decodeURIComponent(finalPart); } catch {}
  const suffixMatch = decoded.match(/-(messages|mensajes|messaggi|mensagens|nachrichten|संदेश|સંદેશ|செய்திகள்|సందేశాలు|বার্তা|ਸੁਨੇਹੇ|ಸಂದೇಶಗಳು|സന്ദേശങ്ങൾ|پیغامات|メッセージ|메시지)$/u);
  const suffix = suffixMatch ? suffixMatch[1] : "";
  const slug = suffix ? decoded.slice(0, -(suffix.length + 1)) : decoded;
  return {
    id: row.id,
    code: row.code,
    language: row.language,
    occasion: row.occasion,
    localizedName: row.localizedName || "",
    slug,
    urlSuffix: suffix,
    title: row.title || "",
    description: row.description || "",
    currentPath: row.path || "",
    existingTranslationStatus: row.translationStatus || "unspecified",
    reviewStatus: row.localizedName === row.occasion && row.code !== "en"
      ? "needs-translation-review"
      : "needs-native-review"
  };
});
if (pairs.size !== 3200) throw new Error("Expected 3,200 unique language/occasion records.");

const result = {
  formatVersion: 1,
  generatedFrom: "data/seo-registry.baseline.json",
  generatedAt: new Date().toISOString(),
  purpose: "Editable translation working source. Values are copied from the existing registry and are not certified translations.",
  counts: { languages: languages.length, occasions: occasionKeys.length, records: records.length },
  languages: expectedLanguages,
  occasions: occasionKeys,
  records
};
fs.writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result.counts));
