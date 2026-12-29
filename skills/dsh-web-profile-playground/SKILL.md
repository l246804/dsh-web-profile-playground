---
name: dsh-web-profile-playground
description: Run and judge DeepSeek Harness web profile scenarios against a real isolated worker. Use when checking plugin UI behavior in DSH Web, running a playground scenario by id, or driving a seeded DSH web worker and evaluating its session evidence.
---

# dsh-web-profile-playground

The playground prepares an isolated DSH `web` profile worker and gives you its URL,
paths and scenario definition. You drive the browser, read the session's recorded
events and judge against `rubric`.

Read the config and scenario fields only when you need to write or edit them:
see `README.md` (`Configuration reference`) in this package. You can find the package
directory from `data.skillPath` in any CLI output.

## Steps

1. **Check the environment.** Run `dsh-playground doctor --json`. If only the image
   check fails, run `dsh-playground image build --json`, then run `doctor` again.
   Done when `doctor` exits 0 (`ok: true`).
2. **Start a worker.** Run `dsh-playground prepare --target <name> --scenario <id> --json`
   (or omit `--scenario` for a manual preview). Parse the single JSON line on stdout.
   Done when the command exits 0 and returns `url`. Inspect `data.warnings`: when a
   warning reports that a plugin failed to activate or a preset config is invalid,
   resolve that config problem with `prepare --reset` before judging behavior.
3. **Run the scenario steps.** Read `data.scenarioFile`. Open `data.url` in a browser
   tool (each worker gets its own browser session). Follow `steps` in order. Send only
   `steps[i].text` to the session under test. When `steps[i].screenshot` is set, take a
   complete screenshot at that boundary (see [Complete screenshots](#complete-screenshots)).
   Done when every step's action has been performed in the page and every requested
   screenshot is saved to disk. If the scenario spawns asynchronous work, wait until
   it finishes before moving to judgement.
4. **Collect evidence and judge against `rubric`.** Keep `rubric` in your own context:
   it guides your judgement and is never sent to the session under test. Check each
   item of `rubric` against evidence of the kind that item is about (see
   [Matching evidence to `rubric`](#matching-evidence-to-rubric)). Done when every item
   of `rubric` has a verdict and the evidence behind it.
5. **Stop the worker.** Run `dsh-playground stop --target <name> --scenario <id>`
   (or `stop --all`). Done when `stop` exits 0. Stopping keeps all files on disk for
   later inspection; `prepare --reset` on a later run archives the previous directory
   instead of deleting it.

## Reference

### CLI conventions

Every command accepts `--json` and writes one JSON line to stdout:

- Success: `{ "ok": true, "command": "<name>", "data": ... }`, exit code 0.
- Failure: `{ "ok": false, "command": "<name>", "error": { "code", "message" } }`.
  Exit code 1 means a usage or config problem (`USAGE`, `CONFIG`); exit code 2 means an
  environment or startup problem (`ENVIRONMENT`, `START_FAILED`).

`prepare --json` `data` fields you use while verifying:

| Field | What it is |
| --- | --- |
| `url` | Worker URL with its auth token, reachable on the host |
| `scenarioFile` | Absolute path of the scenario file defining `steps`, `rubric` and seed fields |
| `skillPath` | Absolute path of this skill file |
| `dshHome`, `home`, `profileHome`, `workspace`, `documents` | Host-side paths to the worker's seeded directories |
| `stateFile` | Path to `state.json` |
| `warnings` | Non-fatal startup warnings from DSH |
| `archiveDir` | Present only when `--reset` archived a previous worker here |

Other commands: `list --json` lists known scenarios and workers. `prepare` also accepts
`--port <1-65535>` and `--config <path>`. `prepare --reset` archives the existing worker
directory into `<stateDir>/archive/` before rebuilding.

### Complete screenshots

DSH scrolls conversations inside inner panels, so a plain viewport capture cuts off
earlier turns. At each screenshot boundary:

1. In the page, find elements where `scrollHeight` exceeds `clientHeight`. Temporarily
   set `height: auto`, `max-height: none` and `overflow: visible` on them and remember
   their previous inline values.
2. Wait one paint, then take a full-page screenshot.
3. Restore the original inline styles on every element you changed, and confirm the
   image is non-empty and shows the target conversation content.

If selectors or layout do not match what you see, inspect the page snapshot first and
adapt to the actual layout.

### Reading session evidence

Read recorded session events through the running worker's own query interface
(`POST /api/session/list` and `POST /api/session/events`). It goes through DSH's
`sessionQuery` service, so it works regardless of how DSH persists sessions on disk
(JSONL, SQLite, or another backend), and it reads the sessions inside this worker
rather than your own host session store.

Use this script as a starting point (Node 22+):

```js
// Usage: node read-worker-sessions.mjs '<worker url from prepare data.url>'
const url = process.argv[2];
const base = new URL(url).origin;
const first = await fetch(url, { redirect: "manual" });
const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");

async function rpc(method, args) {
  const res = await fetch(`${base}/api/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ type: "client-request", rpcId: crypto.randomUUID(), method, payload: { args } }),
  });
  const body = await res.json();
  if (!body.result?.ok) throw new Error(`${method} failed: ${JSON.stringify(body.result?.error)}`);
  return body.result.value;
}

const { items } = await rpc("session/list", { _request: {} });
for (const item of items) {
  if (item.blank) continue; // skip sessions no message was sent to
  const page = await rpc("session/events", {
    request: { address: { kind: "session", sessionId: item.sessionId }, maxMessages: 500 },
  });
  console.log(item.sessionId, "running:", item.running, "cursor:", page.cursor);
  for (const record of page.records) {
    const evt = record.event ?? record;
    console.log(evt.type, JSON.stringify(evt.data ?? evt));
  }
}
```

What to look for in the events:

- Whether the run finished cleanly or ended in an error (for example missing
  credentials, model rate limits or an unsupported model setting). A page that looks
  normal can still have a failed model turn.
- Which tools the model actually called, with what arguments, and what those calls
  returned. Model self-reports ("I ran the check") are not proof that a tool ran.
- Which model and preset produced the final answer, and what that answer said.

If you need older events beyond one page, pass `beforeSeq: page.cursor` (or the cursor
given by the previous page) to fetch the preceding window. Read sessions before
`dsh-playground stop` whenever possible.

### Matching evidence to `rubric`

Judge each `rubric` item with evidence of its own kind, plus `both` when the rubric asks for cross-checking:

- **UI items** (layout, visual state, dialogs, rendered output, interaction feedback): use the live page and your complete screenshots. Paths, source code or the model's claim that it rendered something do not show what the page looks like.
- **Behavior items** (which model was selected, which tools ran and with what result, permission or sandbox decisions, plugin activation): use the session events from the query script. A model's prose claim ("I ran the check") is not proof that a tool ran.
- **`rubric` overrides defaults.** When an item explicitly asks to verify both (for example, a tool's result must match what the UI card shows), check both channels and confirm they agree.

Give each `rubric` item one of three verdicts with its evidence pointer (screenshot file path or session event summary):

| Verdict | When |
| --- | --- |
| `pass` | The evidence confirms this `rubric` item. |
| `fail` | The evidence contradicts this `rubric` item. |
| `unverified` | Required evidence is missing or ambiguous. State what is missing instead of inferring a pass from another channel. |
