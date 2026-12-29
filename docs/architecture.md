# Architecture

This repository extracts the generic runner from `dsh-pstack/playground`. It is the unofficial web profile playground for DeepSeek Harness plugin authors. The design direction is in [docs/design/playground-architecture.zh.md](./design/playground-architecture.zh.md). The shared seed and patch layer decision is in [docs/adr/0001-shared-seed-and-patch-layers.md](./adr/0001-shared-seed-and-patch-layers.md).

## Current state

The repository is a single Vite+ package. `src/` holds the implementation, `tests/` the tests, and the repository root the configuration (`package.json`, `vite.config.ts`, `tsconfig.json`). `src/index.ts` is the library entry point; `src/cli.ts` is the `dsh-playground` bin. Runnable examples live under `examples/`; see [examples/README.md](../examples/README.md).

## Modules

| Module | Files | Responsibility | Depends on |
| --- | --- | --- | --- |
| cli | src/cli.ts | citty commands: doctor, image build, list, prepare, stop; the JSON envelope and exit codes. | config, scenario, container, image, errors, package-meta, prepare, skill, worker |
| config | src/config.ts | c12 load and zod strict schema for PlaygroundConfig, `defineConfig()`: runtime, targets, scenarios. | container, errors, seed |
| scenario | src/scenario.ts | Scenario schema (steps, rubric, targets plus the shared seed fields), `defineScenario()`, `tinyglobby` glob loading (supports `!` exclusions), target checks, load one scenario by id. | tinyglobby, config, errors, seed |
| seed | src/seed.ts | Seed schema (profile, workspace, dshHome, home, profileHome, env, mounts), `mergeSeeds`, `patchLayersFor`, env `${VAR}` resolution, the `CORE_PATCH` baseline. | container, errors |
| container | src/container.ts | containerSpec to dockerRunArgs, extra mounts and env, runCommand. | none |
| image | src/image.ts | dsh version, image tag, image checks and build. | container |
| worker | src/worker.ts | Worker state, key, paths, lock and transitions. | container |
| prepare | src/prepare.ts | mergeSeeds, seedWorkspace, seedProfile (one-shot setup container), start and stop a worker, reset archive. | config, scenario, seed, errors, container, image, worker |
| skill | src/skill.ts | Absolute path of the bundled SKILL.md returned as `skillPath`. | none |
| package-meta | src/package-meta.ts | Reads `package.json` beside `src/` or `dist/` for `PACKAGE_NAME`, `PACKAGE_VERSION`, `CLI_BIN_NAME` and `NODE_ENGINE_RANGE` (`satisfiesNodeEngine`). | none |
| errors | src/errors.ts | PlaygroundError and its exit-code subclasses: USAGE, CONFIG (1), ENVIRONMENT, START_FAILED (2). | none |

The dependency graph shows the call direction:

```mermaid
flowchart TD
    CLI --> config
    CLI --> scenario
    CLI --> worker
    CLI --> image
    CLI --> prepare
    CLI --> skill
    prepare --> config
    prepare --> scenario
    prepare --> seed
    prepare --> container
    prepare --> image
    prepare --> worker
    config --> seed
    scenario --> seed
    worker --> container
    image --> container
```

## Seed data flow

A target is a Seed. A scenario is `{ id, steps, rubric, targets? }` plus the same optional Seed fields. `mergeSeeds(target, scenario)` combines them in that order and the result feeds the worker before its container starts:

```text
playground.config.ts + scenarios/<id>.ts
  -> mergeSeeds
  -> seedWorkspace (workspace, home and dshHome files and assets)
  -> seedProfile (profile packages, patch layers, then profileHome files)
  -> containerSpec -> container start
```

- `profile.packages` concatenates and deduplicates. `profile.patch` keeps one row per `id`: a scenario row with the same `id` replaces the target row. Rows without an `id` (such as `insert` lists) append in order.
- Four roots share `{ files, assets }`: `workspace` (container default workspace), `dshHome` (`$DSH_HOME`, `/dsh/dsh-home`), `home` (OS `HOME`, `~`, `/dsh/home`) and `profileHome` (`$DSH_HOME/profiles/web`). `assets` writes into the enclosing root and has no `root` field. A destination path may not be declared twice within or between target and scenario; `env` and mount `target` conflicts also throw `ConfigError`.
- `mounts` from both sides combine. Two mounts with the same `target` conflict. The target is a new top-level path under `/dsh`, for example `/dsh/team-skills`.
- `MergedSeed.profile.patch` holds only the user's patch rows. `patchLayersFor(userPatch)` maps user rows to the profile layer (`profileHome/cordis.patch.yml`) and `CORE_PATCH` (`hmr` and `client-hmr` disabled, `workspace-controller.documentsDirectory` set to `/dsh/documents`) to the `DSH_HOME` layer (`dshHome/cordis.patch.yml`), minus any core row whose `id` the user overrides.

