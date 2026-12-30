<div align="center">
  <img src="./docs/assets/logo/logo.svg" width="128" alt="dsh-web-profile-playground logo" />

  <h1>dsh-web-profile-playground</h1>

  <p><strong>Run real DeepSeek Harness web profiles in isolated, clean containers without affecting the host's DSH setup.</strong></p>

  <p>English · <a href="./README.zh.md">中文</a></p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-web-profile-playground"><img src="https://img.shields.io/npm/v/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="npm version" /></a>
    <a href="https://github.com/l246804/dsh-web-profile-playground/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/l246804/dsh-web-profile-playground/ci.yml?style=flat-square&label=CI" alt="CI" /></a>
    <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-1fa669?style=flat-square" alt="Node version" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/dsh-%3E%3D0.4.0--rc.1-1f6feb?style=flat-square" alt="dsh version" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/npm/l/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="license" /></a>
  </p>

  <p>
    <a href="#overview">✨ Overview</a> ·
    <a href="#quick-start">🚀 Quick start</a> ·
    <a href="#how-verification-works">🧪 Verification skill</a> ·
    <a href="#configuration">⚙️ Configuration</a> ·
    <a href="#cli-contract">⌨️ CLI contract</a> ·
    <a href="#examples">📦 Examples</a> ·
    <a href="#containers-and-runtimes">🐳 Containers & network</a>
  </p>
</div>

---

`dsh-web-profile-playground` starts real DeepSeek Harness (`dsh`) `web` profiles inside isolated containers, seeded from a named target and optionally checked by scenarios. The playground only prepares and stops environments. You or your agent drive the page, collect evidence, and judge the results.

- **Never touches the host DSH setup**: plugin installs, `patch` edits, and session data stay inside the container and a dedicated host folder (`<stateDir>/<key>/`). Your local `$DSH_HOME` and active profiles stay untouched.
- **Clean screenshots safe to share**: every worker starts with a fresh home, empty session history, and its own workspace. No personal avatar, nickname, API keys, or past conversations from your host DSH appear on the page.
- **Matches host DSH version**: images are built for the exact version reported by host `dsh --version`.
- **Evidence is never deleted**: `stop` keeps files on disk, and `prepare --reset` archives the old directory before rebuilding.

> [!WARNING]
> **Local project use only. Never install globally.** Install with `pnpm add -D dsh-web-profile-playground` instead of `npm install -g` or `pnpm add -g`; global installs break imports in `playground.config.ts`. Use `pnpm exec dsh-wpp ...` or `pnpm exec dsh-web-profile-playground ...` so commands run the local version.

<a id="overview"></a>
## ✨ Overview

| Term | Meaning |
| --- | --- |
| **Target** (`targets`) | A named starting state: which plugin packages to preinstall, `patch` rows, files, and environment variables. |
| **Scenario** (`defineScenario`) | A named check with `id`, `steps`, `rubric`, and optional `targets` restrictions. A scenario can also add its own seed fields. |
| **Worker** | One isolated container instance started by `prepare`, identified by `(config file, target, scenario)`. A run without a scenario and a scenario run on the same target are two different workers. |
| **Skill** | A bundled skill document that teaches an agent how to start workers, drive pages, take complete screenshots, query session evidence, and judge a `rubric`. |

<a id="quick-start"></a>
## 🚀 Quick start

### Requirements

| Dependency | Requirement |
| --- | --- |
| Node.js | `^24.22.3` or `>=26.13.1` |
| DeepSeek Harness | `dsh` on `PATH` (`dsh --version` works), or `DSH_BIN` pointing to it |
| Container runtime | Docker by default; Podman or nerdctl can be configured in the config file |

Run `doctor` after installing the package to check all three automatically.

> [!NOTE]
> Examples below use `pnpm`. If your project uses `npm`, substitute your package manager commands (`npm install -D` for `pnpm add -D`, and `npm exec --` for `pnpm exec`). You can also call `dsh-web-profile-playground` (full name) or `dsh-wpp` (short alias); both run the exact same binary.

### 1. Install and create `playground/`

Keep playground files in a dedicated `playground/` directory inside your project. Every relative path in the config (state directory, `.env`, scenario globs, plugin packages, and asset paths) resolves relative to the **config file's directory**, regardless of where you run the command from. Putting the config in `playground/` keeps runtime state (`playground/.dsh-playground/`) and `.env` inside that folder and out of your project root.

