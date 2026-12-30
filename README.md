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

`dsh-web-profile-playground` starts real DeepSeek Harness (`dsh`) `web` profiles inside isolated containers, seeded from a target and optionally driven by a scenario. The playground prepares, inspects and stops workers. You or your agent drive the page, collect evidence and judge the results.

- **Isolated from host DSH**: plugin installs, `patch` edits and session data stay inside the container and `<stateDir>/<key>/` on the host. Your `$DSH_HOME` and active profiles stay untouched.
- **Clean screenshots safe to share**: each worker starts with a fresh home, empty session history and its own workspace, so your host avatar, nickname, API keys and past conversations stay off the page.
- **Matches host DSH version**: worker images are built for the exact version reported by host `dsh --version`.
- **Evidence preserved**: `stop` keeps all worker files on disk, and `prepare --reset` archives the old worker directory before rebuilding.

> [!IMPORTANT]
> **Install inside a project.** Run `pnpm add -D dsh-web-profile-playground` so config files can resolve the package import. Invoke the CLI with `pnpm exec dsh-wpp ...` (or the full name `pnpm exec dsh-web-profile-playground ...`) to use the version your project installed. Global installs put package resolution out of reach of `playground.config.ts`.

<a id="overview"></a>
## ✨ Overview

| Term | Meaning |
| --- | --- |
| **Target** (`targets`) | A named seed configuration: plugin packages (`profile.packages`), `patch` rows (`profile.patch`), files and environment variables. |
| **Scenario** (`defineScenario`) | A named check with `id`, `steps` and `rubric`, plus optional allowed `targets` and its own seed fields. |
| **Worker** | One isolated container instance started by `prepare`, identified by config file, target and scenario. A target's run without a scenario and its scenario runs are separate workers. |
| **Skill** | The bundled playbook that teaches an agent to start workers, drive pages, take complete screenshots, read session evidence and judge a `rubric`. |

<a id="quick-start"></a>
## 🚀 Quick start

### Requirements

| Dependency | Requirement |
| --- | --- |
| Node.js | `^24.22.3` or `>=26.13.1` |
| DeepSeek Harness | `dsh` on `PATH` (`dsh --version` works), or `DSH_BIN` pointing to the binary |
| Container runtime | Docker by default; set Podman or nerdctl in `runtime.containerCommand` |

Run `pnpm exec dsh-wpp doctor` after installing to check all three. Examples below use `pnpm`; with npm, replace `pnpm add -D` with `npm install -D` and `pnpm exec` with `npm exec --`.

### 1. Install and create `playground/`

Put playground config, scenarios and secrets in a dedicated `playground/` folder in your project. Relative paths in the config resolve from the config file's directory, so `stateDir` (`.dsh-playground`) and `.env` stay inside `playground/` instead of filling your project root.

Run in your project root:

```sh
pnpm add -D dsh-web-profile-playground
mkdir -p playground/scenarios
```

When you use `.ts` config or scenario files, set `"type": "module"` in the project's `package.json` to avoid Node's `MODULE_TYPELESS_PACKAGE_JSON` warning.

Create `playground/playground.config.ts` (`clean` and `local` are example target names you can rename):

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

`clean` is an empty baseline for pure UI checks. `local` seeds a workspace `README.md`, switches the UI to Chinese and passes host `DEEPSEEK_API_KEY` into the container for model conversations.

To define a scenario, create `playground/scenarios/hello.ts`:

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

A scenario's `targets` list restricts which targets it runs on. Here `["local"]` pairs `hello` with the target that seeds `README.md`; omit `targets` to allow any target.

### 2. Manual preview

`prepare` without `--scenario` applies the target's seed and prints `data.url` with its auth token. It starts the environment without running scenario steps, so you can click through the UI yourself.

Run in your project root:

```sh
# Build the worker image for your host dsh version (re-run after upgrading dsh)
pnpm exec dsh-wpp image build

# Check environment and image readiness
pnpm exec dsh-wpp doctor --config playground/playground.config.ts --json

# Start a manual preview on the clean target
pnpm exec dsh-wpp prepare --target clean --config playground/playground.config.ts --json
```

Open the returned `data.url` in your browser, then stop the worker when you finish:

```sh
pnpm exec dsh-wpp stop --target clean --config playground/playground.config.ts
```

Two things to know for everyday use:

