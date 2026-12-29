# Architecture

This repository extracts the generic runner from `dsh-pstack/playground`. It is the unofficial web profile playground for DeepSeek Harness plugin authors. The design direction is in [docs/design/playground-architecture.zh.md](./design/playground-architecture.zh.md). The shared seed and patch layer decision is in [docs/adr/0001-shared-seed-and-patch-layers.md](./adr/0001-shared-seed-and-patch-layers.md).

## Current state

The repository is a single Vite+ package. `src/` holds the implementation, `tests/` the tests, and the repository root the configuration (`package.json`, `vite.config.ts`, `tsconfig.json`). `src/index.ts` is the library entry point; `src/cli.ts` is the `dsh-playground` bin. Runnable examples live under `examples/`; see [examples/README.md](../examples/README.md).

## Modules

| Module | Files | Responsibility | Depends on |
| --- | --- | --- | --- |
| cli | src/cli.ts | citty commands: doctor, image build, list, prepare, stop; the JSON envelope and exit codes. | config, scenario, container, image, errors, prepare, skill, worker |
| config | src/config.ts | c12 load and zod strict schema for PlaygroundConfig, `defineConfig()`: runtime, targets, scenarios. | errors, seed |
| scenario | src/scenario.ts | Scenario schema (steps, rubric, targets plus the shared seed fields), `defineScenario()`, glob loading, target checks, load one scenario by id. | config, errors, seed |
| seed | src/seed.ts | Seed schema (profile, workspace, home, env, mounts), `mergeSeeds`, `patchLayersFor`, env `${VAR}` resolution, the `CORE_PATCH` baseline. | errors, patch |
| patch | src/patch.ts | `js()` expression marker for DSH `!!js` patch values and `stringifyPatchYaml` serializer. | none |
| container | src/container.ts | containerSpec to dockerRunArgs, extra mounts and env, runCommand. | none |
| image | src/image.ts | dsh version, image tag, image checks and build. | container |
| worker | src/worker.ts | Worker state, key, paths, lock and transitions. | container |
| prepare | src/prepare.ts | mergeSeeds, seedWorkspace, seedProfile (one-shot setup container), start and stop a worker, reset archive. | config, scenario, seed, patch, errors, container, image, worker |
| skill | src/skill.ts | Absolute path of the bundled SKILL.md returned as `skillPath`. | none |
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
  -> seedWorkspace (workspace and home files and assets)
  -> seedProfile (profile packages and patch rows)
  -> containerSpec -> container start
```

- `profile.packages` concatenates and deduplicates. `profile.patch` keeps one row per `id`: a scenario row with the same `id` replaces the target row. Rows without an `id` (such as `insert` lists) append in order.
- `workspace.files`, `home.files`, `workspace.assets`, `home.assets` and `env` may not declare the same key from both sides. A conflict throws `ConfigError`.
- `mounts` from both sides combine. Two mounts with the same `target` conflict. The target is a new top-level path under `/dsh`, for example `/dsh/native`.
- `MergedSeed.profile.patch` holds only the user's patch rows. `patchLayersFor(userPatch)` maps user rows to the profile layer and `CORE_PATCH` (`hmr` and `client-hmr` disabled, `workspace-controller.documentsDirectory` set to `/dsh/documents`) to the home layer, minus any core row whose `id` the user overrides.

`seedWorkspace(config, seed, paths)` writes `workspace.files` and copies `workspace.assets` under `paths.workspace`, then `home.files` and `home.assets` under `paths.home`. An existing file or a path that escapes its root fails.

`seedProfile(config, seed, paths)` copies each `profile.packages` tarball into `<home>/.playground-packages/` (kept beside the profile, never in tmpfs), then runs `dsh plugin --profile web install` and `dsh plugin --profile web add <container-path>` inside a one-shot container of the worker image with the worker's mounts and user. Running setup inside Docker keeps pnpm's `storeDir` and `package.json` tarball paths valid inside the worker and avoids needing `pnpm` on the host; it also keeps later in-page `dsh plugin` installs working against the same store. Setup refuses a seed that writes `profiles/web/cordis.patch.yml` directly and tells the caller to use `profile.patch`. After setup it writes `patchLayersFor` to `home/profiles/web/cordis.patch.yml` (the layer the settings page reads) and `home/cordis.patch.yml` (isolation baseline).

`resolveSeedEnv` replaces every `"${VAR}"` in `seed.env` with the host value; a missing variable is a `ConfigError`. `resolveSeedMounts` validates each source and turns `seed.mounts` into read-only container mounts unless `readonly: false`. Both lists enter `containerSpec` with the four fixed mounts.

## Worker disk layout

```text
<stateDir>/
  <key>/
    state.json
    web.log
    home/
    documents/
      deepseek-harness/
        default-workspace/
    tmp/
    xdg-runtime/
  archive/
    <key>-<timestamp>/
```

`key` is the first 12 characters of the sha256 of the config file path, the target name and the scenario id (or `preview`). `state.json` holds the status, `containerName` and the URL. `documents` is mounted at `/dsh/documents`; the default workspace is `documents/deepseek-harness/default-workspace`, which the container sees as `/dsh/documents/deepseek-harness/default-workspace`. The other fixed mounts are `/dsh/home`, `/dsh/tmp` and `/dsh/runtime`. `stateDir` defaults to `.dsh-playground` relative to the config file.

With the default `networkMode: "bridge"`, the container's `127.0.0.1` is the container itself. A host-local model gateway needs `host.docker.internal`; the CLI adds `--add-host host.docker.internal:host-gateway` in bridge mode. With `networkMode: "host"`, `127.0.0.1` names the host. The CLI does not rewrite user patch strings.

`stop` stops the container and keeps every file. `prepare --reset` stops the old container, moves `<stateDir>/<key>` to `<stateDir>/archive/<key>-<timestamp>/` and builds a fresh worker; the move is a rename, or a copy and remove across filesystems. The CLI never deletes the archived evidence.

## Image and lifecycle

`dsh-playground image build` builds `dsh-playground:<host-dsh-version>-<arch>` from `docker/Dockerfile`. The image contains DSH at the host version, pnpm with a corepack cache, git and ca-certificates. `doctor` checks Node, `containerCommand`, `dsh --version`, the image tag and its DSH version, and whether pnpm runs in the image.

The worker state machine is `preparing -> running -> stopped`, `preparing -> failed -> stopped`, and `prepare --reset` from `running`, `failed` or `stopped` back to `preparing`. `stop` is idempotent. `prepare` waits until the URL from the container log is reachable over HTTP, up to 120 seconds, before it returns.

The CLI uses one JSON envelope on stdout. Success is `{ ok: true, command, data }` with exit code 0. A `USAGE` or `CONFIG` error is `{ ok: false, command, error: { code, message } }` with exit code 1. An `ENVIRONMENT` or `START_FAILED` error adds `data` when the command has it and exits 2.
