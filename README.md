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
    <a href="#containers-and-runtimes">🐳 Containers & network</a> ·
    <a href="#faq">❓ FAQ</a>
  </p>
</div>

---

`dsh-web-profile-playground` starts real DeepSeek Harness (`dsh`) `web` profiles inside isolated containers, seeded from a target and optionally driven by a scenario. The playground prepares workers, inspects records, stops environments and cleans disk space. You or your agent drive the page, collect evidence and judge the results.

- **Isolated from host DSH**: plugin installs, `patch` edits and session data stay inside the container and `<stateDir>/workers/<slug>/` on the host. Your `$DSH_HOME` and active profiles stay untouched.
- **Clean screenshots safe to share**: each worker starts with a fresh home, empty session history and its own workspace, so your host avatar, nickname, API keys and past conversations stay off the page.
- **Matches host DSH version**: worker images are built for the exact version reported by host `dsh --version`.
- **Evidence preserved**: `stop` keeps all worker files on disk, and `prepare --reset` archives the old worker directory under `<stateDir>/archive/<slug>/<timestamp>/` before rebuilding.

> [!IMPORTANT]
> **Install inside a project.** Run `pnpm add -D dsh-web-profile-playground` so config files can resolve the package import. Invoke the CLI with `pnpm exec dsh-wpp ...` (or the full name `pnpm exec dsh-web-profile-playground ...`) to use the version your project installed. Global installs put package resolution out of reach of `playground.config.ts`.

<a id="overview"></a>
## ✨ Overview

| Term | Meaning |
| --- | --- |
| **Target** (`targets`) | A named seed configuration: plugin packages (`profile.packages`), `patch` rows (`profile.patch`), files and environment variables. |
| **Scenario** (`defineScenario`) | A named check with `id`, `steps` and `rubric`, plus optional allowed `targets` and its own seed fields. |
| **Worker** | One isolated container instance started by `prepare`, identified by config file, target and scenario. Its directory and container names use a readable `slug`. A target's run without a scenario and its scenario runs are separate workers. |
| **Skill** | The bundled playbook that teaches an agent to locate or prepare config and targets, start workers, drive pages, take complete screenshots, read session evidence and judge a `rubric`. |

<a id="quick-start"></a>
## 🚀 Quick start

### Requirements

| Dependency | Requirement |
| --- | --- |
| Node.js | `^24.22.3` or `>=26.13.1` |
| DeepSeek Harness | `dsh` on `PATH` (`dsh --version` works), or `DSH_BIN` pointing to the binary |
| Container runtime | Docker by default; set Podman or nerdctl in `runtime.containerCommand` |

Running the `dsh-wpp` CLI (`doctor`, `image build`, `prepare`, `list`, `stop`, `clean`) needs only the three items above and no browser automation tool. Run `pnpm exec dsh-wpp doctor` after installing to check all three.

For an agent to open the page itself during ad-hoc UI verification or a scenario run, the verifying agent's environment needs browser automation capability: opening an isolated context or browser session, reading page accessibility structure or element locators, running page JavaScript (to adjust scroll container styles before a complete screenshot), capturing network requests and responses for evidence, and taking PNG screenshots. The host environment provides and installs such tools; the playground neither installs nor binds any specific tool. Without that capability, manual preview still works: `prepare` returns `data.url` for you to open in your own browser.

Workers listen only on the host loopback address `127.0.0.1` by default. When your browser does not run on the Docker host (for example you reach DSH Web through a LAN IP), set `runtime.publicHost` to the host's LAN IP and open the returned `data.url` from other machines on the network.

Examples below use `pnpm`; with npm, replace `pnpm add -D` with `npm install -D` and `pnpm exec` with `npm exec --`.

### 1. Install and create `playground/`

Put playground config and secrets in a dedicated `playground/` folder in your project. Relative paths in the config resolve from the config file's directory, so `stateDir` (`.dsh-playground`) and `.env` stay inside `playground/` instead of filling your project root.

Run in your project root:

```sh
pnpm add -D dsh-web-profile-playground
```

When you use `.ts` config or scenario files, set `"type": "module"` in the project's `package.json` to avoid Node's `MODULE_TYPELESS_PACKAGE_JSON` warning.

