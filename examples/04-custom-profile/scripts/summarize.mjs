#!/usr/bin/env node
// Plugin/example-owned report script. Core never reads, runs or formats this report.
// Reads sessions through the running worker's built-in session query HTTP API, so it is
// independent of the Session storage format. Run it before `dsh-playground stop`.
// Usage: dsh-playground prepare ... --json > prepare.json && node scripts/summarize.mjs prepare.json
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const exampleDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const inputPath = resolve(process.argv[2] ?? join(exampleDir, "prepare.json"));

function fail(message) {
  console.error(`summarize: ${message}`);
  process.exit(1);
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

if (!existsSync(inputPath)) {
  fail(`prepare JSON not found: ${inputPath}. Run prepare --json > prepare.json first.`);
}

let envelope;
try {
  envelope = JSON.parse(readFileSync(inputPath, "utf8"));
} catch (error) {
  fail(`cannot read prepare JSON from ${inputPath}: ${messageOf(error)}`);
}
if (!envelope || envelope.ok !== true || envelope.command !== "prepare" || !envelope.data) {
  fail(`expected a successful prepare --json envelope in ${inputPath}`);
}

const { key } = envelope.data;
const url = envelope.data.url;
if (typeof url !== "string" || url === "") {
  fail(`prepare JSON has no data.url; run prepare --json > prepare.json with the worker URL`);
}

const baseUrl = new URL(url).origin;
let cookie = "";
try {
  const response = await fetch(url, { redirect: "manual" });
  const setCookies =
    typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  cookie = setCookies
    .map((value) => value.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
} catch (error) {
  fail(`cannot open worker URL ${url}: ${messageOf(error)}`);
}

async function rpc(method, args) {
  let response;
  try {
    response = await fetch(`${baseUrl}/api/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        type: "client-request",
        rpcId: crypto.randomUUID(),
        method,
        payload: { args },
      }),
    });
  } catch (error) {
    throw new Error(`${method} request failed: ${messageOf(error)}`);
  }
  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error(
      `${method} returned invalid JSON (HTTP ${response.status}): ${text.slice(0, 200)}`,
    );
  }
  const result = payload?.result;
  if (result?.ok !== true) {
    throw new Error(`${method} failed: ${result?.error?.message ?? text.slice(0, 200)}`);
  }
  return result.value;
}

function walk(value, visit) {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
  } else if (value !== null && typeof value === "object") {
    visit(value);
    for (const item of Object.values(value)) walk(item, visit);
  }
}

function collectTextBlocks(events) {
  const texts = [];
  for (const evt of events) {
    walk(evt, (node) => {
      if (
        typeof node.type === "string" &&
        node.type.includes("text") &&
        typeof node.text === "string"
      ) {
        texts.push(node.text);
      }
    });
  }
  return texts;
}

function collectToolNames(events) {
  const names = new Set();
  for (const evt of events) {
    walk(evt, (node) => {
      if (node.type === "tool-call" && typeof node.name === "string") names.add(node.name);
    });
  }
  return names;
}

async function loadSessionEvents(sessionId) {
  const records = [];
  let beforeSeq;
  for (let page = 0; page < 20; page++) {
    const request = { address: { kind: "session", sessionId }, maxMessages: 1000 };
    if (beforeSeq !== undefined) request.beforeSeq = beforeSeq;
    const value = await rpc("session/events", { request });
    const pageRecords = Array.isArray(value?.records) ? value.records : [];
    records.push(...pageRecords);
    if (value?.hasMore !== true || pageRecords.length === 0) break;
    const first = pageRecords[0]?.event ?? pageRecords[0];
    const firstSeq = first?.seq;
    if (typeof firstSeq !== "number" || firstSeq <= 0 || firstSeq === beforeSeq) break;
    beforeSeq = firstSeq;
  }

  const seen = new Set();
  const events = [];
  for (const record of records) {
    const evt = record?.event ?? record;
    if (typeof evt?.seq === "number") {
      if (seen.has(evt.seq)) continue;
      seen.add(evt.seq);
    }
    events.push(evt);
  }
  events.sort((left, right) => (left?.seq ?? 0) - (right?.seq ?? 0));
  return events;
}

let listValue;
try {
  listValue = await rpc("session/list", { _request: {} });
} catch (error) {
  fail(messageOf(error));
}
const allItems = Array.isArray(listValue?.items) ? listValue.items : [];
if (allItems.length === 0) {
  fail("session/list returned no sessions; prepare a session in the worker first");
}
const nonBlank = allItems.filter((item) => item && item.blank === false);
const selected = nonBlank.length > 0 ? nonBlank : allItems;

const sessions = [];
for (const item of selected) {
  if (typeof item?.sessionId !== "string" || item.sessionId === "") continue;
  let events;
  try {
    events = await loadSessionEvents(item.sessionId);
  } catch (error) {
    fail(messageOf(error));
  }
  const eventsText = events.map((evt) => JSON.stringify(evt)).join("\n");
  const reply = collectTextBlocks(events).join("\n");
  const toolNames = collectToolNames(events);
  sessions.push({
    sessionId: item.sessionId,
    cwd: item.cwd ?? null,
    updatedAt: item.updatedAt ?? null,
    running: item.running ?? null,
    blank: item.blank === true,
    eventCount: events.length,
    turnCompleted: eventsText.includes("turn/end") && eventsText.includes("completed"),
    turnFailed:
      eventsText.includes("MISSING_CREDENTIAL") ||
      eventsText.includes("UNSUPPORTED_REASONING_EFFORT") ||
      eventsText.includes("rate_limit"),
    calledReviewChecklist:
      (eventsText.includes("review_checklist") || toolNames.has("review_checklist")) &&
      eventsText.includes("Core Platform checklist"),
    mentionsTokenLeak: reply.includes("TOKEN") || reply.toLowerCase().includes("token"),
    mentionsP0: reply.includes("P0"),
    replyPreview: reply.slice(0, 500),
  });
}
if (sessions.length === 0) {
  fail("session/list returned no usable sessions (no sessionId); cannot summarize");
}

const report = {
  generatedAt: new Date().toISOString(),
  worker: { key, url },
  sessionCount: sessions.length,
  blankFallback: nonBlank.length === 0,
  sessions,
};

mkdirSync(dirname(join(exampleDir, "report.json")), { recursive: true });
writeFileSync(join(exampleDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(`summarize: wrote ${join(exampleDir, "report.json")} (${sessions.length} session(s))`);