`seedWorkspace(config, seed, paths)` writes `workspace`, `home` and `dshHome` files and assets. `dshHome` refuses direct seeding of `cordis.patch.yml` (use `profile.patch`). An existing file or a path that escapes its root fails.

`seedProfile(config, seed, paths)` copies each `profile.packages` tarball into `<dshHome>/.playground-packages/`, then runs `dsh plugin --profile web install` and `dsh plugin --profile web add <container-path>` inside a one-shot container of the worker image with the worker's mounts and user. Running setup inside Docker keeps pnpm's `storeDir` and `package.json` tarball paths valid inside the worker and avoids needing `pnpm` on the host. After setup it writes `patchLayersFor` to `profileHome/cordis.patch.yml` and `dshHome/cordis.patch.yml`, then seeds `profileHome` files and assets (refusing `cordis.patch.yml` and `package.json`).

`resolveSeedEnv` replaces every `"${VAR}"` in `seed.env` with the host value; a missing variable is a `ConfigError`. `resolveSeedMounts` validates each source and turns `seed.mounts` into read-only container mounts unless `readonly: false`. Both lists enter `containerSpec` alongside the five fixed mounts.

## Worker disk layout

```text
<stateDir>/
  <key>/
    state.json
    web.log
    dsh-home/
      profiles/
        web/
      cordis.patch.yml
      sessions/
    home/
    documents/
      deepseek-harness/
        default-workspace/
    tmp/
    xdg-runtime/
  archive/
    <key>-<timestamp>-<pid>/
```

`key` is the first 12 characters of the sha256 of the config file path, the target name and the scenario id (or `preview`). `state.json` holds the status, `containerName` and the URL. Fixed container mounts are `documents` at `/dsh/documents`, `dsh-home` at `/dsh/dsh-home` (`DSH_HOME`), `home` at `/dsh/home` (`HOME`, the OS home), `tmp` at `/dsh/tmp` and `xdg-runtime` at `/dsh/runtime`. `profileHome` is `<dshHome>/profiles/web` inside the `dshHome` mount, so it needs no separate mount. `stateDir` defaults to `.dsh-playground` relative to the config file.

With the default `networkMode: "bridge"`, the container's `127.0.0.1` is the container itself. A host-local model gateway needs `host.docker.internal`; the CLI adds `--add-host host.docker.internal:host-gateway` in bridge mode. With `networkMode: "host"`, `127.0.0.1` names the host. The CLI does not rewrite user patch strings.

`stop` stops the container and keeps every file. `prepare --reset` stops the old container, moves `<stateDir>/<key>` to `<stateDir>/archive/<key>-<timestamp>-<pid>/` and builds a fresh worker; the move is a rename, or a copy and remove across filesystems. The CLI never deletes the archived evidence.

## Image and lifecycle

`dsh-playground image build` builds the worker image tagged with the host `dsh --version` and architecture from `docker/Dockerfile`. The image contains DSH at the host version, pnpm installed globally via npm (defaulting to the `PNPM_VERSION` build arg in the Dockerfile), git and ca-certificates. `doctor` checks that Node satisfies `engines.node` from `package.json`, plus `containerCommand`, `dsh --version`, the image tag and its DSH version, and whether pnpm runs in the image.

The worker state machine is `preparing -> running -> stopped`, `preparing -> failed -> stopped`, and `prepare --reset` from `running`, `failed` or `stopped` back to `preparing`. `stop` is idempotent. `prepare` waits until the URL from the container log is reachable over HTTP, up to 120 seconds, before it returns.

The CLI uses one JSON envelope on stdout. Success is `{ ok: true, command, data }` with exit code 0. A `USAGE` or `CONFIG` error is `{ ok: false, command, error: { code, message } }` with exit code 1. An `ENVIRONMENT` or `START_FAILED` error adds `data` when the command has it and exits 2.