Create `playground/playground.config.ts` (`manual` and `agent` are example target names you can rename):

```ts
import { defineConfig } from "dsh-web-profile-playground";

// Inject DEEPSEEK_API_KEY only when the host has it; UI-only previews still work without it.
const credential = process.env.DEEPSEEK_API_KEY
  ? { env: { DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY } }
  : {};
const workspace = { files: { "README.md": "# Playground workspace\n" } };

export default defineConfig({
  runtime: { containerCommand: ["docker"] },
  targets: {
    manual: {
      ...credential,
      workspace,
      profile: {
        patch: [
          { id: "locale", name: "@deepseek-ai/dsh-client-locale", config: { preference: "zh" } },
        ],
      },
    },
    agent: {
      ...credential,
      workspace,
      profile: {
        patch: [
          { id: "locale", name: "@deepseek-ai/dsh-client-locale", config: { preference: "zh" } },
          {
            id: "permission",
            name: "@deepseek-ai/dsh-permission-presets",
            config: {
              presets: { unattended: { sandbox: "workspace-write", approval: "never" } },
              defaultPreset: "unattended",
            },
          },
        ],
      },
    },
  },
});
```

Both targets seed the same workspace `README.md` and pass `DEEPSEEK_API_KEY` into the container only when the host sets it; without a key the page still opens, and sessions just lack model credentials. `manual` serves manual previews and switches the UI to Chinese. `agent` serves agent-driven verification and also sets the permission preset to `unattended` so session turns block less on approvals.

Declare only the `targets` and `scenarios` you need: the two targets above are examples and can be renamed, edited or removed. `scenarios` defaults to `[]` when omitted and is only needed when you define scenarios.

### 2. Manual preview

`prepare` without `--scenario` applies the target's seed and returns `data.url` with its auth token. It starts the environment without running scenario steps, so you can click through the UI yourself.

Run in your project root:

```sh
# Build the worker image for your host dsh version (re-run after upgrading dsh)
pnpm exec dsh-wpp image build

# Check environment, image and config seed readiness
pnpm exec dsh-wpp doctor --config playground/playground.config.ts --json

# Start a manual preview on the manual target
pnpm exec dsh-wpp prepare --target manual --config playground/playground.config.ts --json
```

Open the returned `data.url` in your browser, then stop the worker when you finish:

```sh
pnpm exec dsh-wpp stop --target manual --config playground/playground.config.ts
```

Things to know for everyday use:

- Set `DEEPSEEK_API_KEY` first when you want model conversations (`export DEEPSEEK_API_KEY=...` or write it into `playground/.env`). The config reads host environment variables when it loads, so `prepare` again after setting the key. Pure UI clicks need no key.
- Rebuilding an existing worker needs `--reset`, which archives the old directory under `<stateDir>/archive/<slug>/<timestamp>/`. Add `playground/.dsh-playground/` and `playground/.env` to your project's `.gitignore`.
- Without `--config`, the CLI looks only in the current working directory for a script module named `playground.config`, and searches neither parent directories nor subdirectories. When the config lives under `playground/`, pass `--config playground/playground.config.ts` or use the `package.json` scripts in the next section.

### 3. Wrap start and stop in project scripts

You can wrap `prepare` and `stop` into paired project scripts so callers do not have to repeat `--config` each time. The examples below use `scripts` in `package.json` to show the pattern; where tasks or scripts are defined in your project and which command runs them depend on your project's actual build setup and task runner.

Add a symmetric pair of start and stop scripts that take the same arguments:

```json
{
  "scripts": {
    "playground:image": "dsh-wpp image build",
    "playground:doctor": "dsh-wpp doctor --config playground/playground.config.ts",
    "playground:prepare": "dsh-wpp prepare --config playground/playground.config.ts",
    "playground:stop": "dsh-wpp stop --config playground/playground.config.ts"
  }
}
```

Running through `pnpm run` puts the project's `node_modules/.bin` on `PATH` so the scripts can call `dsh-wpp` directly. Pair start and stop with the same arguments:

