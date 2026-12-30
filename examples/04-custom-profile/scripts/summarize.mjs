#!/usr/bin/env node
// Plugin/example-owned report script. Core never reads, runs or formats this report.
// Reads sessions through the running worker's built-in session query HTTP API, so it is
// independent of the Session storage format. Run it before `dsh-web-profile-playground stop`.
// Usage: dsh-web-profile-playground prepare ... --json > prepare.json && node scripts/summarize.mjs prepare.json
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

function collectAssistantText(events) {
  const texts = [];
  for (const evt of events) {
    if (evt?.type !== "assistant/message") continue;
    const content = evt.data?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (block && block.type === "text" && typeof block.text === "string") {
        texts.push(block.text);
      }
    }
  }
  return texts;
}

function collectToolCalls(events) {
  const names = new Set();
  const results = [];
  for (const evt of events) {
    if (evt?.type === "tool/call" && typeof evt.data?.name === "string") {
      names.add(evt.data.name);
    }
    if (evt?.type === "tool/result" && Array.isArray(evt.data?.message?.content)) {
      for (const block of evt.data.message.content) {
        if (block && block.type === "text" && typeof block.text === "string") {
          results.push(block.text);
        }
      }
    }
  }
  return { names, results };
}

function summarizeTurns(events) {
  let completed = false;
  let failureCode = null;
  let failureMessage = null;
  for (const evt of events) {
    if (evt?.type !== "turn/end") continue;
    const reason = evt.data?.reason;
    if (reason?.kind === "completed") completed = true;
    if (reason?.kind === "error") {
      failureCode = reason.error?.code ?? "UNKNOWN";
      failureMessage = reason.error?.message ?? null;
    }
  }
  return { completed, failureCode, failureMessage };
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
  const reply = collectAssistantText(events).join("\n");
  const tools = collectToolCalls(events);
  const turn = summarizeTurns(events);
  const checklistOutput = tools.results.some((text) => text.includes("Core Platform checklist"));
  sessions.push({
    sessionId: item.sessionId,
    cwd: item.cwd ?? null,
    updatedAt: item.updatedAt ?? null,
    running: item.running ?? null,
    blank: item.blank === true,
    eventCount: events.length,
    turnCompleted: turn.completed,
    turnFailed: turn.failureCode !== null,
    failureCode: turn.failureCode,
    failureMessage: turn.failureMessage,
    calledReviewChecklist: tools.names.has("review_checklist") && checklistOutput,
    mentionsTokenLeak:
      /token/i.test(reply) &&
      /(leak|secret|credential|expos|敏感|泄露|泄漏|密钥|凭据)/i.test(reply),
    mentionsP0: /\bP0\b/.test(reply),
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
