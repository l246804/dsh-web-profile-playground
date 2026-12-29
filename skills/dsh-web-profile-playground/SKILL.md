---
name: dsh-web-profile-playground
description: Run and judge DeepSeek Harness web profile scenarios against a real isolated worker. Use when checking plugin UI behavior in DSH Web, running a playground scenario by id, or driving a seeded DSH web worker and evaluating its session evidence.
---

# dsh-web-profile-playground

This file is the authoritative workflow for driving a worker with the bundled playground CLI and judging a scenario. CLI flags, JSON fields and configuration fields are defined in the package's `README.md` (English) and `README.zh.md` (中文). Locate the package directory from `data.skillPath` (it is `<package>/skills/dsh-web-profile-playground/SKILL.md`).

Glossary terms (Playground, Scenario, Target, Worker, Verifying agent, Manual preview, Archive) follow `GLOSSARY.md` in the package repository.

## Workflow

1. **Check the environment.** Run `dsh-playground doctor --json` in the directory holding `playground.config.*` (or pass `--config <path>` to it). If `containerCommand` or `image` fails only because the worker image has not been built yet, run `dsh-playground image build --json`, then run `doctor --json` again.
   Done when `doctor` exits 0 with `ok: true`.

2. **Start a worker.** Run `dsh-playground prepare --target <name> --scenario <id> --json` (omit `--scenario` for a manual preview). Parse the single JSON line on stdout.
   Done when the command exits 0, returns `ok: true` and `data.url` is reachable. Read `data.warnings` for plugin activation failures or config warnings. Warnings are best-effort: an empty list does not prove every patch applied. Fix any reported plugin or config problem and rebuild with `prepare --reset --json` before judging behavior.

