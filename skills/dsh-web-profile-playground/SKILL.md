---
name: dsh-web-profile-playground
description: Run isolated DeepSeek Harness web profile workers and verify plugins in DSH Web. Use when verifying plugin UI in a temporary worker, running user-defined scenarios against their rubric, or starting a manual preview of a target.
---

# dsh-web-profile-playground

<p>English · <a href="./SKILL.zh.md">中文</a></p>

This playbook runs DeepSeek Harness (`dsh`) `web` profiles in isolated Docker containers so you can verify plugins without touching the DSH environment installed on the host. Each worker runs in its own container with its own home, workspace and URL.

Commands below use `dsh-wpp`, the short alias for the `dsh-web-profile-playground` binary. Both names run the exact same CLI. In a project that has `dsh-web-profile-playground` installed, run it through the project package runner, for example `pnpm exec dsh-wpp ...`.

Core concepts:

- **Target**: a named starting configuration listed under `targets` in `playground.config.*`, such as plugin packages (`profile.packages`), `patch` rows (`profile.patch`), initial files and environment variables.
- **Scenario**: a named check (`id`, `steps`, `rubric`, plus optional `targets` and seed fields) defined in a file matched by `scenarios` in the config. `steps` are the ordered instructions and `rubric` is the pass criteria.
- **Worker**: one isolated running instance identified by its config file, `target` and `scenario`. A target's run without a scenario and its scenario runs are different workers.

## Choose the mode

Match the request to one of three modes before starting a worker.

| Mode | When to use | Before starting |
| --- | --- | --- |
| Ad-hoc UI verification | You verify plugin UI behavior yourself by opening a worker and driving the page, without a predefined scenario. | Read the config file to find its `targets` keys. Use a target listed there, or confirm with the user which target to use and what initial state to add to the config before editing it. |
| Scenario run | Run one or more scenarios the user defined against their `steps` and `rubric`. | Confirm the scenario `id` exists in the config and read each scenario's `targets` list. When that list is set, run the scenario only on one of those targets. |
| Manual preview | The user wants a URL to operate the UI themselves without scenario judging. | Confirm the target name is in `targets` in the config. Start the worker, hand `data.url` to the user, and wait for the user to tell you when to stop. |

If no config file exists or `targets` is empty, ask the user which target they want and get their agreement before creating or editing a config. Sending model messages in a worker needs the credentials the target expects, such as `DEEPSEEK_API_KEY` in the host environment or a `.env` file beside the config. Pure UI checks that send no model messages work without model credentials.

## Workflow

1. **Check targets and environment.** Read the config file (from the user, or `playground.config.*` in the current directory) and check its `targets` for the target name you will use. Run `dsh-wpp doctor --json` with `--config <path>` when the config is elsewhere. When `doctor` fails only on the `image` check because the worker image is missing or its DSH version differs, run `dsh-wpp image build --json` and then `dsh-wpp doctor --json` again.
   Done when the target name is in `targets` and `doctor` exits 0 with `ok: true` and every entry in `data.checks` has `ok: true`. If `doctor` still fails, report `error.message` and any failed entries in `data.checks` to the user and resolve the failure together before starting a worker.

2. **Start a worker.** Run `prepare` for the mode you chose:
   - Scenario run: `dsh-wpp prepare --target <name> --scenario <id> --json`
   - Ad-hoc UI verification or manual preview: `dsh-wpp prepare --target <name> --json`

   Parse the single JSON line on stdout and record `data.key`, `data.url`, `data.stateFile` and `data.scenarioFile`. When `prepare` reports the worker already exists, collect evidence from the running worker or ask the user first. Then rerun the same `prepare` with `--reset`, which archives the old worker directory.
   Done when `prepare` exits 0 with `ok: true` and `data.url` answers an HTTP request. Read `data.warnings` for plugin activation or config errors. Warnings are best-effort, so an empty list still leaves `profile.patch` rows unproven and you confirm them in the page or the session. Fix reported problems and rebuild with `--reset` before verifying behavior.

