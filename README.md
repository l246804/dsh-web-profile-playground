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
  <a href="#examples">Examples</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#containers-and-runtimes">Containers</a> ·
  <a href="#development">Development</a> ·
  <a href="#releasing">Releasing</a>
</p>

</div>

---

## Overview

**dsh-web-profile-playground** prepares isolated DeepSeek Harness (`dsh`) `web` profile workers for plugin authors. Each worker runs in its own container, seeded from a named target and an optional scenario, and returns a reachable URL plus the host paths to its files.

The playground prepares environments. It does not drive a browser, score a run or define a report format. You (or your AI agent) drive the page and judge against the scenario's `rubric`.

- **Real, not mocked.** Every worker runs the real DSH `web` profile from an image pinned to your host `dsh --version`.
- **One seed model.** Targets and scenarios share the same fields for plugin packages, loader patch rows, files, environment variables and read-only mounts.
- **Agent-friendly.** A stable `--json` CLI contract and a bundled verification skill work with your own browser tools.
- **Evidence preserved.** `stop` keeps all files; `prepare --reset` archives the old worker directory before rebuilding.

## Quick start

Prerequisites:

- Node satisfying `engines.node` in this package (`dsh-playground doctor` checks it).
- `dsh` on your `PATH` (version `>=0.4.0-rc.1`; the playground builds worker images with the exact `dsh --version` it finds).
- A Docker-compatible CLI (`docker`, `podman` or `nerdctl`).

Install the package (globally to get `dsh-playground` on your `PATH`, or use `npx dsh-playground` without installing globally):

```sh
npm install -g dsh-web-profile-playground
```

Build the worker image once for your host DSH version:

```sh
dsh-playground doctor
dsh-playground image build
```

Create `playground.config.ts`:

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

Prepare a worker and stop it when you are done:

```sh
export DEEPSEEK_API_KEY=...
dsh-playground prepare --target dev --scenario hello --json
dsh-playground stop --target dev --scenario hello
```

For a manual preview with no scenario, omit `--scenario`.

Every command accepts `--json` and writes one JSON line to stdout:

| Outcome | Envelope | Exit code |
| --- | --- | --- |
| Success | `{ "ok": true, "command": "...", "data": { ... } }` | 0 |
| Usage or config error | `{ "ok": false, "command": "...", "error": { "code": "USAGE" or "CONFIG", "message": "..." } }` | 1 |
| Environment or startup failure | `{ "ok": false, "command": "...", "error": { "code": "ENVIRONMENT" or "START_FAILED", "message": "..." } }` | 2 |

`prepare --json` returns the worker `url`, `scenarioFile` (when a scenario was used), `skillPath` (the bundled skill), `warnings` (non-fatal startup issues such as a plugin failing to activate), and the host paths (`workspace`, `dshHome`, `home`, `profileHome`, `documents`). `dsh-playground list --json` lists known scenarios and workers. `prepare` also accepts `--port <port>` and `--reset`.

## How verification works

1. **Prepare.** `prepare --json` returns `url`, `scenarioFile` and `skillPath`. Check `data.warnings` before running steps: a plugin that failed to activate does not stop the page from opening.
2. **Read the scenario and skill.** The verifying agent reads `scenarioFile` for `steps` and `rubric`, and follows the instructions in `skillPath` (`SKILL.md` shipped with this package) for driving the page, taking complete screenshots and reading session events.
3. **Judge with evidence.** The verifying agent checks each `rubric` item against evidence of its own kind: page state and screenshots for UI behavior, recorded session events for model and tool behavior, and both when `rubric` asks for cross-checking. Items without enough evidence are reported as `unverified`. `rubric` is never sent to the session under test.
4. **Stop.** `dsh-playground stop ...` stops the container and keeps its files on disk.

To make the skill discoverable from your own project, add a short pointer to its `AGENTS.md`:

```md
Before checking a DSH web profile scenario, run `dsh-playground list --json` and read `data.skillPath`.
```

## Examples

Four complete projects live under [examples/](./examples/README.md) (each is its own directory with a `playground.config.ts` you can run directly):

- [01-manual-preview](./examples/01-manual-preview/README.md) — manual preview without a scenario; `clean` and `seeded` targets.
- [02-scenario-basics](./examples/02-scenario-basics/README.md) — natural-language scenarios with `steps`, `rubric`, workspace seeds and screenshot markers.
- [03-plugin-sandbox](./examples/03-plugin-sandbox/README.md) — installing your plugin tarball into `targets` and installing more plugins from the running page.
- [04-custom-profile](./examples/04-custom-profile/README.md) — assembling a custom preset, custom tools and skills into a tailored profile without changing core.

## Configuration

All configuration objects use a strict schema: misspelled or unknown fields fail with the field path in the error.

