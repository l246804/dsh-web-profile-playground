<a id="top"></a>
<div align="center">

<h1>dsh-web-profile-playground</h1>

<p><strong>Run real DeepSeek Harness web profile scenarios in isolated containers.</strong></p>

<p>English · <a href="./README.zh.md">中文</a></p>

<p>
  <a href="https://www.npmjs.com/package/dsh-web-profile-playground"><img src="https://img.shields.io/npm/v/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="npm version" /></a>
  <a href="https://github.com/l246804/dsh-web-profile-playground/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/l246804/dsh-web-profile-playground/ci.yml?style=flat-square&label=CI" alt="CI" /></a>
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/dsh-%3E%3D0.4.0--rc.1-1f6feb?style=flat-square" alt="dsh >=0.4.0-rc.1" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/npm/l/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="license" /></a>
</p>

<p>
  <a href="#overview">Overview</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-verification-works">How verification works</a> ·
  <a href="#cli-contract">CLI contract</a> ·
  <a href="#examples">Examples</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#containers-and-runtimes">Containers</a> ·
  <a href="#contributing">Contributing</a>
</p>

</div>

---

<a id="overview"></a>
## Overview

**dsh-web-profile-playground** prepares isolated DeepSeek Harness (`dsh`) `web` profile workers for plugin authors. Each worker runs in its own container, seeded from a named target and an optional scenario, and returns a reachable URL plus the host paths to its files.

The playground prepares environments. It does not drive a browser, score a run or define a report format. You (or your AI agent) drive the page and judge against the scenario's `rubric`.

- **Real, not mocked.** Every worker runs the real DSH `web` profile from an image pinned to your host `dsh --version`.
- **One seed model.** Targets and scenarios share the same fields for plugin packages, loader patch rows, files, environment variables and read-only mounts.
- **Agent-friendly.** A single-line `--json` CLI contract and a bundled verification skill work with your own browser tools.
- **Evidence preserved.** `stop` keeps all files; `prepare --reset` archives the old worker directory before rebuilding.

<a id="quick-start"></a>
## Quick start

Prerequisites:

- Node matching `engines.node` in this package.
- `dsh` on `PATH` (or pointed to by `DSH_BIN`). Images are built for the exact `dsh --version` found.
- A Docker-compatible CLI (`docker` by default; `podman` or `nerdctl` via `runtime.containerCommand`).

Install the package **as a dev dependency in the project that holds `playground.config.ts`**, so `import { defineConfig } from "dsh-web-profile-playground"` resolves there:

```sh
pnpm add -D dsh-web-profile-playground
# or: npm install -D dsh-web-profile-playground
```

Add `"type": "module"` to your `package.json` so Node loads `.ts` config and scenario files without a typeless-package warning. Below, `dsh-playground` means `pnpm exec dsh-playground` or `npx dsh-playground` in that project.

If you only want to run CLI commands without installing the package locally, use `npx --package=dsh-web-profile-playground dsh-playground ...` (or a global `npm install -g dsh-web-profile-playground` for the binary). Note that `npx dsh-playground` alone resolves a different npm package name and will not run this CLI, and a global-only install cannot satisfy bare imports inside `playground.config.ts`.

Create `playground.config.ts` in your project:

```ts
import { defineConfig } from "dsh-web-profile-playground";

export default defineConfig({
  runtime: { containerCommand: ["docker"] },
  targets: {
    dev: {
      env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" },
      workspace: { files: { "README.md": "# Hello\n" } },
    },
  },
  scenarios: ["./scenarios/*.ts"],
});
```

Create `scenarios/hello.ts`:

```ts
import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "hello",
  steps: [{ text: "Open the Web UI and confirm README.md is present in the workspace.", screenshot: "after" }],
  rubric: "Pass when README.md appears in the default workspace.",
  targets: ["dev"],
});
```

Build the worker image once for your host DSH version, then prepare and stop a worker:

```sh
export DEEPSEEK_API_KEY=...
dsh-playground doctor
dsh-playground image build
dsh-playground prepare --target dev --scenario hello --json
dsh-playground stop --target dev --scenario hello
```

