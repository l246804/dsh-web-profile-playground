<div align="center">

  <h1>dsh-web-profile-playground</h1>

  <p><strong>Give every DeepSeek Harness plugin a real proving ground.</strong></p>

  <p>English · <a href="./README.zh.md">中文</a></p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-web-profile-playground"><img src="https://img.shields.io/npm/v/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="npm version" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/dsh-%3E%3D0.4.0--alpha.1-1f6feb?style=flat-square" alt="dsh >=0.4.0-alpha.1" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/l246804/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="license" /></a>
  </p>

  <p>
    <a href="#quick-start">Quick start</a> ·
    <a href="#configuration-reference">Configuration reference</a> ·
    <a href="#examples">Examples</a> ·
    <a href="#verifying-agent-and-ai-use">Verifying agent and AI use</a> ·
    <a href="#development">Development</a>
  </p>

</div>

---

**dsh-web-profile-playground** is the unofficial web profile playground for DeepSeek Harness plugin authors. It prepares an isolated DSH `web` profile worker, seeds it from a target and an optional scenario, and returns the URL. The playground does not judge. It delivers the URL, the seeded files and the session evidence to you or your verifying agent.

<a id="why-it-exists"></a>

## Why it exists

Hand-built HTML selectors and mock pages stop matching the real product. Layouts move, class names change, flows grow. This playground skips the imitation: it runs the real DSH `web` profile and delivers the URL, the seeded files and the session evidence to you or your verifying agent.

<a id="what-you-get"></a>

## What you get

- **Real, not mocked.** Every worker runs the real DSH `web` profile from an image pinned to the host `dsh --version`.
- **Scenarios, not scripts.** Describe the check in natural-language steps with a rubric.
- **You or a verifying agent at the controls.** Either one gets the URL and operates the actual page.
- **Evidence stays on disk.** Session files and the worker home stay after the run; `--reset` archives them.

<a id="quick-start"></a>

## Quick start

Prerequisites: Node 24.22.3 or later, `dsh` on `PATH` (`dsh --version`), and Docker, podman or nerdctl.

From a source checkout:

```sh
vp install
vp run build
node dist/cli.mjs doctor
node dist/cli.mjs image build
```

Install the published package with `npm install -g dsh-web-profile-playground` to get the `dsh-playground` binary. From a source checkout use `node dist/cli.mjs` in its place until you link or install the package.

Minimal `playground.config.ts`:

```ts
import { defineConfig } from "dsh-web-profile-playground";

export default defineConfig({
  runtime: { containerCommand: ["docker"] },
  targets: {
    dev: {
      workspace: { files: { "README.md": "# Hello\n" } },
      env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" },
    },
  },
  scenarios: ["./scenarios/*.ts"],
});
```

Minimal `scenarios/hello.ts`:

```ts
import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "hello",
  steps: [
    { text: "Open the Web UI at the returned URL.", screenshot: "after" },
    { text: "Confirm the default workspace has README.md." },
  ],
  rubric: "Pass when the page opens and README.md shows its seeded text.",
  targets: ["dev"],
});
```

The usual sequence:

```sh
dsh-playground doctor
dsh-playground image build
dsh-playground list --json
dsh-playground prepare --target dev --scenario hello --json
dsh-playground stop --target dev --scenario hello
```

`--target` is required. Without `--scenario`, `prepare` is a manual preview: it applies the whole target seed and returns the URL, with no scenario and no screenshot request. `--port <port>` pins the loopback port; without it the CLI picks a free one. `--config <path>` points at another config file. `--reset` rebuilds an existing worker: it stops the old container and moves the old worker directory to `<stateDir>/archive/<key>-<timestamp>/` (the result carries `archiveDir`) instead of deleting it. `stop --all` stops every worker; `stop` is idempotent and keeps files.

Every command takes `--json` and writes one line of JSON to stdout:

| Result | Envelope | Exit code |
| --- | --- | --- |
| success | `{ "ok": true, "command": "...", "data": { ... } }` | 0 |
| usage or config error | `{ "ok": false, "command": "...", "error": { "code": "USAGE" or "CONFIG", "message": "..." } }` | 1 |
| environment or start failure (`ENVIRONMENT`, `START_FAILED`) | the same failure envelope, with `data` when the command has it | 2 |

