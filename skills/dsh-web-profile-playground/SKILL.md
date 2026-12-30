---
name: dsh-web-profile-playground
description: Run isolated DeepSeek Harness web profile workers and verify plugins in DSH Web. Use when verifying a plugin's UI yourself in a temporary worker, running user-defined scenarios against their rubric, or starting a manual preview of a target.
---

# dsh-web-profile-playground

<p>English · <a href="./SKILL.zh.md">中文</a></p>

Run DeepSeek Harness (`dsh`) `web` profiles in isolated Docker containers to test plugins without affecting the DSH environment installed on the host. Each worker runs in its own container with its own home, workspace and URL.

Commands below use `dsh-playground` for the playground CLI. Run it with your project's package runner (for example `pnpm exec dsh-playground ...`) in the project that has `dsh-web-profile-playground` installed. Never run bare `npx dsh-playground`, which downloads an unrelated npm package.

Core concepts:

- **Target**: a named starting configuration listed under `targets` in `playground.config.*`, such as plugin packages (`profile.packages`), `patch` rows (`profile.patch`), initial files and environment variables.
- **Scenario**: a named check (`id`, `steps`, `rubric` and optional `targets` plus seed fields) defined in a scenario file matched by `scenarios` in the config. `steps` are ordered instructions and `rubric` is the pass/fail criteria.
- **Worker**: one isolated running instance identified by its `(target, scenario)` pair. A target's run without a scenario and its scenario runs are different workers.

## Choose the mode

Match the request to one of three modes before starting a worker:

| Mode | When to use | Before starting |
| --- | --- | --- |
| Ad-hoc UI verification | You verify plugin UI behavior yourself by opening a worker and driving the page, without a predefined scenario. | The user must have a target configured, or confirm one with you. Read `playground.config.*` (or the `--config` file) to check its `targets` keys. If there is no target, or the target you want to use is not in `targets`, ask the user which target to use or what initial state to add to the config before editing it. |
| Scenario run | Run one or more scenarios the user defined against their `steps` and `rubric`. | Confirm the scenario `id` and target name exist in the config. Check each scenario's `targets` restriction: if it lists target names, you may only run it on those targets. |
| Manual preview | The user wants a URL to operate the UI themselves without scenario judging. | Confirm the target name with the user or read it from `targets` in the config. Start the worker, hand `data.url` to the user, and wait for the user to tell you when to stop. |

If no config file exists or `targets` is empty, tell the user and ask what target they want. Do not silently create a config or write a new target without the user's agreement. To send model messages in a worker, the model credentials the target expects (such as `DEEPSEEK_API_KEY` in the host environment or a `.env` file beside the config) must be available. Pure UI checks that do not send model messages work without model credentials.

## Workflow

1. **Check targets and environment.** Find the config file (from the user, or `playground.config.*` in the current directory) and check its `targets` for the target name you will use. Run `dsh-playground doctor --json` (with `--config <path>` if needed). If `doctor` fails only on `image` (worker image missing or version mismatch), run `dsh-playground image build --json`, then run `doctor --json` again.
   Done when the target name exists in `targets` and `doctor` exits 0 with `ok: true` and every item in `data.checks` has `ok: true`. If `doctor` fails, report `error.message` and, when `data` is present, also report failed entries in `data.checks` instead of starting a worker.

2. **Start a worker.** Run `prepare` for the mode you chose:
   - Scenario run: `dsh-playground prepare --target <name> --scenario <id> --json`
   - Ad-hoc UI verification or manual preview: `dsh-playground prepare --target <name> --json`

   Parse the single JSON line on stdout. Record `data.key`, `data.url`, `data.stateFile` and `data.scenarioFile`. If `prepare` reports the worker already exists, collect evidence from the running worker or ask the user first, then rerun the same `prepare` with `--reset` (which moves the old worker directory to `<stateDir>/archive/`).
   Done when `prepare` exits 0 with `ok: true` and `data.url` answers an HTTP request. Read `data.warnings` for plugin activation or config errors. Warnings are best-effort, so an empty list does not prove every patch applied. Fix reported problems and rebuild with `--reset` before verifying behavior.