`doctor` and `image build` also work before you create a config file; when no `playground.config.*` is present they default to `containerCommand: ["docker"]`. When you upgrade `dsh` on the host later, run `dsh-playground image build` once for the new version (see [Compatibility](#compatibility)).

For a manual preview with no scenario, omit `--scenario`. Next, read the bundled verification skill (`data.skillPath`) to drive the scenario.

<a id="how-verification-works"></a>
## How verification works

The playbook for driving a worker, taking complete screenshots and reading session evidence lives in one file, shipped with this package at `skills/dsh-web-profile-playground/SKILL.md`. It is a plain Markdown file: reading it does not register a skill with any loader.

1. **Read the playbook.** Run `dsh-playground list --json` (or `doctor` or `prepare`) and read `data.skillPath`. To remind a project's agent, add this line to the project's `AGENTS.md`:

   ```md
   Before checking a DSH web profile scenario, run `dsh-playground list --json` and read `data.skillPath`.
   ```

2. **Prepare and verify.** Follow the skill's workflow: run `prepare --json`, read `scenarioFile` and `skillPath`, drive the page in a browser tool, judge each `rubric` item with evidence, and run `stop` when done. `rubric` is never sent to the session under test.

Optional: to have DSH load it as a named skill instead of reading it by path, copy or symlink `skills/dsh-web-profile-playground/` from this package into `.agents/skills/` in your project (or `~/.agents/skills/` globally).

<a id="cli-contract"></a>
## CLI contract

Every command accepts `--config <path>` (default: `playground.config.{ts,mts,js,mjs,cjs}` in the current directory) and `--json`.

- **Output with `--json`:** exactly one JSON line on stdout for both success and failure, including argument errors such as unknown flags, missing `--target` or unknown subcommands. Human-readable progress and errors go to stderr.
- **Output without `--json`:** human-readable text on stdout; error messages go to stderr.
- **Help and version:** `--help` (or `-h`) prints help text on stdout and exits 0 (it does not emit JSON even if `--json` is passed). `dsh-playground --version` prints the package version.

### Commands and flags

| Command | Required flags | Optional flags | Purpose |
| --- | --- | --- | --- |
| `doctor` | none | `--config` | Check Node (`engines.node`), container CLI, host `dsh --version`, worker image tag/version and pnpm in the image, and print `skillPath`. Works without a config file. |
| `image build` | none | `--config` | Build the worker image from `docker/Dockerfile` tagged `dsh-playground:<host-dsh-version>-<arch>`. Works without a config file. |
| `list` | none | `--config` | List scenarios matched by `config.scenarios` and workers recorded under `stateDir`. |
| `prepare` | `--target <name>` | `--scenario <id>`, `--reset`, `--port <1-65535>`, `--config` | Validate seed inputs, start a worker and wait (up to 120 s) until its URL answers over HTTP. Without `--scenario` it is a manual preview. Existing workers require `--reset`. |
| `stop` | `--target <name>` or `--all` | `--scenario <id>`, `--config` | Stop and remove the worker's container and mark it `stopped`. Keeps all files. Idempotent for an already-stopped worker. `--all` attempts every worker even if one fails, then exits with the first error. |

Exit codes and error envelopes:

| Outcome | `error.code` | Exit code | Meaning |
| --- | --- | --- | --- |
| Success | (no `error`) | 0 | `{ "ok": true, "command": "<name>", "data": { ... } }` |
| Usage error | `USAGE` | 1 | Missing subcommand, unknown flag or subcommand, missing required flag, invalid `--port`, unknown target or scenario id, scenario not allowed for target, worker already exists without `--reset`, worker is busy in another playground process, worker does not exist on `stop` |
| Config error | `CONFIG` | 1 | Missing `playground.config` for `list`/`prepare`/`stop` (or explicit `--config` file not found); `playground.config` or scenario fails schema validation; forbidden or escaping seed path, overlapping files, duplicate or reserved mount target; missing asset/package/mount source; unset `${VAR}` in `env`; corrupt `state.json` |
| Environment error | `ENVIRONMENT` | 2 | Container CLI not runnable, `dsh` version unreadable, worker image missing or mismatched, profile setup container failed, `stop` cannot stop container, or an unexpected OS/command failure |
| Startup failure | `START_FAILED` | 2 | Worker container exited before reporting its URL, or its URL did not answer HTTP within the timeout |
| Internal error | `INTERNAL` | 1 | An unexpected error not covered above. Full stack trace is printed to stderr. |

Failure envelopes are `{ "ok": false, "command": "<name>", "error": { "code", "message" } }`. Only `doctor` also includes `data: { checks, skillPath }` on failure so callers can see which environment check failed.

Corrupted `state.json` handling: Playground never moves or deletes a worker directory whose `state.json` fails to parse, even under `prepare --reset`. The error message names the worker directory to move aside or remove manually so you can inspect its evidence first. Scenario lookup matches `scenario.id` in files matched by `scenarios`; every matched scenario file must itself be valid, so exclude draft files with a `!` glob pattern rather than leaving broken files alongside runnable ones.

### Success `data` fields

- **`doctor`:** `{ checks: [{ name, ok, detail }], skillPath }`. `checks` names are `node`, `containerCommand`, `dsh` and `image` (`image` is omitted if `dsh --version` or the container CLI failed).
- **`image build`:** `{ image: "<tag>" }`.
- **`list`:** `{ scenarios, workers, skillPath }`. Each entry of `scenarios` has `id`, `file` (absolute path) and `targets` (`string[] | null`). Each entry of `workers` has the worker's `state.json` fields (`version`, `key`, `target`, `scenario`, `status`, `containerName`, `url`, `error`, `createdAt`, `updatedAt`; optional fields appear only when set) plus `paths` (host directories including `home`, `dshHome`, `profileHome`, `documents`, `workspace`, `tmp`, `runtime`).
- **`prepare`:**

  | Field | Type | Meaning |
  | --- | --- | --- |
  | `key` | string | First 12 hex chars of the worker's sha256 key |
  | `url` | string | Reachable `http://127.0.0.1:<host-port>/?token=...` URL (or `host` network loopback in host mode) |
  | `workspace` | string | Host path to the default workspace (`<stateDir>/<key>/documents/deepseek-harness/default-workspace`) |
  | `dshHome` | string | Host path to `$DSH_HOME` (`profiles/`, `storages/`, `.env`, `cordis.patch.yml` live here) |
  | `home` | string | Host path to the container's OS user home (`HOME`) |
  | `profileHome` | string | Host path to `$DSH_HOME/profiles/web` |
  | `documents` | string | Host path to the `documents` mount |
  | `stateFile` | string | Host path to `state.json` |
  | `scenarioFile` | string \| null | Absolute path to the scenario file, or `null` for a manual preview |
  | `skillPath` | string | Absolute path of the bundled verification `SKILL.md` |
  | `warnings` | string[] | Best-effort lines matching `dsh: warning:` and failed/pending plugin entries seen in startup logs. Inspect the page and session evidence even when empty. |
  | `archiveDir` | string (optional) | Present only when `--reset` moved a previous worker directory to `<stateDir>/archive/<key>-<timestamp>-<pid>` |

- **`stop`:** `{ stopped: [ <worker state object as in list>, ... ] }`.

Other environment notes:
- **`DSH_BIN`** (optional environment variable): path or name of the host `dsh` binary used for version detection and image tag selection. Defaults to `dsh` on `PATH`. Container-internal `dsh` is unaffected.
- **`DSH_HOST`** and **`DSH_PORT`** inside the container are managed by the playground. Core variables (`DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR`, `DSH_PORT`, `DSH_HOST`) cannot be overridden through `seed.env`.

<a id="examples"></a>
## Examples

Four complete projects live under [examples/](./examples/README.md) (each directory has its own `playground.config.ts`):

- [01-manual-preview](./examples/01-manual-preview/README.md) — manual preview without a scenario; `clean` and `seeded` targets.
- [02-scenario-basics](./examples/02-scenario-basics/README.md) — two scenarios with `steps`, `rubric`, workspace seeds and screenshot markers.
- [03-plugin-sandbox](./examples/03-plugin-sandbox/README.md) — installing plugin tarballs via `profile.packages` and installing plugins on a running page.
- [04-custom-profile](./examples/04-custom-profile/README.md) — assembling a custom agent preset, custom tools and skills into a tailored profile, plus a plugin-side summary script.

<a id="configuration"></a>
## Configuration

All config, target and scenario objects use strict schemas. Unknown or misspelled fields and invalid seed values fail during config or scenario loading (before any container is started) with the field path in the message.

- **`playground.config.ts`** exports a config created with `defineConfig()`:
  - `runtime.containerCommand` (required): command array for a Docker-compatible CLI, e.g. `["docker"]`, `["podman"]` or `["nerdctl", "--namespace", "pg"]`.
  - `runtime.stateDir` (optional, default `".dsh-playground"`): resolved relative to the config file directory.
  - `runtime.networkMode` (optional, `"bridge"` default or `"host"`).
  - `targets` (required): map of non-empty target names to Seed objects.
  - `scenarios` (optional, default `[]`): glob patterns relative to the config directory, loaded with `tinyglobby` (`!` exclusions supported).
- **Target and scenario seed fields** (a scenario is `{ id, steps, rubric, targets? }` plus the same optional Seed fields):
  - `profile.packages`: plugin `.tgz` tarball paths relative to the config file's directory. Combined across target and scenario without duplicates. All listed tarballs must exist.
  - `profile.patch`: Cordis loader patch rows (each row has `id` or a non-empty `insert` list, plus override fields such as `name`, `disabled`, `config`). Rows with the same `id` merge with the scenario row replacing the target row; id-less rows append in order.
  - Four file roots with the same `{ files, assets }` shape: `workspace` (default workspace), `dshHome` (`$DSH_HOME`, `/dsh/dsh-home`), `home` (OS home, `/dsh/home`) and `profileHome` (`$DSH_HOME/profiles/web`).
    - `files` maps relative destination paths to UTF-8 strings. `assets` maps destination paths to a source path relative to the config directory (string) or `{ source, readonly }` (`readonly` defaults to `false`). Asset files and directories are copied with symlinks dereferenced.
    - Destination paths are normalized POSIX relative paths: `./notes.md` and `notes.md` are the same file. Paths must stay inside their root and may not overlap (a file cannot also be a directory prefix, e.g. `a` and `a/b.txt`).
    - `dshHome` forbids `cordis.patch.yml` (use `profile.patch`). `profileHome` forbids `cordis.patch.yml` and `package.json` (use `profile.patch` and `profile.packages`).
    - A destination path declared by both target and scenario throws `CONFIG` (including normalized duplicates and file/directory overlaps).
  - `env`: string map of container environment variables. Every `${VAR}` (matching `[A-Za-z_][A-Za-z0-9_]*`) is replaced from the host environment; an unset variable fails with `CONFIG`. Target and scenario must not declare the same `env` key. A `.env` file next to `playground.config.ts` is loaded into the host process environment (without overriding already-set variables) before config and `env` evaluation.
  - `mounts`: `{ source, target, readonly? }` list (`readonly` defaults to `true`). `source` is relative to the config directory and must exist. `target` must be a new top-level directory directly under `/dsh` (for example `/dsh/team-skills`), not `.`/`..`, not nested, and not containing `:`. Duplicate `target` values within one side or across target and scenario are rejected.
- **Scenario files** export a default `defineScenario({ ... })` object: `id` (lowercase letters, digits, hyphens), `steps` (non-empty array of `{ text, screenshot?: "before" | "after" | "both" }`), `rubric` (string), optional `targets` (non-empty array of existing target names; when omitted the scenario applies to every target).

For exact types, use editor autocomplete on `defineConfig()` and `defineScenario()`, or read the exported TypeScript types (`PlaygroundConfig`, `Target`, `Scenario`, `Seed`).

<a id="compatibility"></a>
### Compatibility

`package.json` `engines.dsh` (`>=0.4.0-rc.1`) records the baseline this package was developed and tested against (`0.4.0-rc.1`). It is an informational baseline, not a runtime gate: the playground does not check `engines.dsh` at runtime. Worker images always build the exact version reported by host `dsh --version`. When you upgrade `dsh` on the host, run `dsh-playground image build` and run a minimal scenario to confirm behavior.

When wiring models:
- Pass an API key with `env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" }` or write `$DSH_HOME/.env` via `dshHome.files`. Do not put `DSH_HOME` in `.env`.
- With `networkMode: "bridge"`, the container's `127.0.0.1` is the container itself. Point local host gateways at `http://host.docker.internal:<port>` (the CLI adds `--add-host host.docker.internal:host-gateway` in bridge mode). With `"host"` networking, `127.0.0.1` names the host. The CLI never rewrites your patch strings.

<a id="containers-and-runtimes"></a>
## Containers and runtimes

The playground calls standard Docker-compatible CLI subcommands (`build`, `run`, `logs`, `inspect`, `image inspect`, `stop`, `rm`) with the binary and prefix flags from `runtime.containerCommand`. The Dockerfile (`docker/Dockerfile`) uses `node:24-slim` and installs `pnpm` (`PNPM_VERSION` build arg, default `12.15.0`) and `@deepseek-ai/dsh` (build arg `DSH_VERSION`) globally via `npm install -g`.

- **Docker** is the runtime verified end to end by the tests and examples.
- **Podman and nerdctl** can be selected with `containerCommand` (for example `["podman"]` or `["nerdctl", "--namespace", "pg"]`). Rootless Podman UID mappings and some flags differ from Docker; run `dsh-playground doctor` and try a minimal `prepare` before relying on them.

Workers run with a read-only root filesystem, `--init`, `--cap-drop ALL` and `no-new-privileges`, and as the host UID/GID on Linux. Only the worker's own directories plus explicit `mounts` are mounted. Isolation settings (`hmr` and `client-hmr` off, `documentsDirectory` set to `/dsh/documents`) go to `$DSH_HOME/cordis.patch.yml` unless overridden by a user `profile.patch` row with the same `id`; user `profile.patch` rows go to `$DSH_HOME/profiles/web/cordis.patch.yml`.

<a id="contributing"></a>
## Contributing

Development setup, test commands, architecture notes and the release workflow (`bumpp`, `changelogithub` and npm Trusted Publishing) are documented in [CONTRIBUTING.md](./CONTRIBUTING.md) and [docs/architecture.md](./docs/architecture.md).

---

> [!NOTE]
> dsh-web-profile-playground is an unofficial community project and is not affiliated with DeepSeek. Licensed under [MIT](./LICENSE).