Run in your project root:

```sh
pnpm add -D dsh-web-profile-playground
mkdir -p playground/scenarios
```

Adding `"type": "module"` to the project's `package.json` is recommended when using `.ts` scenario files, to avoid Node's `MODULE_TYPELESS_PACKAGE_JSON` warning.

Create `playground/playground.config.ts` (`clean` and `local` are custom target names we chose for this example):

```ts
import { defineConfig } from "dsh-web-profile-playground";

export default defineConfig({
  runtime: { containerCommand: ["docker"] },
  targets: {
    clean: {},
    local: {
      env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" },
      workspace: {
        files: { "README.md": "# Playground workspace\n" },
      },
      profile: {
        patch: [
          { id: "locale", name: "@deepseek-ai/dsh-client-locale", config: { preference: "zh" } },
        ],
      },
    },
  },
  scenarios: ["./scenarios/*.ts"],
});
```

The two targets differ in what they seed: `clean` is an empty baseline (`{}`) with no plugins or API key, suited to pure UI checks; `local` seeds a workspace `README.md`, switches the UI to Chinese, and passes your host `DEEPSEEK_API_KEY` into the container, suited to model conversation tests.

To run a scenario, create `playground/scenarios/hello.ts`:

```ts
import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "hello",
  steps: [
    {
      text: "Open the Web UI and confirm README.md is present in the workspace.",
      screenshot: "after",
    },
  ],
  rubric: "Pass when README.md appears in the default workspace.",
  targets: ["local"],
});
```

A scenario's `targets` field restricts which targets it may run on. Writing `["local"]` allows it to run only on the `local` target because `README.md` is seeded there. Omitting `targets` allows it on any target.

### 2. Manual preview (open the page yourself)

`prepare` without `--scenario` applies only the target's starting state and does not run scenario steps. It prints a URL with an auth token that you can open in your browser to click around, install plugins, or walk through a flow by hand.

Run from your project root:

```sh
# Build the worker image once for your host dsh version (re-run only after upgrading dsh)
pnpm exec dsh-wpp image build

# Check environment and image readiness
pnpm exec dsh-wpp doctor --config playground/playground.config.ts --json

# Start a manual preview on the clean target (pure UI)
pnpm exec dsh-wpp prepare --target clean --config playground/playground.config.ts --json
```

The `local` target references `${DEEPSEEK_API_KEY}`, so `prepare` on it always needs that variable set on the host even if you only click around the UI.

Or `cd` into `playground/` and omit `--config`:

```sh
cd playground
export DEEPSEEK_API_KEY=... # needed only when a target references ${DEEPSEEK_API_KEY}
pnpm exec dsh-wpp prepare --target local --json
```

Open the returned `data.url` in your browser. Stop it when you are done:

```sh
# Stop the manual preview on target clean
pnpm exec dsh-wpp stop --target clean --config playground/playground.config.ts

# Or stop every worker recorded in this stateDir from inside playground/
cd playground && pnpm exec dsh-wpp stop --all
```

Rebuilding an existing worker requires `--reset` (the old directory is moved into `.dsh-playground/archive/` first). Add `playground/.dsh-playground/` and `playground/.env` to your project's `.gitignore`.

### 3. Let an agent start a worker for ad-hoc UI verification

When you have just changed a plugin's UI and have no formal scenario yet, you can hand the task straight to an agent to verify on its own. The prerequisite is that a **target is already configured**: the agent checks `targets` in your config for a target name (such as `local`), and asks you which target to use or what initial state to configure if no suitable target exists instead of making one up.