```sh
# Manual preview: start manual and stop manual
pnpm run playground:prepare --target manual
pnpm run playground:stop --target manual

# Scenario run: start and stop with the same --scenario
pnpm run playground:prepare --target agent --scenario hello
pnpm run playground:stop --target agent --scenario hello

# Stop every worker in stateDir
pnpm run playground:stop --all
```

You can also pin frequent targets in shortcut scripts so `--target` is written once for both starting and stopping:

```json
{
  "scripts": {
    "playground:manual": "dsh-wpp prepare --target manual --config playground/playground.config.ts",
    "playground:manual:stop": "dsh-wpp stop --target manual --config playground/playground.config.ts",
    "playground:agent": "dsh-wpp prepare --target agent --config playground/playground.config.ts",
    "playground:agent:stop": "dsh-wpp stop --target agent --config playground/playground.config.ts",
    "playground:stop": "dsh-wpp stop --all --config playground/playground.config.ts"
  }
}
```

Keep the general `playground:prepare` and `playground:stop` scripts free of `--target` so callers pass it per run. When calling a shortcut script, do not pass a different `--target` expecting to override the pinned one in every runner.

Using scripts well:

- **Follow the runner's argument-forwarding convention.** With `pnpm` in the examples above, append options directly after the script name (`pnpm run playground:prepare --target manual`). Passing an extra `--` separator hands a literal `--` to `dsh-wpp` and fails with `USAGE`; check your own task runner's documented convention when it differs.
- **Pack local plugin tarballs first.** When `profile.packages` points at a `.tgz` built from your source code, chain your build or pack command before `dsh-wpp prepare` inside the script. `prepare` checks only that the `.tgz` file exists, not that it is newer than your source; rebuild and rerun with `--reset` after code changes.
- **Read JSON cleanly when calling through scripts.** A task runner may print its own command echo or banner to stdout before the script's JSON. When parsing `--json` output programmatically, extract the JSON object line, or invoke `pnpm exec dsh-wpp ... --json` directly.

### 4. Ad-hoc UI verification with an agent

When you have changed plugin UI and have no scenario written yet, ask an agent to verify it in a temporary worker. The agent picks a target from `targets` in your config and asks you before adding a new target.

Send a prompt like this:

> Read playground/playground.config.ts to confirm the target, then start a standalone playground worker on target agent (without a scenario). Install and verify my plugin's UI in the plugin manager page, save screenshots as evidence, and stop the worker when finished.

The agent follows the ad-hoc UI verification mode of the [verification skill](#how-verification-works): it drives the page in its own browser session, takes complete screenshots, checks session evidence for actual tool calls and stops the worker it started.

### 5. Scenario runs (optional)

Scenarios are an optional extension. When you want fixed steps and pass criteria, create `playground/scenarios/` first:

```sh
mkdir -p playground/scenarios
```

Create `playground/scenarios/hello.ts` to define a scenario:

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
  targets: ["agent"],
});
```

A scenario's `targets` list restricts which targets it runs on. Here `["agent"]` pairs `hello` with the target that seeds `README.md` and unattended permissions; omit `targets` to allow any target.

Then add one line `scenarios: ["./scenarios/*.ts"]` to `defineConfig({...})` in `playground/playground.config.ts`. `scenarios` matches script-module files that each default-export `defineScenario({...})`.

When scenarios define `steps` and `rubric`, hand them to an agent:

> Use the dsh-web-profile-playground skill to run the hello scenario on target agent, check each rubric item against session and UI evidence, and report the verdicts with screenshots.

The agent runs `prepare --target agent --scenario hello --config playground/playground.config.ts --json`, reads `steps` and `rubric` from `data.scenarioFile`, sends step prompts to the session under test while keeping `rubric` private, and gives each `rubric` item a `pass`, `fail` or `unverified` verdict before stopping the worker. Running `hello` on `agent` needs `DEEPSEEK_API_KEY` set.

<a id="how-verification-works"></a>
## 🧪 Verification skill

The bundled verification skill is a self-contained playbook for agents. It covers locating or preparing config and targets, ad-hoc UI verification, scenario runs and manual previews, including complete screenshots, session evidence from the running DSH version and `pass`/`fail`/`unverified` verdicts. Read the full text in [the verification skill](./skills/dsh-web-profile-playground/SKILL.md).

The skill ships inside the `dsh-web-profile-playground` npm package. You can install it with the generic [`skills` CLI](https://www.npmjs.com/package/skills) or read it directly from the installed package, with no files copied into skill directories.

| Method | How to use it | Best for |
| --- | --- | --- |
| **Install with `skills` CLI** | Use the [`skills` CLI](https://www.npmjs.com/package/skills) to install into the project's `.agents/skills/` folder, with sources recorded in `skills-lock.json`. | Agents that invoke the skill by name and teams upgrading it through the lock file. |
| **Read with a read tool** | Run `pnpm exec dsh-wpp skill` to print the bundled skill file path and have the agent read it. | Any agent environment, with zero files added to skill directories. |

Run these in your **project root** to install with the `skills` CLI:

```sh
# Option 1 (recommended): sync from the npm package installed in project dependencies
# --copy writes real files so links survive cleaning node_modules
npx skills sync --copy -a universal -y

