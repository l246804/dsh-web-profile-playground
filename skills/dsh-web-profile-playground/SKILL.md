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

Inspect the session you drove inside this worker through the session-record features
available in that DSH version. Depending on the deployment, use whichever of these is
available to you:

- In the browser at `url`, open the session's history, details, export or diagnostics
  view if the interface exposes one.
- Use a session-inspection tool, CLI command or HTTP endpoint provided by that DSH
  version to read the session's recorded messages and tool calls on the worker.

Prefer interfaces that go through DSH's own session query layer rather than assuming a
specific on-disk storage layout: DSH can store sessions in different backends (such as
JSONL files or SQLite), and file formats or RPC endpoint names can change across
releases. Do not open your own host session store by mistake: only read the session
inside this worker.

What to verify from the session record:

- **How the turn ended.** Did the model turn finish cleanly, or did it stop on an
  error (for example missing API credentials, a rate limit, or a model setting the
  provider rejected)? A page that looks normal can still contain a failed turn.
- **What tools actually ran and what came back.** Check the recorded tool calls,
  their arguments and their returned results. A model's own statement ("I checked
  it") is not proof that a tool ran.
- **Which model, preset and prompt produced the result.** Confirm the session used
  the model route and agent preset expected for this target, and read the assistant's
  final answer.

Read the session evidence before `dsh-playground stop` whenever possible, and note
which session (its id or timestamp) and source you used in your conclusion.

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
