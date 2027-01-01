---
name: dsh-web-profile-playground
description: Use when preparing or editing this package's playground config or targets, running a scenario, verifying plugin behavior in DSH Web, or starting a manual preview. It covers worker lifecycle, page checks, evidence collection, and verdicts.
---

# dsh-web-profile-playground

Run DSH `web` profiles as isolated container workers and verify plugins in DSH Web. Containers run through `runtime.containerCommand` in the config.

Invoke the CLI as `pnpm exec dsh-wpp` in a project that installs the package, or through an existing project task or script that invokes it; with another package runner, replace `pnpm exec`. `dsh-wpp` is the alias for `dsh-web-profile-playground`.

- **Target**: named seed fields under `targets` (`profile.packages`, `profile.patch`, files, `env`, mounts) that define a worker's initial state.
- **Scenario**: a named check (`id`, `steps`, `rubric`, optional `targets` and seed fields) in a script module matched by `scenarios` globs. `steps` run in order; `rubric` stays with you as the judge.
- **Worker**: one isolated instance per `(config, target, scenario)`. Its `slug` is `<target>` without a scenario or `<target>--<scenarioId>` with one (sanitized with a short hash suffix when needed). Files live at `<stateDir>/workers/<slug>/` and the container is `dsh-playground-<slug>`.

<a id="workflow"></a>
## Workflow

### 1. Locate config and invocation

- Use the config path, target or scenario named by the user when given.
- Otherwise search project files (excluding dependencies and build output) for `dsh-wpp` or `dsh-web-profile-playground` to find existing invocations.
- Search for script-module files named `playground.config` and read each candidate's `targets` and `--config` usage.
- Ask which config to use when more than one candidate remains.

Done when one config file path and one CLI invocation method are selected.

### 2. Prepare config within scope and privacy rules

- Reuse existing targets when they fit the task.
- Edit one config file and declare only the `targets` and `scenarios` needed for this request and any follow-up the user confirmed.
- Declare scenario entries and `scenarios` globs only in tasks that include scenarios; `scenarios` defaults to `[]` when omitted.
- Use `defineConfig({...})` as the default export for configs and `defineScenario({...})` for scenarios; relative paths resolve from the config file's directory.

Privacy rules for credentials and personal environment data:

- Source model credentials from environment variables or a `.env` file supplied by the user; host credential stores such as `$DSH_HOME/.credentials.yaml` stay out of configs and secret extraction.
- Keep secret values out of command output, logs, screenshots and replies.
- Ask for explicit user agreement before passing host credentials into a worker or writing a personal gateway address or local machine path into a shared config.
- Run pure UI checks without model credentials; require credentials only when sending model messages inside a worker.

Done when the config declares only what the agreed task requires and every credential reference has a user-supplied or approved source.

### 3. Check environment and capability