# Option 2: install from the GitHub repository
npx skills add l246804/dsh-web-profile-playground --skill dsh-web-profile-playground -a universal -y
```

With the `skills` CLI methods, `-a universal` targets the standard `.agents/skills/` directory in the project root. `skills sync` scans installed dependencies for bundled skills and copies them into place, recording sources in `skills-lock.json`; after upgrading `dsh-web-profile-playground`, rerun `npx skills sync --copy -a universal -y` to refresh the copy. When you prefer not to manage copies, locate the bundled file with `dsh-wpp skill` and read it directly, which always matches the installed package version.

`dsh-wpp skill` prints the English `SKILL.md` path by default and the Chinese `SKILL.zh.md` path with `--zh`. It returns plain text by default and JSON with `--json`.

To make your project's agents reach for the skill on their own, add a context pointer to the project's `AGENTS.md`:

> Before initializing or editing playground config, running scenarios, verifying plugin UI or opening a manual preview, invoke the `dsh-web-profile-playground` skill, or run `dsh-wpp skill` and read the printed file with a read tool.

<a id="configuration"></a>
## ⚙️ Configuration

### Path and lookup rules

- Write config files as script modules that default-export `defineConfig({...})`, so they can use `import` and conditional expressions to build seeds. See the configuration error message for the accepted script extensions.
- Without `--config`, the CLI looks only in the current working directory for a script module named `playground.config`, and searches neither parent directories nor subdirectories. Pass `--config <path>` after the subcommand to use a config elsewhere.
- `.env` loading happens twice: first beside the config file, then in the working directory via the config loader. Both fill missing host variables and keep variables already set.
- Relative paths in the config (`runtime.stateDir`, `scenarios`, `profile.packages`, `assets` sources, `mounts.source`) resolve from the config file's directory.
- Config, targets, scenarios and path/mount objects reject unknown fields with `CONFIG` and the field path. Each `profile.patch` row needs `id` or a non-empty `insert` list; `config`, `disabled`, `name` and other entry fields pass through to the loader entry.

### Top-level fields

In a script config file, default-export `defineConfig({...})`:

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `runtime.containerCommand` | `string[]` | required | Docker-compatible command array, e.g. `["docker"]`, `["podman"]`, or `["nerdctl", "--namespace", "pg"]`. |
| `runtime.stateDir` | `string` | `".dsh-playground"` | Host directory for workers, locks, and archived history. |
| `runtime.networkMode` | `"bridge" \| "host"` | `"bridge"` | Container network mode, see [Containers and network](#containers-and-runtimes). |
| `runtime.publicHost` | `string` | `"127.0.0.1"` | Hostname or local interface IP returned to the browser, without port, scheme or path; see [LAN access](#public-host). |
| `targets` | `Record<string, Target>` | required | Map of non-empty target names to target seed fields. |
| `scenarios` | `string[]` | `[]` | Glob patterns matching scenario script modules (`!` exclusions supported), resolved relative to the config directory. |

### Target and scenario structure

Scenario script modules default-export a `defineScenario({...})` object (`defineScenario()` provides type hints):

- **Target**: an object of optional seed fields. `{}` is an empty seed configuration.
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
| `env` | `Record<string, string>` | Environment variables for the container. `${VAR}` in values is replaced from host env; an unset host variable fails with `CONFIG`. To pass optional credentials only when the host has them, write each `env` key conditionally from an environment variable in the script config (see the [Quick start](#quick-start) example). |
| `mounts` | `{ source, target, readonly? }[]` | Extra bind mounts; `readonly` defaults to `true`. |

Validation runs before any container starts:

- `files` maps relative paths to UTF-8 strings. `assets` maps relative destination paths to a source path string or `{ source, readonly }`, where `readonly` defaults to `false` and marks the copied worker files read-only on disk. Symlinks are copied as their real content into plain files or directories; to test symlink previews, create symlinks with a session command or `ln -s` inside the container after `prepare`.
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

- **With `--json`**: stdout is one JSON line, including argument errors. Success is `{ "ok": true, "command": "<name>", "data": ... }` with exit code 0; failure is `{ "ok": false, "command": "<name>", "error": { "code", "message" } }`, and failures that carry extra information add a `data` field, such as `data.checks` for a failed `doctor` and `data.stopped` for a partially failed `stop --all`.
- **Without `--json`**: stdout prints human-readable text and errors go to stderr.
- **`--help`, `--version` and bare invocation**: `--help` and `--version` print plain text with exit code 0 even alongside `--json`. Running with no subcommand prints help to stderr and exits 1. Put `--json` and `--config` after the subcommand, because before it they are parsed as root options (`--json` before a subcommand fails as an unknown option with a `USAGE` JSON line).
- **Option support**: `--json` works on every subcommand, and `--config` works on every subcommand except `skill`. Run `<subcommand> --help` for the exact flags of each subcommand.

### Commands

| Command | Required | Optional | What it does | `data` on success |
| --- | --- | --- | --- | --- |
| `doctor` | — | `--config` | Checks Node (`engines.node`), container CLI, host `dsh --version` and image readiness; when it finds or loads a config file it adds a `config` check that loads every matched scenario and statically verifies each target and scenario seed (including merged scenario seeds) for existing `profile.packages` files, existing `assets` sources and `mounts.source`, and set `${VAR}` variables in `env`, without starting containers or writing the working directory. Runs without a config using `["docker"]`. The `image` check runs once container CLI and `dsh --version` succeed. | `{ checks: [{ name, ok, detail }] }` |
| `image build` | — | `--config` | Builds image `dsh-web-profile-playground:<host-dsh-version>-<arch>` for host `dsh --version`. Runs without a config. | `{ image }` |
| `skill` | — | `--zh`, `--json` | Prints the bundled skill path (`SKILL.md` by default, `SKILL.zh.md` with `--zh`) as plain text, or `{ path }` with `--json`. Runs without config or a container runtime. | `{ path }` |
| `list` | — | `--config` | Lists matched scenarios and workers recorded under `workers/`. Read `targets` in the config file for configured targets. | `{ scenarios: [{ id, file, targets }], workers: [...] }` |
| `prepare` | `--target <name>` | `--scenario <id>`, `--reset`, `--port <1-65535>`, `--config` | Validates seeds, starts a worker and waits up to 120s for HTTP. Omit `--scenario` for ad-hoc UI checks or manual preview. Rebuilding an existing worker needs `--reset`, which stops the old container first and archives the old directory under `<stateDir>/archive/<slug>/<timestamp>/`. When a `slug` already belongs to another config file, the command fails with `USAGE` and the two configs need separate `stateDir` values. | See `prepare` fields below |
| `stop` | `--target <name>` or `--all` | `--scenario <id>`, `--config` | Stops and removes containers, marks them `stopped` and keeps files on disk; repeat calls succeed. Without `--scenario`, `--target` stops only the target's scenario-less worker. `--all` stops every worker under `workers/` (configs sharing `stateDir` share `--all`), continues past individual failures and exits with the first error afterwards; its `--json` failure carries the workers it did stop in `data.stopped`. | `{ stopped: [...] }` |
| `clean` | `--archived` or `--stopped` | `--config` | `--archived` deletes each `<slug>` archive bucket directory under `<stateDir>/archive/` and returns their paths in `removed`; `--stopped` removes worker directories under `workers/` whose status is `stopped` or `failed`, skips `running` and `preparing` workers and corrupt `state.json` files, and keeps lock files under `.locks/`. Pass exactly one of the two flags. | `{ removed: string[] }` |

Workers created by `prepare` use a readable `slug`: `<target>` without a scenario and `<target>--<scenarioId>` with one; special characters in the target or scenario id are sanitized and a short hash suffix is appended to prevent collisions. The disk directory is `<stateDir>/workers/<slug>/` and the container name is `dsh-playground-<slug>`, so `docker ps` and `state.json` show the target and scenario directly.

`list` items in `workers` pair state fields with `paths` (host paths `slug`, `root`, `stateFile`, `logFile`, `home`, `dshHome`, `profileHome`, `documents`, `workspace`, `tmp`, `runtime`, `lockFile`), and scanning covers only directories under `workers/`. A recorded `status` of `"running"` reflects the last check and the container may since have exited. `stop` items in `stopped` contain only state fields: `slug`, `configFile`, `target`, `scenario`, `status` (`preparing`, `running`, `stopped` or `failed`), `containerName`, optional `url`, `error` and `archivedAt`, `createdAt` and `updatedAt`. A `state.json` inside an archive directory records `stopped` and an `archivedAt` timestamp. `state.json` carries no version field and is never migrated: when its shape does not match, `list`/`stop`/`prepare` report it as corrupt state, so remove the directory and run `prepare --reset` again.

A failed `doctor` reports `error.message` as `doctor checks failed: ...` and always includes `data.checks`: when only the `config` check fails, `error.code` is `CONFIG` with exit code 1; when any environment check fails, `error.code` is `ENVIRONMENT` with exit code 2.

A corrupt `state.json` is never moved or deleted, even with `--reset`: commands fail with `CONFIG` and report the directory path in `error.message`. Inspect the preserved evidence and move or remove the directory yourself.

### Error codes

Read `error.code` to choose how to handle a failure, and read `error.message` for the exact argument, field or path involved.

| `error.code` | Exit | Stage and next step |
| --- | --- | --- |
| `USAGE` | 1 | Command arguments failed parsing or the loaded config rejected the request (bad flag/value, missing `--target`, unknown target, disallowed scenario, existing worker without `--reset`, a `slug` that already belongs to another config file, busy lock, or a bad `stop`/`clean` flag combination). `error.message` names the reason and lists valid targets when relevant; fix the arguments or confirm the target with the user. |
| `CONFIG` | 1 | Config or scenario script module or `state.json` failed loading or validation, a seed reference (package tarball, asset, mount source or `${VAR}`) could not resolve, or the `config` check of `doctor` failed. Fix the file or variable named in `error.message` (or ask the user); for corrupt `state.json`, follow the rule above. |
| `ENVIRONMENT` | 2 | Container CLI, host `dsh --version`, worker image, profile setup or container stop failed. Run `doctor --json` to see which check failed; run `image build` when the image is missing or mismatched. |
| `START_FAILED` | 2 | Container exited before printing a URL, or URL did not answer HTTP within the timeout. `web.log` holds startup-phase logs; for runtime errors read the page session or run the container CLI's `logs <containerName>`. |
| `INTERNAL` | 1 | Unexpected exception. Report `error.message` and the stack trace on stderr. |

### `prepare` `data` fields

| Field | Type | Meaning |
| --- | --- | --- |
| `slug` | `string` | Readable worker identity: `<target>` without a scenario and `<target>--<scenarioId>` with one; special characters are sanitized and a short hash suffix is appended. |
| `target` | `string` | Target name. |
| `scenario` | `string \| null` | Scenario id; `null` when run without a scenario. |
| `url` | `string` | Host-reachable URL including `?token=...` auth token. |
| `home` | `string` | Host directory for the container OS home. |
| `dshHome` | `string` | Host directory for container `$DSH_HOME`. |
| `profileHome` | `string` | Host directory for `$DSH_HOME/profiles/web`. |
| `workspace` | `string` | Host path of the default workspace. |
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
| [01 Manual preview](./examples/01-manual-preview/README.md) | Manual previews with `clean` and `seeded` targets (Chinese locale, permission preset, seeded files), symmetric `prepare`/`stop` and script wrappers. | Only for chat | No |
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

<a id="public-host"></a>
### LAN access

By default `runtime.publicHost` is `127.0.0.1`, so containers publish only to the Docker host's loopback address and only a browser on that host can open `data.url`.

Set `runtime.publicHost` to the host's LAN IP (for example `192.168.1.10`; hostname or IP literal only, without port, scheme or path) and the playground:

- publishes the port as `192.168.1.10:<hostPort>:8080` in `bridge` mode, binding only that interface rather than `0.0.0.0`;
- sets the in-container bind address to `publicHost` on the host port in `host` mode;
- adds `--public-url http://192.168.1.10:<hostPort>/` and `--trusted-host 192.168.1.10` to `docker run`, which the container entrypoint forwards to `dsh web`; the returned `data.url` works directly and page and `/api` requests pass DSH's Host/Origin trust check.

