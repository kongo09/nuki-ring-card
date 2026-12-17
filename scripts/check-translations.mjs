// Fails when a language file in src/translations does not match en.json:
// a key missing, a key too many, an empty string, or different placeholders.
// Part of `npm run lint`. An optional argument names another directory.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "src/translations";
const REFERENCE = "en.json";
const FILE_NAME = /^[a-z]{2,3}(-[a-z0-9]+)*\.json$/;

const read = (file) => JSON.parse(readFileSync(join(dir, file), "utf8"));
const placeholders = (text) => (text.match(/\{[a-z_]+\}/g) ?? []).sort().join(" ");

const reference = read(REFERENCE);
const keys = Object.keys(reference);
const problems = [];

for (const file of readdirSync(dir).sort()) {
  const report = (message) => problems.push(`${file}: ${message}`);
  if (!FILE_NAME.test(file)) {
    report("the name must be a lower-case language tag, like de.json or pt-br.json");
    continue;
  }
  const strings = read(file);
  for (const key of keys) {
    const text = strings[key];
    if (text === undefined) {
      report(`"${key}" is missing`);
    } else if (typeof text !== "string" || text.trim() === "") {
      report(`"${key}" must be a text that is not empty`);
    } else if (placeholders(text) !== placeholders(reference[key])) {
      report(`"${key}" must keep the placeholders ${placeholders(reference[key]) || "(none)"}`);
    }
  }
  for (const key of Object.keys(strings)) {
    if (!(key in reference)) report(`"${key}" is not a key of ${REFERENCE}`);
  }
}

if (problems.length > 0) {
  console.error(`Translations: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`Translations: ${readdirSync(dir).length} languages, ${keys.length} keys each.`);