- To run `local` instead of `clean`, set its key first with `export DEEPSEEK_API_KEY=...` (or write it in `playground/.env`). Because `local` references `${DEEPSEEK_API_KEY}` in `env`, `prepare` requires that host variable even for pure UI clicks. In `playground/` you can omit `--config` and run `pnpm exec dsh-wpp prepare --target local --json`.
- Rebuilding an existing worker needs `--reset`, which moves the old directory into `.dsh-playground/archive/` first. Add `playground/.dsh-playground/` and `playground/.env` to your project's `.gitignore`.

### 3. Ad-hoc UI verification with an agent

When you have changed plugin UI and have no scenario written yet, ask an agent to verify it in a temporary worker. The agent picks a target from `targets` in your config and asks you before adding a new target.

Send a prompt like this:

```text
Read playground/playground.config.ts to confirm the target, then start a standalone playground worker
on target local (without a scenario). Install and verify my plugin's UI in the plugin manager page,
save screenshots as evidence, and stop the worker when finished.
```

The agent follows the ad-hoc UI verification mode of the [verification skill](#how-verification-works): it drives the page in its own browser session, takes complete screenshots, checks session evidence for actual tool calls and stops the worker it started.

### 4. Scenario runs

When scenarios define `steps` and `rubric`, hand them to an agent:

```text
Use the dsh-web-profile-playground skill to run the hello scenario on target local,
check each rubric item against session and UI evidence, and report the verdicts with screenshots.
```

The agent runs `prepare --target local --scenario hello --config playground/playground.config.ts --json`, reads `steps` and `rubric` from `data.scenarioFile`, sends step prompts to the session under test while keeping `rubric` private, and gives each `rubric` item a `pass`, `fail` or `unverified` verdict before stopping the worker. Running `hello` needs `DEEPSEEK_API_KEY` set for its `local` target.

<a id="how-verification-works"></a>
## 🧪 Verification skill

The bundled verification skill is a self-contained playbook for agents. It covers ad-hoc UI verification, scenario runs and manual previews, including complete screenshots, session evidence from the running DSH version and `pass`/`fail`/`unverified` verdicts. Read the full text in [the verification skill](./skills/dsh-web-profile-playground/SKILL.md).

Give the skill to an agent in your project in one of two ways:

| Method | How to use it | Best for |
| --- | --- | --- |
| **Install with `skills`** | Use the [`skills` CLI](https://www.npmjs.com/package/skills) to install into `.agents/skills/`. DSH discovers it as a named skill in project-root sessions. | Agents that invoke the skill by name. |
| **Read with a read tool** | Run `pnpm exec dsh-wpp skill` to print the skill file path and have the agent read it. | Any agent harness, with zero files added to skill directories. |

Run these in your **project root** to install into `.agents/skills/`:

```sh
# Option 1 (recommended): copy from the npm package installed in node_modules
# --copy writes real files so links survive cleaning node_modules
npx skills sync --copy -y

# Option 2: install from the GitHub repository
# -a universal writes only to .agents/skills/
npx skills add l246804/dsh-web-profile-playground --skill dsh-web-profile-playground -a universal -y
```

Keep `-a universal` and run the commands in the project root so files stay in `.agents/skills/` rather than a global or per-tool folder. After upgrading `dsh-web-profile-playground`, re-run `npx skills sync --copy -y` to refresh the installed copy. If you skip installation, locate the current bundled file with `dsh-wpp skill` instead of copying from `node_modules`.

`dsh-wpp skill` prints the English `SKILL.md` path by default and the Chinese `SKILL.zh.md` path with `--zh`. It returns plain text by default and JSON with `--json`.

To make your project's agents reach for the skill on their own, add a context pointer to the project's `AGENTS.md`:

```md
Before running playground scenarios, verifying plugin UI or opening a manual preview, invoke the `dsh-web-profile-playground` skill, or run `dsh-wpp skill` and read the printed file with a read tool.
```

<a id="configuration"></a>
## ⚙️ Configuration

### Path and lookup rules

- Without `--config`, the CLI looks only in the current working directory for a config module named `playground.config` (script or data formats supported by the loader). Pass `--config <path>` after the subcommand to use a config elsewhere.
- `.env` loading happens twice: first beside the config file, then in the working directory via the config loader. Both fill missing host variables and keep variables already set.
- Relative paths in the config (`runtime.stateDir`, `scenarios`, `profile.packages`, `assets` sources, `mounts.source`) resolve from the config file's directory.
- Config, targets, scenarios and path/mount objects reject unknown fields with `CONFIG` and the field path. Each `profile.patch` row needs `id` or a non-empty `insert` list; `config`, `disabled`, `name` and other entry fields pass through to the loader entry.

### Top-level fields

Export `defineConfig({...})` from a script config file, or write the plain object in a data config file. Scenario files default-export a `defineScenario({...})` object (`defineScenario()` provides type hints):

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
  - `id`: lowercase letters, digits and hyphens (`^[a-z0-9-]+$`), unique among matched scenarios.
  - `steps`: non-empty array of `{ text, screenshot? }`. `text` is the UI instruction for the verifier or the message for the session under test. `screenshot` is optional: `"before"`, `"after"` or `"both"`.
  - `rubric`: non-empty string stating the evidence that passes or fails the check.
  - `targets`: optional list of target names this scenario may run on. Omit it to allow all targets.

### Seed fields

Targets and scenarios accept the same optional seed fields:

| Field | Shape | Purpose |
| --- | --- | --- |
| `profile.packages` | `string[]` | Existing plugin `.tgz` tarballs (absolute paths, or relative to the config directory) preinstalled into the profile. |
| `profile.patch` | `PatchRow[]` | Loader `patch` rows with `id` or `insert` list, plus `name`, `disabled`, `config` or other override fields. Written to the profile patch layer so Settings and sessions agree. |
| `workspace` | `{ files?, assets? }` | Files in the default workspace (`/dsh/documents/deepseek-harness/default-workspace` in the container). |
| `dshHome` | `{ files?, assets? }` | Files in DSH home `$DSH_HOME` (`/dsh/dsh-home` in the container), such as `.env` or `AGENTS.md`. |
| `home` | `{ files?, assets? }` | Files in the container OS home `HOME` (`/dsh/home` in the container). |
| `profileHome` | `{ files?, assets? }` | Files in the `web` profile directory `$DSH_HOME/profiles/web`, written after profile setup. |
| `env` | `Record<string, string>` | Environment variables for the container. `${VAR}` in values is replaced from host env; an unset host variable fails with `CONFIG`. |
| `mounts` | `{ source, target, readonly? }[]` | Extra bind mounts; `readonly` defaults to `true`. |

Validation runs before any container starts:

- `files` maps relative paths to UTF-8 strings. `assets` maps relative destination paths to a source path string or `{ source, readonly }`, where `readonly` defaults to `false` and marks the copied worker files read-only on disk. Symlinks are copied as their real content.
- Written destination paths stay inside their seed root, and two destinations cannot be identical after normalization (`./a` and `a`), nest as file and parent directory, or repeat across `files` and `assets` on either target or scenario side.
- Use `profile.patch` for `cordis.patch.yml` in `dshHome` and `profileHome`, and `profile.packages` for `package.json` in `profileHome`; direct `files`/`assets` writes to those reserved names are rejected.
- `mounts.target` is a new top-level directory under `/dsh` such as `/dsh/team-skills`, outside built-in mounts (`/dsh/documents`, `/dsh/dsh-home`, `/dsh/home`, `/dsh/tmp`, `/dsh/runtime`) and free of nested segments, `.`, `..`, `:` and `\`. `mounts.source` and `assets` sources are existing relative paths other than `.` (the config directory) or `/`.
- Container runtime variables (`DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR`, `DSH_PORT` and `DSH_HOST`) belong to the playground: entries with those names in `env` are ignored without error, and the playground sets them itself (`DSH_HOST` only in `host` network mode).

<a id="merge-rules"></a>
### Merge rules

When a scenario runs on a target, the target's seed applies first and the scenario's seed merges on top:

| Field | Merge rule | Conflict (`CONFIG`) condition |
| --- | --- | --- |
| `profile.packages` | Concatenated and deduplicated. | — |
| `profile.patch` | Scenario row with a matching `id` replaces the target row in place; rows without `id` append in order. | — |
| `files` / `assets` | Non-overlapping paths in the same root combine. | Both sides declare the same normalized path or file/directory-overlapping paths. |
| `env` | Non-overlapping keys combine. | Both sides declare the same key. |
| `mounts` | Different `target` values combine. | Both sides declare the same `target`. |

The playground writes its isolation baseline to the global layer `$DSH_HOME/cordis.patch.yml`: disable `hmr` and `client-hmr`, and point `workspace-controller.documentsDirectory` to `/dsh/documents`. When your `profile.patch` declares a row with one of those `id` values (for example to test HMR deliberately), your row replaces that baseline row.

<a id="cli-contract"></a>
## ⌨️ CLI contract

### General rules

- **With `--json`**: stdout is one JSON line, including argument errors. Success is `{ "ok": true, "command": "<name>", "data": ... }` with exit code 0; failure is `{ "ok": false, "command": "<name>", "error": { "code", "message" } }` with an optional `data` payload on some failures.
- **Without `--json`**: stdout prints human-readable text and errors go to stderr.
- **`--help`, `--version` and bare invocation**: `--help` and `--version` print plain text with exit code 0 even alongside `--json`. Running with no subcommand prints help to stderr and exits 1. Put `--json` and `--config` after the subcommand, because before it they are parsed as root options (`--json` before a subcommand fails as an unknown option with a `USAGE` JSON line).
- **Option support**: `--json` works on every subcommand, and `--config` works on every subcommand except `skill`. Run `<subcommand> --help` for the exact flags of each subcommand.

### Commands

| Command | Required | Optional | What it does | `data` on success |
| --- | --- | --- | --- | --- |
| `doctor` | — | `--config` | Checks Node (`engines.node`), container CLI, host `dsh --version` and image readiness. Runs without a config using `["docker"]`. The `image` check runs once container CLI and `dsh --version` succeed. | `{ checks: [{ name, ok, detail }] }` |
| `image build` | — | `--config` | Builds image `dsh-web-profile-playground:<host-dsh-version>-<arch>` for host `dsh --version`. Runs without a config. | `{ image }` |
| `skill` | — | `--zh`, `--json` | Prints the bundled skill path (`SKILL.md` by default, `SKILL.zh.md` with `--zh`) as plain text, or `{ path }` with `--json`. Runs without config or Docker. | `{ path }` |
| `list` | — | `--config` | Lists matched scenarios and workers recorded in `stateDir`. Read `targets` in the config file for configured targets. | `{ scenarios: [{ id, file, targets }], workers: [...] }` |
| `prepare` | `--target <name>` | `--scenario <id>`, `--reset`, `--port <1-65535>`, `--config` | Validates seeds, starts a worker and waits up to 120s for HTTP. Omit `--scenario` for ad-hoc UI checks or manual preview. Rebuilding an existing worker needs `--reset`, which archives the old directory to `<stateDir>/archive/`. | See `prepare` fields below |
| `stop` | `--target <name>` or `--all` | `--scenario <id>`, `--config` | Stops and removes containers, marks them `stopped` and keeps files on disk; repeat calls succeed. Without `--scenario`, stops only the target's scenario-less worker. `--all` stops every worker recorded in `stateDir` (configs sharing `stateDir` share `--all`), continues past individual failures and exits with the first error afterwards. | `{ stopped: [...] }` |

`list` items in `workers` pair state fields with `paths` (host paths `root`, `stateFile`, `logFile`, `home`, `dshHome`, `profileHome`, `documents`, `workspace`, `tmp`, `runtime`). A recorded `status` of `"running"` reflects the last check and the container may since have exited. `stop` items in `stopped` contain only state fields: `version`, `key`, `target`, `scenario`, `status` (`preparing`, `running`, `stopped` or `failed`), `containerName`, optional `url` and `error`, `createdAt` and `updatedAt`.

A corrupt `state.json` is never moved or deleted, even with `--reset`: commands fail with `CONFIG` and report the directory path in `error.message`. Inspect the preserved evidence and move or remove the directory yourself.

### Error codes

Read `error.code` to choose how to handle a failure, and read `error.message` for the exact argument, field or path involved.

| `error.code` | Exit | Stage and next step |
| --- | --- | --- |
| `USAGE` | 1 | Command arguments failed parsing or the loaded config rejected the request (bad flag/value, missing `--target`, unknown target, disallowed scenario, existing worker without `--reset`, busy lock or bad `stop` flag combination). `error.message` names the reason and lists valid targets when relevant; fix the arguments or confirm the target with the user. |
| `CONFIG` | 1 | Config, scenario or `state.json` failed loading or validation, or a seed reference (package tarball, asset, mount source or `${VAR}`) could not resolve. Fix the file or variable named in `error.message` (or ask the user); for corrupt `state.json`, follow the rule above. |
| `ENVIRONMENT` | 2 | Container CLI, host `dsh --version`, worker image, profile setup or container stop failed. Run `doctor --json` to see which check failed; run `image build` when the image is missing or mismatched. |
| `START_FAILED` | 2 | Container exited before printing a URL, or URL did not answer HTTP within the timeout. Read `web.log` beside `stateFile` for startup errors. |
| `INTERNAL` | 1 | Unexpected exception. Report `error.message` and the stack trace on stderr. |

### `prepare` `data` fields

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | First 12 hex chars of the worker hash (computed from config file path, target, and scenario id). |
| `url` | `string` | Host-reachable URL including `?token=...` auth token. |
| `workspace` | `string` | Host path of the default workspace. |
| `dshHome` | `string` | Host directory for container `$DSH_HOME`. |
| `home` | `string` | Host directory for the container OS home. |
| `profileHome` | `string` | Host directory for `$DSH_HOME/profiles/web`. |
| `documents` | `string` | Host directory mounted at container `/dsh/documents`. |
| `stateFile` | `string` | Host path of `state.json` (`web.log` sits in the same folder). |
| `scenarioFile` | `string \| null` | Absolute scenario file path; `null` for runs without a scenario. |
| `warnings` | `string[]` | Best-effort startup warnings from container logs. An empty list still needs in-page or session confirmation that `patch` applied. |
| `archiveDir` | `string` | Present only when `--reset` archived an old worker directory. |

<a id="examples"></a>
## 📦 Examples

Four complete, runnable projects live in the [Examples overview](./examples/README.md). Each directory is a standalone config:

| Example | What it shows | Needs model key | Pack plugin first |
| --- | --- | --- | --- |
| [01 Manual preview](./examples/01-manual-preview/README.md) | Manual previews with `clean` and `seeded` targets (Chinese locale, permission preset, seeded files). | Only for chat | No |
| [02 Scenario basics](./examples/02-scenario-basics/README.md) | Basic scenarios: steps, rubric, workspace seeds, screenshot markers, and Settings checks. | Yes | No |
| [03 Plugin sandbox](./examples/03-plugin-sandbox/README.md) | Preinstalling plugin `.tgz` via `profile.packages`, or installing plugins in a running page. | Depends on steps | Yes (for preinstall) |
| [04 Custom profile](./examples/04-custom-profile/README.md) | Custom agent preset, custom tool plugin, read-only team skills mount, and a plugin-side report script. | Yes | Yes |

<a id="containers-and-runtimes"></a>
## 🐳 Containers and network

- **Isolation**: containers run with a read-only root filesystem (`--read-only`), `--init`, `--cap-drop ALL` and `no-new-privileges`, as your host UID/GID on Linux. Mounts are limited to the worker's own directories and the `mounts` you declare explicitly, keeping your host DSH install, `$DSH_HOME` and user home outside the container.
- **Network modes**:
  - `bridge` (default): maps container port `8080` to `127.0.0.1:<hostPort>` and adds `host.docker.internal` pointing to the host. For a model gateway listening on a host port, use `http://host.docker.internal:<port>/v1` in `profile.patch`, since `127.0.0.1` inside a container refers to the container itself.
  - `host`: uses host networking, so `127.0.0.1` points to the host.
- **Docker, Podman, and nerdctl**: Docker is tested end to end. Podman and nerdctl can be set in `runtime.containerCommand`; rootless UID mapping and some flags differ from Docker, so run `doctor` and try a minimal target first.
- **DSH version compatibility**: `engines.dsh` in `package.json` records the baseline version used for development and testing and does not block other versions at runtime. Images always match host `dsh --version`. After upgrading host `dsh`, run `pnpm exec dsh-wpp image build` and try one simple scenario to confirm compatibility.

## 🔗 Friendly links

- [LinuxDo - 新的理想型社区](https://linux.do/)
- [dsh-pstack](https://github.com/l246804/dsh-pstack): Brings pstack's planning, implementation, review, and verification workflows to DeepSeek Harness.
- [dsh-patch-pack](https://github.com/l246804/dsh-patch-pack): A centralized patch pack for DeepSeek Harness official plugins: compatibility fixes and lightweight optimizations in one package.

## 🤝 Contributing

For development setup, checks, commit conventions, and release steps, see [Contributing](./CONTRIBUTING.md). For internal module boundaries, see [Architecture](./docs/architecture.md).

## 📄 License

Code and documentation in this repository are released under the [MIT license](./LICENSE) © [leiwang](https://github.com/l246804). This is an unofficial community project and is not affiliated with DeepSeek.