Rebuild the worker with `prepare --reset` after editing the config so the new bind address and port publishing take effect.

This exposes a token-bearing page over plain HTTP on the LAN: enable it only on trusted networks, do not share `data.url` with untrusted people, and `stop` the worker when done.

<a id="faq"></a>
## ❓ FAQ

<details>
<summary><strong>A browser on another machine cannot open `data.url` (the link is `127.0.0.1`)</strong></summary>

`runtime.publicHost` defaults to `127.0.0.1`, so container ports publish only to the loopback address of the Docker host and only a browser on that host opens the link directly. Set `runtime.publicHost` to the host's LAN IP and rebuild the worker:

```ts
export default defineConfig({
  runtime: { containerCommand: ["docker"], publicHost: "192.168.1.10" },
  targets: { manual: {} },
});
```

```sh
pnpm exec dsh-wpp prepare --target manual --config playground/playground.config.ts --reset --json
```

The new `data.url` opens from other machines on the same LAN. If the browser and the host are not on one network, forward the port yourself; setting `runtime.publicHost` is the standing solution. This is plain HTTP with an access token, so enable it only on trusted networks, avoid sharing the link with untrusted people, and `stop` the worker when done.

</details>

<details>
<summary><strong>`prepare` reports a missing plugin tarball, or the `doctor` `config` check fails</strong></summary>