- **`playground.config.ts`** exports a config created with `defineConfig()`:
  - `runtime`: `containerCommand` (required, e.g. `["docker"]`), plus optional `stateDir` and `networkMode` (`"bridge"` by default, or `"host"`).
  - `targets`: named initial states passed to `--target`.
  - `scenarios`: glob patterns for scenario files (`tinyglobby`, so `!` exclusions work).
- **Target and scenario seed fields** (shared by both; targets apply first):
  - `profile.packages` (plugin `.tgz` tarballs) and `profile.patch` (Cordis loader patch rows).
  - `files` and `assets` under four roots: `workspace` (default workspace), `dshHome` (`DSH_HOME`), `home` (OS user home) and `profileHome` (the `web` profile folder). `assets` copies files or directories from paths relative to the config file into whichever root encloses them.
  - `env` (container environment variables; `"${VAR}"` resolves from the host) and `mounts` (extra read-only mounts).
  - Target and scenario must not declare the same file path or `env` key.
- **`scenarios/*.ts`** exports a scenario created with `defineScenario()`: `id`, `steps` (`text` plus optional `screenshot: "before" | "after" | "both"`), `rubric` and optional `targets`.

For full field types, defaults and constraints, rely on the exported TypeScript types (`PlaygroundConfig`, `Target`, `Scenario`) through your editor and on the runnable configs in [examples/](./examples/README.md). Editor autocomplete from `defineConfig()` and `defineScenario()` catches field errors as you type.

Two things to remember when wiring models:

- Pass an API key with `env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" }`, or write `$DSH_HOME/.env` via `dshHome.files`. Do not put `DSH_HOME` in `.env`.
- With `networkMode: "bridge"`, the container's `127.0.0.1` is the container itself. Point local host gateways at `http://host.docker.internal:<port>`; with `"host"` networking, `127.0.0.1` works directly.

## Containers and runtimes

The playground calls standard Docker-compatible CLI subcommands (`build`, `run`, `logs`, `inspect`, `image inspect`, `stop`, `rm`) with the binary and prefix flags from `runtime.containerCommand`. The Dockerfile (`docker/Dockerfile`) uses standard OCI instructions on `node:24-slim` and installs DSH (pinned to `DSH_VERSION`) and pnpm via `npm install -g`.

- **Docker** is the runtime verified end to end by the tests and examples.
- **Podman and nerdctl** use the same CLI surface and can be selected with `containerCommand` (for example `["podman"]` or `["nerdctl", "--namespace", "pg"]`). Rootless Podman UID mappings differ from Docker; run `dsh-playground doctor` and try a minimal `prepare` before relying on it.

Workers run with a read-only root filesystem and `--cap-drop ALL`. Only the worker's own directories are mounted (never the repository root or your host home). Isolation settings (`hmr` and `client-hmr` off, documents directory) are written to the `$DSH_HOME` patch layer, while your `profile.patch` rows go to the profile patch layer so the Settings page matches.

## Development

```sh
vp install
vp check
vp test
vp run build
```

- Module boundaries and data flow: [docs/architecture.md](./docs/architecture.md)
- Design decisions: [docs/adr/](./docs/adr/)
- Project vocabulary and conventions: [GLOSSARY.md](./GLOSSARY.md) and [docs/agents/domain.md](./docs/agents/domain.md)

## Releasing

Maintainers cut releases locally with `bumpp` and publish from GitHub Actions:

1. Run `pnpm release` (or `pnpm release 0.2.0` for a specific version). `preversion` runs `pnpm run ci` first; `bumpp` updates `package.json` using `bump.config.ts`, creates a `chore(release): vX.Y.Z` commit and a `vX.Y.Z` tag (it does not push for you).
2. Push the commit and tag: `git push --follow-tags`.
3. Pushing a `v*` tag runs [`.github/workflows/release.yml`](./.github/workflows/release.yml), which runs CI, publishes to npm via **Trusted Publishing (OIDC)** (no `NPM_TOKEN` needed; prerelease versions get the matching npm dist-tag), and generates the GitHub Release notes with [`changelogithub`](https://github.com/antfu/changelogithub) from Conventional Commits.

**One-time npm setup.** npm requires a package to exist before a trusted publisher can be linked to it:

1. Log in on your machine with `npm login` (an account with 2FA enabled) and publish the first version from a clean checkout with `pnpm publish --access public`.
2. Link GitHub Actions as the trusted publisher with npm CLI >= 11.15.0:
   `npm trust github dsh-web-profile-playground --repo l246804/dsh-web-profile-playground --file release.yml --allow-publish -y`
   (or configure it on npmjs.com under **Package settings → Trusted Publisher** with workflow filename `release.yml` and `npm publish` permission enabled).

After that, releases only need step 1 and `git push --follow-tags`. Never set `NODE_AUTH_TOKEN` or `NPM_TOKEN` on the release job so npm uses OIDC.

---

> [!NOTE]
> dsh-web-profile-playground is an unofficial community project and is not affiliated with DeepSeek. Licensed under [MIT](./LICENSE).
