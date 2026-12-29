#!/usr/bin/env node
// Optional report script owned by this example. Core knows nothing about it.
// Usage: node scripts/summarize.mjs [prepare.json]
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const exampleDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function fail(message) {
  console.error(`summarize: ${message}`);
  process.exit(1);
}

const inputPath = resolve(process.argv[2] ?? join(exampleDir, "prepare.json"));
if (!existsSync(inputPath)) {
  fail(`prepare JSON not found: ${inputPath}. Run prepare --json > prepare.json first.`);
}

let envelope;
try {
  envelope = JSON.parse(readFileSync(inputPath, "utf8"));
} catch (error) {
  fail(`cannot read ${inputPath} as JSON: ${error.message}`);
}
if (envelope === null || typeof envelope !== "object" || envelope.ok !== true) {
  fail(`expected a successful prepare --json envelope in ${inputPath}`);
}
if (envelope.command !== "prepare") {
  fail(`expected command "prepare", got ${JSON.stringify(envelope.command)}`);
}
const data = envelope.data ?? {};
if (typeof data.home !== "string" || data.home === "") fail("the envelope has no data.home");
if (!existsSync(data.home)) fail(`worker home not found: ${data.home}`);

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile())
      files.push({ path: relative(data.home, full), bytes: statSync(full).size });
  }
  return files;
}

const sessionsDir = join(data.home, "sessions");
const sessionFiles = existsSync(sessionsDir) ? walk(sessionsDir) : [];
const report = {
  generatedAt: new Date().toISOString(),
  command: envelope.command,
  key: data.key ?? null,
  url: data.url ?? null,
  home: data.home,
  workspace: data.workspace ?? null,
  sessionFileCount: sessionFiles.length,
  sessionFiles,
  homeTopLevel: readdirSync(data.home).sort(),
};
const reportPath = join(exampleDir, "report.json");
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(`summarize: wrote ${reportPath}`);