3. **Drive the page.** Open `data.url` (it carries the auth token) in a browser tool using a dedicated browser session or context for this worker. For a scenario run, read `steps` and `rubric` from `data.scenarioFile` and follow `steps` in order. Send only `steps[i].text` to the session under test when a step asks you to message the agent, and do UI steps in the page. Keep `rubric` private to your own context so the model under test is not told the pass criteria. If a question card appears and `steps` gives no answer, pick the recommended option or the first option and note your choice. For ad-hoc UI verification, perform the checks you agreed on with the user. For a manual preview, give `data.url` to the user and drive the page only if asked. Capture complete screenshots using the [Complete screenshots](#complete-screenshots) steps and save them on the host in `dirname(data.stateFile)`, such as `<stateDir>/<key>/screenshots/` outside the mounted workspace. Wait for any asynchronous work a step started to finish before taking final screenshots.
   Done when every required page action has run and every requested screenshot is saved on disk and non-empty.

4. **Collect evidence and report.** For a scenario run, read [session evidence](#session-evidence) while the worker is still up, then judge each `rubric` item using [judging evidence](#judging-evidence). If `steps` or the user asks for a script against the running worker, such as a summary script, run it before stopping. For ad-hoc UI verification, report what you checked, what happened, and the screenshots or session facts behind your conclusion. For a manual preview, give the user `data.url` and stop only when asked.
   Done when every scenario `rubric` item has a verdict and an evidence pointer, or your ad-hoc check or preview results are with the user. You have also inspected every screenshot yourself.

5. **Stop the worker.** Close your browser session first, then stop the worker:
   - Scenario worker: `dsh-wpp stop --target <name> --scenario <id>`
   - Worker started without a scenario: `dsh-wpp stop --target <name>` stops only that target's scenario-less worker while scenario workers on the same target keep running.
   - Every worker recorded in `runtime.stateDir`: `dsh-wpp stop --all`. Configs sharing the same `stateDir` share this list.

   Done when `stop` exits 0 and `dsh-wpp list --json` reports `status: "stopped"` for those workers. Stopping keeps all files on disk for later inspection.

## Evidence and verdicts

### Complete screenshots

Conversation pages often scroll inside an inner panel, so a plain viewport capture can cut off earlier turns. At each screenshot point:

1. Inspect the page snapshot for the conversation scroll container. When turns are clipped inside a scrollable element, where `scrollHeight` exceeds `clientHeight`, temporarily set `height: auto`, `max-height: none` and `overflow: visible` on it and record its previous inline styles.
2. Wait for one paint, then take a full-page screenshot.
3. Restore every inline style you changed, view the image yourself, and confirm it is non-empty and shows the full conversation you meant to capture. If no inner panel scrolls, a normal full-page screenshot is enough.

### Session evidence

Read session evidence from the worker at `data.url` before stopping it, keeping every query read-only. DSH interfaces and storage layouts change across releases, so discover what this version exposes in the moment. Scope every lookup to the worker behind `data.url` so you read this worker's own sessions.

Try these evidence sources in order, moving to the next one only when the current source cannot cover the facts listed below:

1. **Use the page at `data.url`.** Check the session view and its menus for history, session details, diagnostics or export actions. Read the conversation there and, when an export or download is offered, save it under `dirname(data.stateFile)`.
2. **Observe the worker's own HTTP traffic.** When the page view leaves gaps, capture the network requests the page at `data.url` sends while you open session lists, history or details in it. Read the JSON responses those requests already return, or replay one captured read request with the headers the page sent. Treat endpoint paths and payload shapes as whatever this version actually returned.
3. **Check logs for startup or provider failures.** Read `web.log` in the same host directory as `stateFile` when a session fails before producing turns, for example on plugin load errors or model provider rejections.

If none of these sources yields a piece of evidence in this DSH version, mark the `rubric` items that depend on it `unverified` and state what you tried and what is missing.

From the session records you found, verify:

- **Turn outcome.** Whether each turn finished normally or stopped early, whether the session is still running, and any error message recorded for the turn. A page that looks fine can still hide a failed turn caused by missing credentials, rate limits or rejected model settings.
- **Tool calls and results.** Which tools actually ran, the arguments passed to them and what each returned, including permission or sandbox denials.
- **Model, preset and messages.** Which model route and agent preset the session used, the prompts sent into the session, and the assistant's replies.

In your report, cite the session identifier and where you read the record, such as the page history view or a specific HTTP request to `data.url`.

### Judging evidence

Match evidence to each `rubric` item's kind:

- **UI items** (layout, visual state, dialogs, rendered output, interaction feedback): rely on the live page and your complete screenshots.
- **Behavior items** (selected model, tools run and their results, permission or sandbox decisions, plugin activation): rely on session records. Model prose describes intent, whereas recorded tool calls and results show what executed.
- **Cross-check items.** When a `rubric` item covers both UI and behavior, such as a tool result that must match a card on screen, check both sources and confirm they agree.

Give each `rubric` item one verdict and its evidence pointer, such as a screenshot path, a saved export path or a summary of session records with the source you read:

| Verdict | When |
| --- | --- |
| `pass` | Evidence confirms the `rubric` item. |
| `fail` | Evidence contradicts the `rubric` item. |
| `unverified` | Required evidence is missing, unreadable or ambiguous. State what evidence is missing and leave the item for the user to decide. |

## CLI reference

Pass `--config <path>` after the subcommand when the config file is not in your current working directory, for example `dsh-wpp list --config playground/playground.config.ts`. Without `--config`, the CLI looks only in the current working directory for a config module named `playground.config` in any script or data format the loader supports, and does not search parent directories. Relative paths in the config (`runtime.stateDir`, `scenarios`, `profile.packages` and mount sources) resolve from the config file's directory.

Use `dsh-wpp list --json` to list scenario definitions and recorded workers. Read `targets` in the config file to enumerate targets. Its `data` holds:
- `scenarios` is `[{ id, file, targets }]`, where `targets` lists the target names allowed for that scenario and `null` allows all config targets.
- `workers` comes from `state.json` and lists previously prepared workers with `target`, `scenario` (`null` when created without `--scenario`), `status` (`preparing`, `running`, `stopped` or `failed`), `url` and host `paths`. A recorded `running` status means it was running when last checked and the container may since have exited.

| Command | Required | Optional | Purpose | `data` on success |
| --- | --- | --- | --- | --- |
| `dsh-wpp skill` | none | `--zh`, `--json` | Print the skill file path, `SKILL.zh.md` with `--zh`. Needs no config and no Docker. Prints a plain path without `--json`. | `{ path }` |
| `dsh-wpp doctor` | none | `--config`, `--json` | Check Node version, container CLI, host `dsh --version` and worker image. Works without a config. | `{ checks: [{ name, ok, detail }] }` |
| `dsh-wpp image build` | none | `--config`, `--json` | Build image `dsh-web-profile-playground:<host-dsh-version>-<arch>` matching your host DSH version. Works without a config. | `{ image }` |
| `dsh-wpp list` | none | `--config`, `--json` | List matched scenarios and recorded workers in `stateDir`. | `{ scenarios: [...], workers: [...] }` |
| `dsh-wpp prepare` | `--target <name>` | `--scenario <id>`, `--reset`, `--port <1-65535>`, `--config`, `--json` | Validate inputs, start a worker and wait up to 120s for HTTP. Omit `--scenario` for ad-hoc UI verification or a manual preview. | See the `prepare` `data` table below |
| `dsh-wpp stop` | `--target <name>` or `--all` | `--scenario <id>`, `--config`, `--json` | Stop and remove containers while keeping files on disk. Use either `--target` or `--all`. | `{ stopped: [...] }` |

Output and error rules:

- With `--json`, stdout is one JSON line. Success returns `{ "ok": true, ... }`. Failure returns `{ "ok": false, ... }` with `error.code` and `error.message`, and some failures attach `data`. Parse stdout only when neither `--help` nor `--version` is present.

| `error.code` | Exit | Meaning and next step |
| --- | --- | --- |
| `USAGE` | 1 | Bad command arguments, or a request the loaded config rejects such as an unknown target, a scenario disallowed on that target, or an existing worker started without `--reset`. Read `error.message` for the exact reason, fix the arguments or confirm the target with the user. |
| `CONFIG` | 1 | A config file, scenario file or `state.json` is missing or invalid, or a seed reference such as a package path or `${VAR}` cannot resolve. Read `error.message` for the file, field and path, fix the cause or ask the user, and only then run `prepare` again. A corrupt `state.json` leaves its directory untouched on disk even with `--reset`. Hand the path in the error to the user. |
| `ENVIRONMENT` | 2 | The container CLI, host `dsh`, worker image, profile setup or container stop step failed. Run `dsh-wpp doctor --json` and resolve the failed check before retrying. |
| `START_FAILED` | 2 | The container exited before printing a URL or timed out answering HTTP. Read `web.log` in the `stateFile` directory and report the cause. |
| `INTERNAL` | 1 | An unexpected exception. Report `error.message` and the stack trace on stderr to the user. |

Fields of `prepare --json` `data`:

| Field | Meaning |
| --- | --- |
| `key` | Short hash identifying this worker on disk, stored under `<stateDir>/<key>/` |
| `url` | Reachable URL including the auth token |
| `scenarioFile` | Absolute scenario file path, or `null` when started without `--scenario` |
| `dshHome`, `home`, `profileHome`, `workspace`, `documents` | Host paths to the worker's seeded directories: its DSH data root, container OS home, `web` profile directory, default workspace and mounted documents directory |
| `stateFile` | Host path to `state.json`, with `web.log` in the same directory |
| `warnings` | Best-effort startup warning lines collected from container logs |
| `archiveDir` | Present only when `--reset` archived a previous worker directory |