Run the environment check (or pass `--json` to the project's `doctor` task):

```sh
pnpm exec dsh-wpp doctor --config <path> --json
```

- `doctor` checks Node, `runtime.containerCommand`, host `dsh --version` and the worker image. When a config loads, a `config` check also validates scenario files and seed references (`profile.packages`, `assets`, `mounts.source`, `${VAR}`).
- On `image` failure: run `pnpm exec dsh-wpp image build --json` as a background job and poll it, because a first build downloads system and npm packages and can take many minutes. Progress streams to stderr; run `doctor` again when the build exits 0, and pass `--timeout <seconds>` to raise the default 30-minute limit.
- On `config` failure: run the project's build or pack command for missing package files, or fix the named config entry or `${VAR}` variable (ask the user when values are needed).
- For ad-hoc UI verification and scenario runs, use an available browser tool that can drive a page in its own session and take screenshots. Use page inspection or network observation when the check needs them.
- When no browser tool is available, tell the user and deliver manual preview instead.

Done when `doctor` exits 0 with `ok: true`, every `data.checks` entry is `ok: true`, the target exists in `targets`, and browser capability is ready (or the mode is manual preview).

### 4. Start the worker

Scenario run:

```sh
pnpm exec dsh-wpp prepare --target <name> --scenario <id> --config <path> --json
```

Ad-hoc UI verification or manual preview:

```sh
pnpm exec dsh-wpp prepare --target <name> --config <path> --json
```

- Record `slug`, `url`, `stateFile` and `scenarioFile` from `data` (read the JSON line when a runner prints extra lines).
- When using an existing project script or task, pass the same `--target`, `--scenario` and `--json` options and follow that runner's argument-forwarding convention. Never insert a `--` separator: it reaches `dsh-wpp` literally and fails with `USAGE`.
- When the worker already exists, collect any needed evidence, then rerun the same command with `--reset`. This archives the old directory to `<stateDir>/archive/<slug>/<timestamp>/` with `status: "stopped"` and `archivedAt`.
- For a manual preview that is already running, `prepare --reuse` checks the recorded state, the running container and the HTTP response, then prints the same URL without restarting or re-seeding. It applies only without `--scenario`. When `--reset` is also passed, `--reset` wins and the result includes a warning in `warnings`.
- When `slug` belongs to another `configFile`, give each config its own `runtime.stateDir`.
- Read `warnings`. An empty list is best-effort; when a page panel fails (such as `Refresh failed`), inspect HTTP responses and container logs to confirm `profile.patch` took effect.

Done when `prepare` exits 0 with `ok: true`, `data.url` answers HTTP, and `warnings` has been reviewed.

### 5. Drive and collect evidence

- **Manual preview**: hand `data.url` to the user and drive the page only when asked.
- **Ad-hoc UI verification**: perform the checks agreed with the user.
- **Scenario run**: read `steps` and `rubric` from `data.scenarioFile` and execute `steps` in order.
  - Send only `steps[i].text` to the session under test for prompt steps; perform UI steps yourself.
  - Keep `rubric` out of messages to the session under test.
  - Answer unspecified question cards with the recommended or first option and note your choice.
- Read evidence from the live worker using [Session evidence](#session-evidence) and judge it under [Verdicts](#verdicts).
- Run user- or scenario-requested report scripts before stopping.

Done when required actions are complete, required screenshots are saved and inspected, and each scenario `rubric` item has a verdict with an evidence pointer (or manual preview results are delivered).

### 6. Stop and clean on demand

For non-preview runs, close the browser session you opened and stop with the same `--target` and `--scenario` you started with (or the paired project stop script):

Scenario worker:

```sh
pnpm exec dsh-wpp stop --target <name> --scenario <id> --config <path>
```

Scenario-less worker (stops only this target's scenario-less instance):

```sh
pnpm exec dsh-wpp stop --target <name> --config <path>
```

All workers in `stateDir` (shared by configs sharing `stateDir`):

```sh
pnpm exec dsh-wpp stop --all --config <path>
```

- Leave manual previews running until the user asks to stop, and include the matching `stop` command in your reply.
- `stop` keeps files on disk. For disk cleanup, pass exactly one flag:

```sh
pnpm exec dsh-wpp clean --stopped --config <path>
pnpm exec dsh-wpp clean --archived --config <path>
```

`clean --stopped` removes `stopped` and `failed` worker directories (keeping locks and running workers); `clean --archived` removes archive buckets.

Done when `stop` exits 0 and `pnpm exec dsh-wpp list --config <path> --json` reports `status: "stopped"` for the targeted workers, or manual preview is running with stop instructions given to the user.

<a id="evidence"></a>
## Evidence and verdicts

### Complete screenshots

<a id="screenshots"></a>

Conversation pages scroll inside inner panels. At each screenshot point:

1. Find the conversation scroll container in the page snapshot. Where a scrollable element clips turns (`scrollHeight` > `clientHeight`), save its inline styles and temporarily set `height: auto`, `max-height: none`, `overflow: visible`.
2. Wait one paint, take a full-page screenshot, then restore every inline style you changed.
3. View the image yourself to confirm it is non-empty and shows the complete content. If no panel scrolls, take a normal full-page screenshot.

Save screenshots under `dirname(data.stateFile)/screenshots/`.

### Session evidence

<a id="session-evidence"></a>

Collect evidence from the worker at `data.url` with read-only queries before stopping it, scoped to this worker. Try these sources in order, moving on when one does not provide the fact:

1. **Page at `data.url`**: read session views, history, details, diagnostics or export actions; save exports under `dirname(data.stateFile)`.
2. **HTTP traffic**: observe the page's requests when opening session lists, history or details, and read their JSON responses. Replay a read request only when the page exposes the required headers and request shape.
3. **Startup logs**: read `web.log` beside `state.json` for `prepare` startup failures and initial plugin activation errors. It holds only startup-phase logs.
4. **Runtime logs**: for errors after a session starts (model provider rejections, runtime plugin or tool errors), check the page session, diagnostics or HTTP responses first; when more detail is needed, run `<containerCommand> logs <containerName>` (`containerName` comes from `state.json` or `list --json`).

For `rubric` items these sources cannot cover, judge `unverified` and state what you tried and what is missing.

### Verdicts

<a id="verdicts"></a>

Cross-check session facts before judging: turn outcomes and errors (`turn` completion vs early stop), actual tool calls with arguments and results (including permission or sandbox denials), and the model route, agent preset and prompts used. Model prose states intent; tool call records prove what ran.

- **UI items** (layout, visual state, dialogs, rendered content, feedback): live page and complete screenshots.
- **Behavior items** (model selected, tools run and results, permission decisions, plugin activation): session records.
- **Cross-check items** (tool results must match page cards): both sources, confirmed to agree.

| Verdict | When |
| --- | --- |
| `pass` | Evidence confirms the `rubric` item. |
| `fail` | Evidence contradicts the `rubric` item. |
| `unverified` | Evidence is missing, unreadable or ambiguous. Note what is missing for the user. |

Cite the session identifier and source (page view, HTTP request or log) in your report.

<a id="cli"></a>
## CLI reference

Load the bundled [CLI reference](CLI.md) when you need exact command syntax, config lookup rules, output fields, or error handling. Use the command's `--help` output and `error.message` as the authority when the installed package differs from that reference.