3. **Run the scenario steps.** Read `data.scenarioFile` for `steps` and `rubric`, and open `data.url` (it includes the auth token) in a browser tool (give each worker its own browser session/context). Follow `steps` in order. Send only `steps[i].text` to the session under test when a step asks to send a message to the agent; UI-only steps are performed in the page. When `steps[i].screenshot` is `before`, `after` or `both`, capture a complete screenshot at that boundary (see [Complete screenshots](#complete-screenshots)). If the scenario spawns asynchronous work, wait until it finishes.
   Done when every step's action has been performed in the page and every requested screenshot is saved to disk.

4. **Collect evidence and judge against `rubric`.** Keep `rubric` in your own context: it guides your judgement and is never sent to the session under test. Check each item of `rubric` against evidence of the kind that item is about (see [Matching evidence to `rubric`](#matching-evidence-to-rubric)).
   Done when every item of `rubric` has a verdict and its evidence pointer, plus any plugin-specific report requested by the scenario's README has been collected (for example running an example's own script before stopping the worker).

5. **Stop the worker.** Run `dsh-playground stop --target <name> --scenario <id>` (or `dsh-playground stop --all` when stopping every worker in the project).
   Done when `stop` exits 0. Stopping keeps all files on disk for later inspection; a later `prepare --reset` archives the previous directory into `<stateDir>/archive/` instead of deleting it.

## CLI quick reference

Every command accepts `--json` and writes one JSON line to stdout for both success and failure (including argument errors such as missing `--target` or unknown flags):

- Success: `{ "ok": true, "command": "<name>", "data": ... }`, exit code 0.
- Failure: `{ "ok": false, "command": "<name>", "error": { "code", "message" } }`. Exit code 1 means `USAGE`, `CONFIG` or `INTERNAL` (for `INTERNAL`, stderr also has the stack trace); exit code 2 means `ENVIRONMENT` or `START_FAILED`. For `doctor` failures, `data.checks` lists each check's `ok` and `detail`. Do not retry `prepare` in a loop on `CONFIG` errors such as a corrupted `state.json` or missing seed files: report the file or directory path to a human to resolve manually.
- Do not pass `--help` together with `--json` when parsing output: `--help` prints plain text and exits 0.
- Common options: `--config <path>` selects the config file (otherwise `playground.config.*` in the current directory); `prepare` also takes `--port <1-65535>`.

Fields of `prepare --json` `data`:

| Field | What it is |
| --- | --- |
| `url` | Worker URL with its auth token, reachable on the host |
| `scenarioFile` | Absolute path of the scenario file defining `steps`, `rubric` and seed fields (`null` for a manual preview) |
| `skillPath` | Absolute path of this `SKILL.md` file |
| `dshHome`, `home`, `profileHome`, `workspace`, `documents` | Host-side paths to the worker's seeded directories (`dshHome` holds DSH state such as `profiles/` and `storages/`, `home` is the container's OS home) |
| `stateFile` | Host path to `state.json` |
| `warnings` | Best-effort startup warning lines extracted from container logs |
| `archiveDir` | Present only when `--reset` archived a previous worker there |

For the full flag and error-code table, read `README.md` (`## CLI contract`).

### Complete screenshots

DSH scrolls conversations inside inner panels, so a plain viewport capture cuts off earlier turns. At each screenshot boundary:

1. In the page, find elements where `scrollHeight` exceeds `clientHeight`. Temporarily set `height: auto`, `max-height: none` and `overflow: visible` on them and remember their previous inline values.
2. Wait one paint, then take a full-page screenshot.
3. Restore the original inline styles on every element you changed, and confirm the image is non-empty and shows the target conversation content.

If selectors or layout do not match what you see, inspect the page snapshot first and adapt to the actual layout.

### Reading session evidence

Inspect the session you drove inside this worker through the session-record features available in that DSH version. Depending on the deployment, use whichever of these is available to you:

- In the browser at `data.url`, open the session's history, details, export or diagnostics view if the interface exposes one.
- Use a session-inspection tool, CLI command or HTTP endpoint provided by that DSH version to read the session's recorded messages and tool calls on the worker.

Prefer interfaces that go through DSH's own session query layer rather than assuming a specific on-disk storage layout: DSH can store sessions in different backends (such as SQLite or files under `dshHome`), and layouts or RPC endpoint names can change across releases. Never read your own host session store by mistake, and do not look for sessions in `data.home` (that is only the container's OS user home): read only the session inside this worker. If you inspect files on the host, look under `data.dshHome`.

What to verify from the session record:

- **How the turn ended.** Did the model turn finish cleanly, or did it stop on an error (for example missing API credentials, a rate limit, or a model setting the provider rejected)? A page that looks normal can still contain a failed turn.
- **What tools actually ran and what came back.** Check the recorded tool calls, their arguments and their returned results. A model's own statement ("I checked it") is not proof that a tool ran.
- **Which model, preset and prompt produced the result.** Confirm the session used the model route and agent preset expected for this target, and read the assistant's final answer.

Read the session evidence before `dsh-playground stop` whenever possible, and note which session (its id or timestamp) and source you used in your conclusion.

### Matching evidence to `rubric`

Judge each `rubric` item with evidence of its own kind, plus both when the rubric asks for cross-checking:

- **UI items** (layout, visual state, dialogs, rendered output, interaction feedback): use the live page and your complete screenshots. Paths, source code or the model's claim that it rendered something do not show what the page looks like.
- **Behavior items** (which model was selected, which tools ran and with what result, permission or sandbox decisions, plugin activation): use the session events obtained in [Reading session evidence](#reading-session-evidence). A model's prose claim ("I ran the check") is not proof that a tool ran.
- **`rubric` overrides defaults.** When an item explicitly asks to verify both (for example, a tool's result must match what the UI card shows), check both channels and confirm they agree.

Give each `rubric` item one of three verdicts with its evidence pointer (screenshot file path or session event summary):

| Verdict | When |
| --- | --- |
| `pass` | The evidence confirms this `rubric` item. |
| `fail` | The evidence contradicts this `rubric` item. |
| `unverified` | Required evidence is missing or ambiguous. State what is missing instead of inferring a pass from another channel. |
