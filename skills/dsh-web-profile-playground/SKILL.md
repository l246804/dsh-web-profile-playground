---
name: dsh-web-profile-playground
description: Prepare an isolated DSH web profile worker, run one scenario at it, and collect the screenshots a scenario asks for.
---

# dsh-web-profile-playground

Use this skill when a task asks you to check a DSH Web profile scenario against the real
DSH Web UI.

## Commands

1. `dsh-playground doctor --json` checks the environment. If it reports a missing image,
   run `dsh-playground image build`.
2. `dsh-playground prepare --scenario <id> --target <name> --json` starts a worker and
   returns `key`, `url`, `home`, `workspace`, `documents`, `stateFile`, `scenarioFile`,
   `skillPath`, `warnings` and `archiveDir` when this run archived an old worker.
   `warnings` lists non-fatal DSH startup warnings such as a plugin that failed to
   activate (`Error: cannot get property "tools" without inject`). Read it before
   driving the page: a missing plugin still lets the page open.
3. `dsh-playground prepare --target <name> --json` is a manual preview. It has no
   scenario and no screenshot requirement.
4. `dsh-playground stop --target <name> --scenario <id>` stops a scenario worker; add
   `--scenario` whenever `prepare` used `--scenario`. `stop --target <name>` stops a
   manual preview. `stop --all` stops every worker. Stopping is idempotent and keeps its
   files.
5. `dsh-playground list --json` returns the known scenarios (`id`, `file`, `targets`),
   the workers (`state` fields plus `paths`) and `skillPath`.
6. `prepare --port <n>` picks the host port (1-65535); omit it to pick a free port.
7. `prepare --reset` rebuilds an existing worker: the old directory is moved to
   `<stateDir>/archive/<key>-<timestamp>/` (reported as `archiveDir`) rather than
   deleted, then a clean worker directory is created.

Every command accepts `--json`. stdout is exactly one JSON object: success
`{ "ok": true, "command": "<name>", "data": ... }`; failure
`{ "ok": false, "command": "<name>", "error": { "code": "<CODE>", "message": "..." } }`.
A failed `doctor` also carries `data: { checks, skillPath }`, and its code is
`ENVIRONMENT`. Exit codes: 0 success, 1 config or usage error (`CONFIG`, `USAGE`),
2 environment or container failure (`ENVIRONMENT`, `START_FAILED`). `skillPath` is the
absolute path of this file.

## Seeding a worker

A target in the config and a scenario export share the same seed fields. The target
seed is applied first and the scenario seed adds to it; the same destination path or
env key in both is an error.

- `profile.packages`: tarball paths relative to the config directory. Core stages a
  copy in `<home>/.playground-packages/` and installs it into the web profile with
  `dsh plugin --profile web add` inside a one-shot container of the worker image, so
  the pnpm store and tarball paths recorded in the profile are valid inside the worker.
- `profile.patch`: loader patch rows with an `id` (plus any loader overrides such as
  `name`/`disabled`/`config`/`group`/`inject`/`intercept`) or an `insert: [...]` list.
  They are merged into the profile layer, `<home>/profiles/web/cordis.patch.yml`.
  Wrap DSH `!!js` expressions in `js("...")` (or ``js`...` ``) imported from the
  package so they serialize as real `!!js` YAML scalars; plain strings stay literal.
  The playground always writes the isolation baseline (`hmr` and `client-hmr` disabled,
  `workspace-controller` documents directory `/dsh/documents`) to the home layer; a
  row in `profile.patch` with the same id overrides it.
- `workspace.files`: path -> content, written under the worker workspace.
- `workspace.assets`: path -> source path, or `{ source, root?: "workspace" | "home", readonly? }`;
  copies a file or a directory relative to the config directory.
- `home.files`: path -> content, written under `$DSH_HOME` (for example `.env`,
  a plugin's own `<plugin-name>/settings.json`, or `AGENTS.md`).
- `home.assets`: same forms as `workspace.assets`, default root `"home"`.
- `env`: environment variables passed to the worker container. Values may reference a
  host variable as `"${VAR}"`; it is resolved at prepare time and a missing host
  variable is an error naming it.
- `mounts`: extra read-only mounts `{ source, target, readonly? }`. `source` is
  relative to the config directory, `target` must be a new top-level directory under
  `/dsh` such as `/dsh/team-skills` (not a path inside `/dsh/home`, `/dsh/documents` and the
  other built-in mounts). `readonly` defaults to true.

Credentials: `home.files: { ".env": "DEEPSEEK_API_KEY=..." }` writes `$DSH_HOME/.env`
and `env: { DEEPSEEK_API_KEY: "..." }` (or `"${MY_KEY}"`) sets the container
environment; both work as the DSH credential fallback. Never put bootstrap-only
variables such as `DSH_HOME`, `DSH_PORT`, `HOME`, `XDG_RUNTIME_DIR` or `TMPDIR` in
`$DSH_HOME/.env` (for example through `home.files`): DSH refuses to start, and `env`
cannot override the playground's core variables anyway.

Networking: in the default `bridge` network mode the container's `127.0.0.1` and
`localhost` mean the container itself. If a model gateway or local service listens on a
host port (for example `http://127.0.0.1:8317/v1`), write the provider `baseURL` in the
`profile.patch` row (for example an `llm-pi-ai` provider) as
`http://host.docker.internal:<port>/...`; the playground adds
`--add-host host.docker.internal:host-gateway` in bridge mode. With
`networkMode: "host"`, `127.0.0.1` works directly.

The worker image includes `pnpm` (via an offline corepack cache) and `git`, so a
plugin can be installed from the page at runtime. A tarball installed at runtime is
only kept while it lives in the worker home: with `--reset` the old home is archived
and a fresh one is created, so a tarball that only existed under `/tmp` (tmpfs) is gone.

## Driving the scenario

Read `scenarioFile` and follow its `steps` in the browser at `url`. The scenario's
`rubric` is for your judgement and does not go to the session under test. Send only
the task text from the steps to that session.

When a step has `screenshot`, take a complete screenshot at that boundary (`before`,
`after`, or `both`).

A complete screenshot includes every scrollable area. Before capture, find elements
whose `scrollHeight` exceeds `clientHeight` and set `height: auto`, `max-height: none`,
and `overflow: visible`. Wait for paint, take the page screenshot, then restore the
original styles. A normal viewport screenshot is not enough.

Session files are already in the worker home after the run. Read them there; the
playground does not parse them. DSH stores them under
`<home>/sessions/<encoded-cwd>/<session-id>/session.v4.jsonl.zstd` (zstd-compressed
JSONL, decompression built into `node:zlib.zstdDecompressSync`).

When setting a `reasoningEffort` on `agent-default-model`, check the model's entry
in `llm-deepseek` / `llm-pi-ai`: a custom `pi-ai` model without `reasoning: true`
rejects `reasoningEffort` with `UNSUPPORTED_REASONING_EFFORT` when a session runs.

## Boundaries

The playground does not judge, report, or analyze. Write any report your own task asks
for. It also never operates a browser; use your browser tool.