The `.tgz` files named in `profile.packages` must already exist. Both the `doctor` `config` check and `prepare` verify `.tgz` paths, existing `assets` and `mounts.source` paths, and set `${VAR}` variables in `env`.

Run your project's pack command to build the `.tgz` first (look in `package.json` `scripts`, for example `pnpm run build:plugin`), or chain packing into the script, for example `"playground:prepare": "pnpm run build:plugin && dsh-wpp prepare --config playground/playground.config.ts"`.

For `${VAR}` errors, only write optional variables into `env` when the host environment sets them (use the conditional pattern from [Quick start](#quick-start)) instead of referencing them unconditionally; set required variables in the host environment or in the `.env` beside the config file. Then rerun `pnpm exec dsh-wpp doctor --config playground/playground.config.ts --json` and confirm the `config` check passes.

Credential and privacy note: never write secret values into config files committed to version control, command output, logs, screenshots or your reply; never read host credential store files (such as `$DSH_HOME/.credentials.yaml`) for API keys; and before passing host credentials into a worker or referencing a personal gateway address (such as a local proxy) in the config, tell the user and get their agreement, keeping personal gateway addresses and personal machine paths out of shared configs.

</details>

<details>
<summary><strong>`image build` fails on a read-only `~/.docker/buildx`, or `pnpm install` fails with read-only `ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK`</strong></summary>

The running environment (a container or sandbox) mounted `$HOME/.docker` or `XDG_RUNTIME_DIR` (`/run/user/...`) read-only. The playground does not change host permissions. When running manually in a restricted shell, point `DOCKER_CONFIG` and `XDG_RUNTIME_DIR` at writable directories, or run these commands in a normal host terminal:

```sh
mkdir -p .tmp/xdg-runtime && chmod 700 .tmp/xdg-runtime
export XDG_RUNTIME_DIR="$PWD/.tmp/xdg-runtime"
export DOCKER_CONFIG="$PWD/.tmp/docker-config"
pnpm exec dsh-wpp image build
```

</details>

<details>
<summary><strong>A container fails with permission errors (such as <code>EACCES</code>) or cannot see seeded files</strong></summary>

The playground bind-mounts each worker's host directories into its container, and the Docker daemon resolves those mount sources on its own filesystem.

When `stateDir` (or the project) lives inside a private per-command temporary directory (for example, a sandbox-private `/tmp`), the Docker daemon cannot see your directory and creates a root-owned empty directory instead, so a non-root container process fails with `EACCES` or misses seeded files.

By default `stateDir` is `playground/.dsh-playground` inside your project. Keep custom `stateDir` paths in a persistent project directory that is visible to both you and the Docker daemon, and avoid one-shot sandbox temporary directories.

</details>

<details>
<summary><strong>The browser tool will not start or finds no browser during agent verification</strong></summary>

The playground does not install browsers. The host environment installs and provides browser automation capability: an isolated context or session, page accessibility structure or element locators, page JavaScript execution, network request capture and PNG screenshots.

When the current agent environment has no such tool, or the browser fails to start, switch to manual preview: hand `data.url` from `prepare` to the user to open. On Linux without user namespaces, Chrome may need launch flags such as `--no-sandbox`, configured by the host browser tool; the playground binds no specific tool.

</details>

<details>
<summary><strong>The skill copy in the project did not update after upgrading the package</strong></summary>

`skills sync` updates copies recorded in `skills-lock.json`; files placed outside `skills` management are left untouched. To update a managed copy, run `npx skills sync --copy -a universal -y` in the project root as described in the [verification skill](#how-verification-works) section. To always read the bundled file matching the installed npm package without maintaining a copy, run `pnpm exec dsh-wpp skill --zh` and read the printed file.

</details>

<details>
<summary><strong>A worker already exists, or two configs sharing `stateDir` conflict</strong></summary>

`prepare` derives the directory name from the target and scenario: `<target>` without a scenario and `<target>--<scenarioId>` with one. To rebuild the same worker, add `--reset` to `prepare` and the old directory moves under `<stateDir>/archive/<slug>/<timestamp>/`.

When the error says the directory belongs to another `configFile`, two configs share one `stateDir`. Give each its own `runtime.stateDir`; do not overwrite another config's worker with `--reset`.

</details>

<details>
<summary><strong>`.dsh-playground` keeps growing and I want to clean up old files</strong></summary>

`stop` keeps the scene for evidence collection and never deletes disk files, and `--reset` archives also keep taking space. Clean up on demand:

```sh
# Remove stopped and failed worker directories (running workers and lock files stay)
pnpm exec dsh-wpp clean --stopped --config playground/playground.config.ts

# Delete every archived worker directory under archive/
pnpm exec dsh-wpp clean --archived --config playground/playground.config.ts
```

`clean --stopped` leaves `running` and `preparing` workers alone and keeps lock files under `.locks/`; `clean --archived` clears the archives under `archive/`. Both reclaim disk space.

</details>

<details>
<summary><strong>I want to test symlink previews, but seeded symlinks became plain files</strong></summary>

`assets` and `files` writing dereferences symlinks into their real content and copies them as plain files or directories. To test symlink previews or plugin behavior, create the symlinks after `prepare` with a session command or `ln -s` inside the container.

</details>

## 🔗 Friendly links

- [LinuxDo - 新的理想型社区](https://linux.do/)
- [dsh-pstack](https://github.com/l246804/dsh-pstack): Brings pstack's planning, implementation, review, and verification workflows to DeepSeek Harness.
- [dsh-patch-pack](https://github.com/l246804/dsh-patch-pack): A centralized patch pack for DeepSeek Harness official plugins: compatibility fixes and lightweight optimizations in one package.

## 🤝 Contributing

For development setup, checks, commit conventions, and release steps, see [Contributing](./CONTRIBUTING.md). For internal module boundaries, see [Architecture](./docs/architecture.md).

## 📄 License

Code and documentation in this repository are released under the [MIT license](./LICENSE) © [leiwang](https://github.com/l246804). This is an unofficial community project and is not affiliated with DeepSeek.