Send a prompt like this to your agent (it follows the ad-hoc UI verification mode in the [verification skill](#how-verification-works)):

```text
Read playground/playground.config.ts to confirm the target, then start a standalone playground worker
on target local (without a scenario). Install and verify my plugin's UI in the plugin manager page,
save screenshots as evidence, and stop the worker when finished.
```

The agent opens the worker in its own browser session, checks each item, takes complete screenshots, and cross-checks session evidence for actual tool calls before stopping the worker with `stop --target <name>`. Without `--scenario`, `stop` only stops the worker started without a scenario and leaves scenario workers on the same target running.

### 4. Run scenarios

When scenarios already define steps and criteria, run them via an agent or follow the skill:

```sh
pnpm exec dsh-wpp prepare --target local --scenario hello --config playground/playground.config.ts --json
```

An agent following the skill reads `steps` and `rubric` from `data.scenarioFile` and executes the steps in order (`rubric` stays with the verifier and is never sent to the session under test). It collects page screenshots and session evidence, gives each item a `pass`, `fail` or `unverified` verdict, and stops the worker afterwards.

> [!TIP]
> Because `local` references `${DEEPSEEK_API_KEY}`, export it first with `export DEEPSEEK_API_KEY=...` (or put it in `playground/.env`).

<a id="how-verification-works"></a>
## 🧪 Verification skill

The bundled verification skill is a playbook written for agents. It covers ad-hoc UI verification, scenario runs and manual previews, and explains how to take complete screenshots, read session evidence from the running DSH version and judge `pass`, `fail` or `unverified` verdicts. Read the full text in [the verification skill](./skills/dsh-web-profile-playground/SKILL.md).

There are two ways to give the skill to an agent in your project:

| Method | How to use it | Best for |
| --- | --- | --- |
| **Install with `skills`** | Use the [`skills` CLI](https://www.npmjs.com/package/skills) to install into `.agents/skills/`. DSH discovers it as a named skill when you start a session in the project root. | Agents that should invoke the skill by name automatically. |
| **Read with a read tool** | Run `pnpm exec dsh-wpp skill` to print its path and let the agent read it. | Zero installation into skill directories; works with any agent harness. |

`dsh-wpp skill` prints the English `SKILL.md` path by default and the Chinese `SKILL.zh.md` path with `--zh`. It returns JSON with `--json` and plain text without it.

Commands to install into project skills (run from your **project root**, never with `-g`):

```sh
# Option 1: sync from the installed npm package in node_modules (recommended)
# --copy copies real files instead of symlinking so links never break when node_modules is cleaned
npx skills sync --copy -y

# Option 2: install directly from the GitHub repository
# -a universal writes only to .agents/skills/ instead of creating folders for dozens of agents
npx skills add l246804/dsh-web-profile-playground --skill dsh-web-profile-playground -a universal -y
```

Three things to know:
- After upgrading `dsh-web-profile-playground`, re-run `npx skills sync --copy -y` to refresh the files.
- Never pass `-g` to `skills add`, because `-g` installs outside the project. Keep `-a universal` so only `.agents/skills/` is written.
- Do not copy files manually out of `node_modules`. A manual copy never updates when you upgrade the package and drifts out of sync with the CLI. `dsh-wpp skill` is the clean way to locate the bundled file.

To remind an agent in your project to always use it, add one line to the project's `AGENTS.md`:

```md
Before running or checking playground scenarios, invoke the `dsh-web-profile-playground` skill (or run `dsh-wpp skill` and read the output file with a read tool).
```

<a id="configuration"></a>
## ⚙️ Configuration

### Path and lookup rules

- By default the CLI looks only in the **current working directory** for a config module named `playground.config` in a script or data format such as JSON or YAML, and does not search parent directories. Otherwise pass `--config <path>` after the subcommand.
- The `.env` beside the config file is loaded first without overwriting existing variables; the underlying config loader also reads `.env` from the working directory afterward, which does not override variables already loaded.
- All relative paths in the config (`runtime.stateDir`, `scenarios`, `profile.packages`, `assets` sources, `mounts.source`) resolve relative to the **config file's directory**.
- Top-level config, targets, scenarios and path/mount objects use strict field validation, so unknown fields fail with `CONFIG` and the field path before startup. `profile.patch` rows override loader entries and pass extra fields beyond `id`, `insert`, `name` and `disabled` through to the entry verbatim.

### Top-level fields

Use `defineConfig()` to export your config in a script config file, or export the plain object of the same shape in a data config file. Scenario files are script modules (`defineScenario()` gives type hints and exports the same plain object):

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `runtime.containerCommand` | `string[]` | required | Docker-compatible command array, e.g. `["docker"]`, `["podman"]`, or `["nerdctl", "--namespace", "pg"]`. |
| `runtime.stateDir` | `string` | `".dsh-playground"` | Host directory for worker state, logs, and archives. |
| `runtime.networkMode` | `"bridge" \| "host"` | `"bridge"` | Container network mode, see [Containers and network](#containers-and-runtimes). |
| `targets` | `Record<string, Target>` | required | Map of non-empty target names to target seed fields. |
| `scenarios` | `string[]` | `[]` | Glob patterns matching scenario files (`!` exclusions supported), relative to the config directory. |

### Target and scenario structure

- **Target**: an object of optional seed fields. `{}` is a blank baseline.
- **Scenario**: `defineScenario({ id, steps, rubric, targets?, ...seed })`.
  - `id`: lowercase letters, digits, and hyphens (`^[a-z0-9-]+$`), unique among matched scenarios.
  - `steps`: non-empty array of `{ text, screenshot? }`. `text` is the instruction for the verifier or the message for the session under test; `screenshot` is optional `"before"`, `"after"`, or `"both"`.
  - `rubric`: non-empty string stating what evidence passes or fails.
  - `targets`: optional array of target names this scenario is allowed to run on. Omit to allow all targets.

### Seed fields

Targets and scenarios share the same optional seed fields:

| Field | Shape | Purpose |
| --- | --- | --- |
| `profile.packages` | `string[]` | Plugin `.tgz` tarball paths. Relative paths resolve against the config directory and absolute paths are used as-is. Files must exist. Installed into the profile. |
| `profile.patch` | `PatchRow[]` | Loader `patch` rows with `id` or `insert` list, plus optional `name`, `disabled`, `config`. Written to the profile layer so Settings and sessions agree. |
| `workspace` | `{ files?, assets? }` | Default workspace files (container `/dsh/documents/deepseek-harness/default-workspace`). |
| `dshHome` | `{ files?, assets? }` | Files under DSH home `$DSH_HOME` (`/dsh/dsh-home`), such as `.env` or `AGENTS.md`. |
| `home` | `{ files?, assets? }` | Files under the container OS home `HOME` (`/dsh/home`). |
| `profileHome` | `{ files?, assets? }` | Files under the Web profile directory (`$DSH_HOME/profiles/web`), written after profile setup. |
| `env` | `Record<string, string>` | Environment variables for the container. `${VAR}` in values is replaced from host env (unset variables fail with `CONFIG`). |
| `mounts` | `{ source, target, readonly? }[]` | Extra bind mounts. `readonly` defaults to `true`. |

Constraints (all validated before touching containers):
- `files` maps a relative path to a UTF-8 string. `assets` maps a relative destination to a source path string or `{ source, readonly }`. Source paths resolve relative to the config directory and must not be absolute. In `assets`, `readonly` defaults to `false` and applies only to the copied worker files. Symlinks are dereferenced to real content.
- Destination paths for written files cannot escape their seed root or overlap as file and parent directory, nor collide with paths declared by the other side. Writing `cordis.patch.yml` directly in `dshHome` or `profileHome` is rejected and should use `profile.patch` instead. Writing `package.json` directly in `profileHome` is rejected and should use `profile.packages` instead.
- `mounts.target` must be a new top-level directory under `/dsh` such as `/dsh/team-skills`, with no nested paths, `.`, `..`, `:`, `\` or collisions with built-in mounts (`/dsh/documents`, `/dsh/dsh-home`, `/dsh/home`, `/dsh/tmp`, `/dsh/runtime`). Both `mounts.source` and `assets` sources must be existing relative paths, never absolute paths, and cannot point to `/` or the config directory itself.
- Entries named `DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR`, `DSH_PORT` or `DSH_HOST` in `env` are always dropped without an error, and the playground supplies its own values for those variables. It sets `DSH_HOST` only in `host` network mode.

<a id="merge-rules"></a>
### Merge rules

When a scenario runs on a target, the target's seed applies first and the scenario's seed merges on top:

| Field | Merge rule | Conflict (`CONFIG`) condition |
| --- | --- | --- |
| `profile.packages` | Concatenated and deduplicated. | — |
| `profile.patch` | Scenario row with matching `id` replaces the target row in place; rows without `id` append in order. | — |
| `files` / `assets` | Non-overlapping paths in the same root combine. | Both sides declare the same normalized path (`./a` equals `a`) or overlapping file/directory paths. |
| `env` | Non-overlapping keys combine. | Both sides declare the same key. |
| `mounts` | Different `target` values combine. | Both sides declare the same `target`. |

Core isolation rows (disable `hmr` and `client-hmr`, set `workspace-controller.documentsDirectory` to `/dsh/documents`) are written to the global layer `$DSH_HOME/cordis.patch.yml`. A user `profile.patch` row with the same `id` wins (useful if you want to test HMR deliberately).

If a worker's `state.json` is corrupt and cannot be parsed, the playground never moves or deletes it (even with `--reset`). It exits with `CONFIG` and puts the directory path in `error.message`; move or remove that directory yourself after checking the evidence.

<a id="cli-contract"></a>
## ⌨️ CLI contract

### General rules

- **With `--json`**: stdout is a single JSON line, including argument errors. Success is `{ "ok": true, "command": "<name>", "data": ... }` (exit 0). Failure is `{ "ok": false, "command": "<name>", "error": { "code", "message" } }`. On failure, read `error.code` and `error.message` for the reason, and check `data` for any additional details when present.
- **Without `--json`**: stdout prints human-readable text; errors go to stderr.
- **`--help` and `--version`**: print plain text and exit 0 even when `--json` is passed, so do not combine them with `--json` when parsing stdout as JSON. Running with no subcommand prints help to stderr and exits 1; passing `--json` before a subcommand is reported as an unknown option with a `USAGE` JSON line on stdout.
- **Flag placement**: `--json` is accepted by every subcommand, and `--config` by every subcommand except `skill`. Both are subcommand options and must come after the subcommand. The command parser checks unknown flags, extra positional arguments and `prepare --target` before loading config; value checks such as `--port` range and `stop` flag combinations run after config loads.

### Commands

| Command | Required | Optional | What it does | `data` on success |
| --- | --- | --- | --- | --- |
| `doctor` | — | `--config` | Checks Node (`engines.node`), container CLI, host `dsh --version` and image readiness. Works without a config (defaults to `["docker"]`). The `image` check runs only when both container CLI and `dsh --version` succeed. | `{ checks: [{ name, ok, detail }] }` |
| `image build` | — | `--config` | Builds image `dsh-web-profile-playground:<host-dsh-version>-<arch>`. Works without a config. | `{ image }` |
| `skill` | — | `--zh`, `--json` | Prints the bundled skill path (`SKILL.md` by default, `SKILL.zh.md` with `--zh`). No config or Docker needed. Prints plain path without `--json`. | `{ path }` |
| `list` | — | `--config` | Lists matched scenarios and recorded workers in `stateDir` (does not list config `targets` keys). | `{ scenarios: [{ id, file, targets }], workers: [...] }` |
| `prepare` | `--target <name>` | `--scenario <id>`, `--reset`, `--port <1-65535>`, `--config` | Validates seeds, starts a worker, and waits up to 120s for HTTP. Omit `--scenario` for ad-hoc UI checks or manual preview. Existing workers need `--reset`. | See `prepare` fields below |
| `stop` | `--target <name>` or `--all` | `--scenario <id>`, `--config` | Stops and removes containers, marks them `stopped` and keeps files. Without `--scenario` stops only the target's scenario-less worker. `--all` stops every worker recorded in `stateDir` (so configs sharing a `stateDir` also share `--all`), continuing past individual failures and exiting with the first error afterwards. Idempotent. | `{ stopped: [...] }` |

`list` entries under `workers` pair state fields with `paths` (host paths `root`, `stateFile`, `logFile`, `home`, `dshHome`, `profileHome`, `documents`, `workspace`, `tmp`, `runtime`). `stop` entries in `stopped` contain only the state fields: `version`, `key`, `target`, `scenario`, `status` (`preparing`, `running`, `stopped` or `failed`), `containerName`, optional `url` and `error`, `createdAt` and `updatedAt`.

### Error codes

| `error.code` | Exit | Typical causes |
| --- | --- | --- |
| `USAGE` | 1 | Unknown subcommand, unknown flag or extra positional argument before config loads. Once config loads: missing `--target`/`--all` for `stop`, invalid `--port` value, unknown target name (message lists valid targets), scenario not applicable to target, existing worker without `--reset`, worker locked by another process, `--target` combined with `--all`, or `stop` on a nonexistent worker. |
| `CONFIG` | 1 | Missing or invalid config; scenario file missing default export, invalid schema, unknown `id`, duplicate `id`, or `targets` naming an unknown target; path escape/overlap/forbidden file/mount conflict; missing package tarball, asset, or mount source; unset `${VAR}` in `env`; corrupt `state.json`. |
| `ENVIRONMENT` | 2 | Container CLI not runnable, unreadable `dsh --version`, missing or mismatched image, `doctor` failed, profile setup container failed, or `stop` failed to stop a container. |
| `START_FAILED` | 2 | Container exited before printing a URL, or URL did not answer HTTP within the timeout. |
| `INTERNAL` | 1 | Unexpected exceptions outside the above categories. Full stack trace goes to stderr. |

### `prepare` `data` fields

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | First 12 hex chars of the worker hash (computed from config file path, target, and scenario id). |
| `url` | `string` | Host-reachable URL including `?token=...` auth token. |
| `workspace` | `string` | Host path of the default workspace. |
| `dshHome` | `string` | Host directory for container `$DSH_HOME` (`profiles/`, `storages/`, `.env` live here). |
| `home` | `string` | Host directory for the container OS home. |
| `profileHome` | `string` | Host directory for `$DSH_HOME/profiles/web`. |
| `documents` | `string` | Host directory mounted at container `/dsh/documents`. |
| `stateFile` | `string` | Host path of `state.json` (`web.log` sits in the same folder). |
| `scenarioFile` | `string \| null` | Absolute scenario file path; `null` for runs without a scenario. |
| `warnings` | `string[]` | Best-effort startup warnings from container logs. An empty list does not prove every `patch` applied. |
| `archiveDir` | `string` | Present only when `--reset` archived an old worker directory. |

<a id="examples"></a>
## 📦 Examples

Four complete, runnable projects live under the [Examples overview](./examples/README.md). Each directory is a standalone config:

| Example | What it shows | Needs model key | Pack plugin first |
| --- | --- | --- | --- |
| [01 Manual preview](./examples/01-manual-preview/README.md) | Manual previews with `clean` and `seeded` targets (Chinese locale, permission preset, seeded files). | No | No |
| [02 Scenario basics](./examples/02-scenario-basics/README.md) | Basic scenarios: steps, rubric, workspace seeds, screenshot markers, and Settings checks. | Yes | No |
| [03 Plugin sandbox](./examples/03-plugin-sandbox/README.md) | Preinstalling plugin `.tgz` via `profile.packages`, or installing plugins in a running page. | Depends on steps | Yes (for preinstall) |
| [04 Custom profile](./examples/04-custom-profile/README.md) | Custom agent preset, custom tool plugin, read-only team skills mount, and a plugin-side report script. | Yes | Yes |

<a id="containers-and-runtimes"></a>
## 🐳 Containers and network

- **Isolation**: containers run with a read-only root filesystem (`--read-only`), `--init`, `--cap-drop ALL`, and `no-new-privileges`. Only the worker's own directories and explicit `mounts` are mounted; your host DSH install, host `$DSH_HOME`, and user home are never mounted. On Linux they run as your host UID/GID.
- **Network modes**:
  - `bridge` (default): maps container port `8080` to `127.0.0.1:<hostPort>` and adds `host.docker.internal` pointing to the host. To reach a model gateway running on your host from a container, use `http://host.docker.internal:<port>/v1` (`127.0.0.1` inside a container is the container itself).
  - `host`: uses host networking, so `127.0.0.1` points directly to the host.
- **Docker, Podman, and nerdctl**: Docker is tested end to end. Podman and nerdctl can be set in `runtime.containerCommand`, though rootless UID mapping and some flags differ from Docker; run `doctor` and try a minimal target first.
- **DSH version compatibility**: `engines.dsh` in `package.json` records the baseline version used for development and testing; it is not a runtime gate. Images are always built for host `dsh --version`. After upgrading host `dsh`, run `pnpm exec dsh-wpp image build` once and run a simple scenario to confirm compatibility.

## 🔗 Friendly links

- [LinuxDo - 新的理想型社区](https://linux.do/)
- [dsh-pstack](https://github.com/l246804/dsh-pstack): Brings pstack's planning, implementation, review, and verification workflows to DeepSeek Harness.
- [dsh-patch-pack](https://github.com/l246804/dsh-patch-pack): A centralized patch pack for DeepSeek Harness official plugins: compatibility fixes and lightweight optimizations in one package.

## 🤝 Contributing

For development setup, checks, commit conventions, and release steps, see [Contributing](./CONTRIBUTING.md). For internal module boundaries, see [Architecture](./docs/architecture.md).

## 📄 License

Code and documentation in this repository are released under the [MIT license](./LICENSE) © [leiwang](https://github.com/l246804). This is an unofficial community project and is not affiliated with DeepSeek.