3. **Drive the page.** Open `data.url` (it contains the auth token) in a browser tool with a dedicated browser session or context for this worker. For a scenario run, read `data.scenarioFile` for `steps` and `rubric` and follow `steps` in order, sending only `steps[i].text` to the session under test when a step asks to message the agent and performing UI steps in the page. Keep `rubric` to yourself and never send it to the session under test. If a question card appears and `steps` does not specify an answer, pick the recommended option or the first option and note your answer. For ad-hoc UI verification, perform the checks you and the user agreed on in the page. For a manual preview, hand `data.url` to the user without driving scenario steps unless asked. Capture complete screenshots as requested (see [Complete screenshots](#complete-screenshots)) and save them on the host under `dirname(data.stateFile)` (for example `<stateDir>/<key>/screenshots/`, outside the worker's mounted workspace). If a step starts asynchronous work in the session, wait until it finishes before taking final screenshots or judging.
   Done when every required page action has been performed and every requested screenshot is saved on disk and non-empty.

4. **Collect evidence and report.** For a scenario run, read session evidence (see [Session evidence](#session-evidence)) before stopping the worker, then judge each `rubric` item with its matching evidence (see [Judging evidence](#judging-evidence)). If `steps` or the user asks you to run a script against the running worker (for example a summary script), run it while the worker is still up. For ad-hoc UI verification, report what you checked, what happened, and the screenshots or session facts that support your conclusion. For a manual preview, give the user `data.url` and stop only when asked.
   Done when every scenario `rubric` item has a verdict and evidence pointer (or, for ad-hoc checks and previews, you have handed results to the user), and you have personally inspected every screenshot.

5. **Stop the worker.** Close your browser session first, then stop the worker:
   - Scenario worker: `dsh-playground stop --target <name> --scenario <id>`
   - Worker started without a scenario: `dsh-playground stop --target <name>` (omitting `--scenario` stops only the worker without a scenario; scenario workers on the same target keep running)
   - Every worker recorded in `stateDir` (shared by configs using the same state directory): `dsh-playground stop --all`

   Done when `stop` exits 0 and `dsh-playground list --json` reports `status: "stopped"` for those workers. Stopping keeps all files on disk for later inspection.

## CLI reference

Pass `--config <path>` after the subcommand when the config file is not in your current working directory, for example `dsh-playground list --config playground/playground.config.ts`. Without `--config`, the CLI looks only in the current working directory for a config module named `playground.config` (script or data formats supported by the loader) and does not search parent directories. Relative paths inside the config (such as `stateDir`, `scenarios`, `profile.packages` and mount sources) resolve relative to the config file's directory.

Use `dsh-playground list --json` to see scenario definitions and recorded workers, not to enumerate config targets. In its `data`:
- `scenarios` is `[{ id, file, targets }]`, where `targets` is the scenario's allowed target names (`null` means all config targets are allowed).
- `workers` lists previously prepared workers from `state.json` with `target`, `scenario` (`null` for a run without `--scenario`), `status` (`preparing`, `running`, `stopped` or `failed`), `url`, and host `paths`. A recorded `running` status means it was running when last checked; the container may have exited since then.

| Command | Required | Optional | Purpose | `data` on success |
| --- | --- | --- | --- | --- |
| `dsh-playground skill` | none | `--zh`, `--json` | Print the skill file path (`SKILL.zh.md` with `--zh`). Needs no config and no Docker. Plain path without `--json`. | `{ path }` |
| `dsh-playground doctor` | none | `--config`, `--json` | Check Node version, container CLI, host `dsh --version` and worker image. Works without a config. | `{ checks: [{ name, ok, detail }] }` |
| `dsh-playground image build` | none | `--config`, `--json` | Build image `dsh-playground:<host-dsh-version>-<arch>` for your host DSH version. Works without a config. | `{ image }` |
| `dsh-playground list` | none | `--config`, `--json` | List matched scenarios and recorded workers in `stateDir`. | `{ scenarios: [...], workers: [...] }` |
| `dsh-playground prepare` | `--target <name>` | `--scenario <id>`, `--reset`, `--port <1-65535>`, `--config`, `--json` | Validate inputs, start a worker and wait up to 120s for HTTP. Omit `--scenario` for ad-hoc UI verification or a manual preview. | See `prepare` `data` table below |
| `dsh-playground stop` | `--target <name>` or `--all` | `--scenario <id>`, `--config`, `--json` | Stop and remove container(s), keep files on disk. `--all` and `--target` cannot be combined. | `{ stopped: [...] }` |

Output and error rules:
- With `--json`, stdout is always one JSON line. Success reports `{ "ok": true, ... }`; failure reports `{ "ok": false, ... }` with `error.code` and `error.message` explaining why, and some failures also attach details in `data`. Do not pass `--help` together with `--json` when parsing JSON.

| `error.code` | Exit | Meaning and next step |
| --- | --- | --- |
| `USAGE` | 1 | Unrecognized flags or missing required flags; or, once config has loaded, invalid `--port` value, unknown target name (`error.message` lists valid targets), scenario not allowed on that target, existing worker without `--reset`, worker busy in another command, or bad `stop` flag combinations. Fix the arguments or confirm target choice with the user. |
| `CONFIG` | 1 | Missing or invalid config or scenario file, unknown `scenario` id, duplicate scenario id, invalid seed path or mount, missing tarball/asset, unset `${VAR}` in `env`, or corrupt `state.json`. Fix the reported file or ask the user. Never loop-retry `prepare` on `CONFIG`. On corrupt `state.json` the CLI never deletes or moves the directory (even with `--reset`); report the path in `error.message` to the user. |
| `ENVIRONMENT` | 2 | Container CLI missing, `dsh --version` unreadable, worker image missing or mismatched, `doctor` failed, or profile setup failed. Run `doctor --json` and `image build --json`. |
| `START_FAILED` | 2 | Container exited before reporting a URL or timed out on HTTP. Read `web.log` beside `stateFile` for details. |
| `INTERNAL` | 1 | Unexpected exception with a stack trace on stderr. Report `error.message` and stderr to the user. |

Fields of `prepare --json` `data`:

| Field | Meaning |
| --- | --- |
| `key` | Short hash identifying this worker on disk (`<stateDir>/<key>/`) |
| `url` | Reachable URL with auth token |
| `scenarioFile` | Absolute scenario file path, or `null` when started without `--scenario` |
| `dshHome`, `home`, `profileHome`, `workspace`, `documents` | Host paths to seeded directories (`dshHome` holds `profiles/` and `storages/`; `home` is the container OS home) |
| `stateFile` | Host path to `state.json` (`web.log` is in the same directory) |
| `warnings` | Best-effort startup warning lines from container logs |
| `archiveDir` | Present only when `--reset` archived a previous worker directory |

### Complete screenshots

DSH scrolls conversations inside inner panels, so a plain viewport capture cuts off earlier turns. At each screenshot point:

1. In the page, find elements where `scrollHeight` exceeds `clientHeight`. Temporarily set `height: auto`, `max-height: none` and `overflow: visible` on them and remember their previous inline values.
2. Wait one paint, then take a full-page screenshot.
3. Restore the original inline styles on every element you changed, and confirm the image is non-empty and shows the target conversation content.

If selectors or layout do not match what you see, take a page snapshot first and adapt to the actual layout.

### Session evidence

Query session evidence through DSH's own session interfaces, not by assuming a specific disk format (DSH can store sessions in SQLite or files and formats change). Either use a history or export view in the page at `data.url`, or query this worker's HTTP RPC from the host. Only read sessions inside this worker at `data.url`. Do not read session stores of other DSH environments on the host or look in `data.home` (that is only the container OS user home; host-side DSH data lives in `data.dshHome`).

Save the script below to a `.sh` file outside the worker's workspace and run it with `URL` set to `data.url` while the worker is running. It uses `data.url` to obtain a session cookie and calls the worker's `session/list`, `session/projections` and `session/events` RPC endpoints, then writes a JSON summary to disk:

```sh
node --input-type=module - "$URL" <<'JS'
import { writeFileSync } from "node:fs";
const url = process.argv[2];
const origin = new URL(url).origin;
const first = await fetch(url, { redirect: "manual" });
const cookie = (first.headers.getSetCookie?.() ?? []).map((v) => v.split(";")[0]).join("; ");
const rpc = async (method, args) => {
  const res = await fetch(`${origin}/api/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ type: "client-request", rpcId: crypto.randomUUID(), method, payload: { args } }),
  });
  const body = await res.json();
  if (body.result?.ok !== true) throw new Error(`${method}: ${JSON.stringify(body.result?.error)}`);
  return body.result.value;
};
const { items = [] } = await rpc("session/list", { _request: {} });
const nonBlank = items.filter((item) => item.blank === false);
const selected = nonBlank.length > 0 ? nonBlank : items;
const out = [];
for (const item of selected) {
  const projections = (await rpc("session/projections", { request: { sessionId: item.sessionId } })).values ?? {};
  const events = [];
  let beforeSeq;
  for (let page = 0; page < 20; page++) {
    const request = { address: { kind: "session", sessionId: item.sessionId }, maxMessages: 1000, ...(beforeSeq !== undefined ? { beforeSeq } : {}) };
    const pageRes = await rpc("session/events", { request });
    const rows = pageRes.records ?? [];
    for (const row of rows) events.push(row.event ?? row);
    if (pageRes.hasMore !== true || rows.length === 0) break;
    const firstSeq = (rows[0].event ?? rows[0])?.seq;
    if (typeof firstSeq !== "number" || firstSeq <= 0 || firstSeq === beforeSeq) break;
    beforeSeq = firstSeq;
  }
  out.push({ sessionId: item.sessionId, running: item.running, updatedAt: item.updatedAt, agentPreset: projections.agentPreset, modelSelection: projections.modelSelection, events });
}
const file = `session-evidence-${Date.now()}.json`;
writeFileSync(file, JSON.stringify(out, null, 2));
console.log(`Saved ${out.length} session(s) to ${file}`);
JS
```

If `items` is empty, no session has been started in this worker yet. Open or create a session and run the turns first.

From the session record, verify:

- **Turn outcome.** `turn/end` events carry `data.reason.kind` (`completed` or `error`, with `data.reason.error.code` and `data.reason.error.message` on failure). Check whether `running` is still true. A normal-looking page can still hold a failed turn (missing API credentials, rate limit, or rejected model settings).
- **Tool calls.** `tool/call` events (`data.name` and arguments) and `tool/result` events (`data.message.content`) prove what actually ran and returned. A model's own claim ("I ran the check") is not proof.
- **Model, preset and messages.** `agentPreset` and `modelSelection` confirm the preset and model route used in the session. `user/message` shows prompts sent, and `assistant/message` text blocks hold the assistant's final answer.

In your report, cite the session id and where you read it (HTTP RPC or UI view).

### Judging evidence

Match evidence to each `rubric` item's kind:

- **UI items** (layout, visual state, dialogs, rendered output, interaction feedback): use the live page and your complete screenshots. Paths, source code or model claims do not prove what the page looked like.
- **Behavior items** (selected model, tools run and their results, permission or sandbox decisions, plugin activation): use session events. Model prose is not proof.
- **Cross-check when asked.** When a `rubric` item requires both (for example a tool result must match a UI card), check both channels and confirm they agree.

Give each `rubric` item one verdict and its evidence pointer (screenshot path or session event summary):

| Verdict | When |
| --- | --- |
| `pass` | Evidence confirms the `rubric` item. |
| `fail` | Evidence contradicts the `rubric` item. |
| `unverified` | Required evidence is missing or ambiguous. State what is missing instead of inferring a pass from another channel. |