`doctor --json` returns `data.checks` and `data.skillPath`; when a check fails it exits 2 with `ok: false` and the same `data`. `list --json` returns `data.scenarios`, `data.workers` and `data.skillPath`. `prepare --json` returns `data.key`, `url`, `home`, `workspace`, `documents`, `stateFile`, `scenarioFile`, `skillPath` and `warnings`, plus `archiveDir` after a reset. `warnings` surfaces non-fatal DSH startup errors (for example a plugin that failed to activate), which do not stop the Web server from opening.

API key: put `DEEPSEEK_API_KEY` in the host environment and set the target `env` to `{ "DEEPSEEK_API_KEY": "${DEEPSEEK_API_KEY}" }`. The CLI resolves `${VAR}` from the host environment before start and fails when it is unset. A value can also be written to `home.files[".env"]` as `DEEPSEEK_API_KEY=...`; DSH reads that through its credential fallback. Do not write bootstrap variables such as `DSH_HOME` into `.env`.

<a id="configuration-reference"></a>

## Configuration reference

`playground.config.ts` exports a config object typed with `defineConfig()`. The top-level fields are strict:

| Field | Shape | Notes |
| --- | --- | --- |
| `runtime` | `{ containerCommand: string[]; stateDir?: string; networkMode?: "bridge" \| "host" }` | `containerCommand` is required, for example `["docker"]` or `["podman"]`. `stateDir` defaults to `.dsh-playground`, resolved against the config directory. `networkMode` defaults to `bridge`. |
| `targets` | `Record<string, Target>` | Required. The key is the `--target` value. |
| `scenarios` | `string[]` | Glob patterns relative to the config directory. Default `[]`. Example: `["./scenarios/*.ts"]`. |

A `Target` is the Seed block itself. A `Scenario` is `{ id, steps, rubric, targets? }` plus the same optional Seed fields. All Seed fields are optional:

| Seed field | Shape | Written to |
| --- | --- | --- |
| `profile.packages` | `string[]` | Tarball paths relative to the config file. Core stages each in `<home>/.playground-packages/` and installs it with `dsh plugin --profile web add` in a one-shot container of the worker image, so pnpm store and tarball paths stay valid inside the worker. |
| `profile.patch` | patch rows | Rows for the profile `cordis.patch.yml`, the layer the settings page reads. DSH loader patch rows, including `{ insert: [...] }`. Wrap `!!js` expressions with `js()` from the package. |
| `workspace.files` | `Record<string, string>` | Text files in the worker default workspace. |
| `workspace.assets` | `Record<string, string \| { source; root? }>` | Copy files from a path relative to the config directory. |
| `home.files` | `Record<string, string>` | Text files in `$DSH_HOME`. |
| `home.assets` | same as `workspace.assets` | Copy files into `$DSH_HOME`. |
| `env` | `Record<string, string>` | Environment variables for the worker container. A `"${VAR}"` value is resolved from the host environment. |
| `mounts` | `Array<{ source; target; readonly? }>` | Extra read-only mounts. `source` is relative to the config file. `target` is a new top-level path under `/dsh`, such as `/dsh/team-skills`. |

Merge rule: the target seed is applied first, the scenario seed after. `packages` concatenates without duplicates. For `patch`, a scenario row with the same `id` replaces the target row, while rows without an `id` (such as `insert` lists) append in order. When both sides declare the same `workspace.files`, `home.files`, `assets` or `env` key, the command fails instead of silently overwriting.

All config objects use a strict schema. A misspelled field such as `package` in place of `packages`, or a top-level `screenshot`, fails and names the field path. `screenshot` belongs only on `steps[i].screenshot` and takes `"before"`, `"after"` or `"both"`.

### Helper functions (`defineConfig`, `defineScenario`, `js`)

All three are exported from `dsh-web-profile-playground`:

- `defineConfig(config)` and `defineScenario(scenario)` are identity helpers. At runtime they return the object unchanged. Their value is editor autocomplete, compile-time checking of field names and enums (for example `screenshot` values), and rejection of misspelled extra keys.
- `js("process.platform === 'win32'")` (or as a template tag, ``js`...` ``) marks a DSH `!!js` loader expression. It is only for `profile.patch` fields such as `disabled` or `config` values where DSH evaluates expressions. Ordinary strings are never evaluated as code.

