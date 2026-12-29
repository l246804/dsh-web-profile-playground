#!/usr/bin/env node
// Plugin/example-owned report script. Core never reads, runs or formats this report.
// Usage: dsh-playground prepare ... --json > prepare.json && node scripts/summarize.mjs prepare.json
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { zstdDecompressSync } from "node:zlib";

const exampleDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const inputPath = resolve(process.argv[2] ?? join(exampleDir, "prepare.json"));

function fail(message) {
  console.error(`summarize: ${message}`);
  process.exit(1);
}

if (!existsSync(inputPath)) {
  fail(`prepare JSON not found: ${inputPath}. Run prepare --json > prepare.json first.`);
}

const envelope = JSON.parse(readFileSync(inputPath, "utf8"));
if (!envelope || envelope.ok !== true || envelope.command !== "prepare" || !envelope.data) {
  fail(`expected a successful prepare --json envelope in ${inputPath}`);
}

const { home, key, url } = envelope.data;
const sessionsRoot = join(home, "sessions");
const sessions = [];

function collectSessionFiles(dir) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...collectSessionFiles(full));
    else if (entry.name.endsWith(".jsonl.zstd")) found.push(full);
  }
  return found;
}

for (const file of collectSessionFiles(sessionsRoot)) {
  const raw = zstdDecompressSync(readFileSync(file)).toString("utf8");
  const events = raw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const presetEvent = events.find((event) => event.type === "session");
  const toolNames = new Set();
  const assistantTexts = [];
  let completed = false;

  for (const event of events) {
    if (event.type === "assistant/message") {
      for (const block of event.data?.message?.content ?? []) {
        if (block.type === "tool-call") toolNames.add(block.name);
        if (block.type === "text") assistantTexts.push(block.text);
      }
    }
    if (event.type === "turn/end" && event.data?.reason?.kind === "completed") completed = true;
  }

  const reply = assistantTexts.join("\n");
  const checklistDelivered = raw.includes("Core Platform checklist");

  sessions.push({
    file: file.slice(home.length + 1),
    preset: presetEvent?.agentPreset ?? null,
    completed,
    calledReviewChecklist: toolNames.has("review_checklist") && checklistDelivered,
    mentionsTokenLeak: reply.includes("TOKEN") || reply.toLowerCase().includes("token"),
    mentionsP0: reply.includes("P0"),
    replyPreview: reply.slice(0, 500),
  });
}

const report = {
  generatedAt: new Date().toISOString(),
  worker: { key, url },
  sessionCount: sessions.length,
  sessions,
};

mkdirSync(dirname(join(exampleDir, "report.json")), { recursive: true });
writeFileSync(join(exampleDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(
  `summarize: wrote ${join(exampleDir, "report.json")} (${sessions.length} session file(s))`,
);