Plain `export default { ... }` without imports also works if your config files do not resolve the package name; `defineConfig` and `defineScenario` only add types and IDE hints.

When working inside this source checkout after `vp run build`, example files can import `dsh-web-profile-playground` directly through Node's package self-reference (no `npm install` needed). After publishing or linking the package, your own project imports the same package name normally.

<a id="examples"></a>

## Examples

[examples/README.md](./examples/README.md) indexes four complete, runnable projects. Each directory can be entered and run with the CLI:

- [01-manual-preview](./examples/01-manual-preview/README.md): manual preview without a scenario; `clean` and `seeded` targets; workspace files, assets and a profile patch.
- [02-scenario-basics](./examples/02-scenario-basics/README.md): two natural-language scenarios with a rubric, workspace seeds, screenshot markers and the two ways to pass a model key.
- [03-plugin-sandbox](./examples/03-plugin-sandbox/README.md): a real minimal DSH plugin tarball, baseline vs withPlugin targets, runtime plugin install from the page.
- [04-custom-profile](./examples/04-custom-profile/README.md): deep customization without changing core. A custom tool plugin tarball, a read-only team skill mount, a custom `agent-preset` persona and default preset, `home.files` team rules, `js()` expressions, and an example-owned report script that reads session logs.

<a id="how-it-works"></a>

## How it works

1. `dsh-playground doctor` checks Node, the container command, `dsh --version`, the image version and pnpm in the image.
2. `dsh-playground image build` builds `dsh-playground:<host-dsh-version>-<arch>`.
3. Write `playground.config.ts` and optional scenario files under `scenarios/`.
4. `dsh-playground prepare --target <name> [--scenario <id>] --json` merges the seeds and starts one worker. It waits until the logged URL answers HTTP, up to 120 seconds.
5. Read `scenarioFile` when there is one. Drive `url` with your browser tool. Run `dsh-playground stop` when done.

<a id="verifying-agent-and-ai-use"></a>

## Verifying agent and AI use

The package ships one skill at `skills/dsh-web-profile-playground/SKILL.md`. `dsh-playground doctor --json` and `dsh-playground list --json` return its absolute path as `data.skillPath`. `prepare --json` returns both `skillPath` and the absolute `scenarioFile`.

To let an AI agent find the skill from your own project, add a short pointer to its `AGENTS.md`:

```md
Before a DSH web profile check, read the dsh-web-profile-playground skill.
Run `dsh-playground doctor --json` and read `data.skillPath`.
```

<a id="image-containers-and-network"></a>

## Image, containers and network

The worker image is `dsh-playground:<host-dsh-version>-<arch>`. It contains DSH at the host version, pnpm (a corepack cache preinstalled, so it runs in a read-only container), git and ca-certificates. You can therefore install or remove a plugin from the running page.

The container sees only these path roots: `/dsh/home`, `/dsh/documents`, `/dsh/tmp`, `/dsh/runtime`, plus any read-only `mounts`. `/dsh/documents` is writable; the default workspace is `/dsh/documents/deepseek-harness/default-workspace`. The repository, your host home and other workers are not mounted. The root filesystem is read-only except for those mounts and `/tmp`.

State lives in `stateDir/<key>/`: `state.json`, `web.log`, `home/`, `documents/deepseek-harness/default-workspace/`, `tmp/`, `xdg-runtime/`. `--reset` moves the old directory to `stateDir/archive/<key>-<timestamp>/`.

Network: with the default `networkMode: "bridge"`, the container's `127.0.0.1` and `localhost` mean the container itself. A model gateway on a host port, for example `http://127.0.0.1:8317/v1`, must use `http://host.docker.internal:8317/v1` in the `profile.patch` `baseURL`. In bridge mode the CLI adds `--add-host host.docker.internal:host-gateway`. With `networkMode: "host"`, `127.0.0.1` works directly. The CLI does not rewrite your patch strings.

<a id="development"></a>

## Development

```sh
vp install   # after pulling
vp check
vp test
vp run build
```

See [docs/architecture.md](./docs/architecture.md) for the module map and [docs/design/playground-architecture.zh.md](./docs/design/playground-architecture.zh.md) for the design.

> [!NOTE]
> This is an unofficial community project, not affiliated with DeepSeek. The repository is in early v0 development.
