# Architecture

<p>English · <a href="./architecture.zh.md">中文</a></p>

This package prepares isolated DSH `web` profile workers for plugin verification. User-facing rules live in the root README: [CLI contract](../README.md#cli-contract), [configuration](../README.md#configuration), [merge rules](../README.md#merge-rules) and [containers and network](../README.md#containers-and-runtimes). This document describes internal module boundaries and runtime mechanics. Recorded design decisions live in [the ADRs directory](./adr/), and canonical terms live in [the glossary](../GLOSSARY.md).

<a id="module-map"></a>
## Module map

`Depends on` lists internal `src/` modules imported by each module. The responsibility column names external packages (`commander`, `c12`, `zod`, `tinyglobby`, `semver`, `execa`).

| Module | Files | Responsibility | Depends on |
| --- | --- | --- | --- |
| `cli` | `src/cli.ts` | `commander` command tree with `.exitOverride()` and `configureOutput` so `--json` handles argument errors, the `doctor` checks, and mapping failures to exit codes and the JSON envelope. | `config`, `container`, `errors`, `image`, `package-meta`, `prepare`, `scenario`, `skill`, `worker` |
| `index` | `src/index.ts` | Public library exports and types. | `config`, `container`, `errors`, `image`, `package-meta`, `prepare`, `scenario`, `seed`, `skill`, `worker` |
| `config` | `src/config.ts` | `c12` config loading with optional lookup and `.env` reading beside the config file, strict zod schemas for `PlaygroundConfig` and `Target`, resolution of `configFile`, `configDir` and `stateDir`. | `container`, `errors`, `seed` |
| `scenario` | `src/scenario.ts` | `Scenario` zod schema, `tinyglobby` file matching relative to `configDir`, scenario import, target-name and duplicate-id checks, loading all scenarios or one by id. | `config` (type only), `errors`, `seed` |
| `seed` | `src/seed.ts` | Seed zod schemas, path normalization and conflict checks, `mergeSeeds`, `patchLayersFor`, `CORE_PATCH`, `resolveSeedEnv`. | `container`, `errors` |
| `container` | `src/container.ts` | `CONTAINER_LAYOUT`, `CONTAINER_PORT`, `containerName`, `containerSpec` and `dockerRunArgs` translation, `runCommand` (`execa` with a timeout, `SIGKILL` on timeout so a trapped `SIGTERM` cannot look like success, and a 32 MiB buffer cap). | none |
| `image` | `src/image.ts` | Host `dsh` version lookup (`DSH_BIN`), image tag and `../docker` context resolution, `imageProblems` probes, `buildImage`. | `container`, `errors`, `package-meta` |
| `worker` | `src/worker.ts` | `workerKey`, `WorkerPaths`, zod-validated `state.json` reads, atomic `state.json` writes through a temporary file and rename, `listWorkerStates`, per-worker SQLite lock, state transitions (`startWorker`, `markRunning`, `markFailed`, `markStopped`). | `container`, `errors` |
| `prepare` | `src/prepare.ts` | Run-plan validation (`buildRunPlan`), `prepareWorker` and `stopWorker`, file seeding (`seedWorkspace`, `seedProfile`), setup container, URL and HTTP readiness polling, `extractStartupWarnings`, `archiveWorkerDir`. | `config` (type only), `container`, `errors`, `image`, `scenario` (type only), `seed`, `worker` |
| `skill` | `src/skill.ts` | Absolute path of the bundled `SKILL.md` or `SKILL.zh.md` via `skillFilePath()`. | none |
| `package-meta` | `src/package-meta.ts` | Reads `package.json` beside `src/` or `dist/` for `PACKAGE_NAME`, `PACKAGE_VERSION`, `PACKAGE_DESCRIPTION`, `CLI_BIN_NAME` and `NODE_ENGINE_RANGE`; `semver` engine check. | none |
| `errors` | `src/errors.ts` | `PlaygroundError` with `code` and `exitCode` fields and its `UsageError`, `ConfigError`, `ScenarioError`, `EnvironmentError` and `StartFailedError` subclasses. | none |

<a id="prepare-lifecycle"></a>
## Prepare lifecycle

`prepareWorker` validates and snapshots the entire run plan before it stops a container or moves a worker directory. The start phase then trusts the planned values.

```text
buildRunPlan      target exists? scenario allows the target? mergeSeeds + resolveSeedEnv?
                  package, asset and mount sources exist? imageProblems empty?
findFreePort      when --port is omitted
acquireLock       <stateDir>/<key>.lock, SQLite BEGIN IMMEDIATE
readWorkerState   a corrupt state.json fails here
stopContainer     stop -t 10 and rm -f for the worker container name
archiveWorkerDir  with --reset only: move <stateDir>/<key> to archive/<key>-<timestamp>-<pid>
startWorker       create directories and write state.json as preparing
seedWorkspace     write workspace, home and dshHome files and assets
seedProfile       stage tarballs, run the setup container, write patch layers, seed profileHome
startContainer    docker run --detach, poll logs for the dsh web URL, poll the URL over HTTP
markRunning       write state.json with running and the host URL
```

`prepare` validates `--port` in the CLI before it loads the scenario. `buildRunPlan` resolves source paths against `configDir`, expands `seed.env` references and requires `imageProblems` to be empty. A held lock fails with `UsageError` naming the target and scenario, or the worker key on `stop`, and touches no container or worker directory.

An existing state file or worker directory fails with `UsageError` unless `--reset` is passed. `--reset` calls `archiveWorkerDir` after `stopContainer`; `archiveWorkerDir` renames `<stateDir>/<key>` into `<stateDir>/archive/<key>-<timestamp>-<pid>/`, and only a cross-device `EXDEV` rename falls back to `copyDereferenced`, `makeTreeWritable` and removal. A corrupt `state.json` fails `readWorkerState` with `ConfigError` before any stop or archive. Plan validation and lock acquisition have already run at that point, so `stateDir` and `<key>.lock` may exist; the error message tells the user to move or remove `<stateDir>/<key>`.

If preparation fails after `startWorker`, `markFailed` records `failed` and the error message. The setup container is removed in its `finally` block, and `startContainer` removes the worker container when startup fails.

During `prepare`, `SIGINT` and `SIGTERM` handlers stop the worker container, mark the state `failed` when the state file exists, and exit with 130 or 143. The lock releases in `finally`, and SQLite also releases it when the process dies.

The worker state machine in `ALLOWED_TRANSITIONS`:

- `startWorker` writes `preparing` and refuses an existing state file or directory.
- `preparing` moves to `running` (`markRunning`, sets `url`, clears `error`) or `failed` (`markFailed`, sets `error`).
- `preparing`, `running` and `failed` move to `stopped` (`markStopped`); `stopWorker` returns an already stopped state unchanged and otherwise stops the container and marks it stopped.
- `stopped` has no outgoing transition. Rebuilding goes through `prepare --reset`, which archives the old directory first.

`startContainer` runs `dockerRunArgs`, then `waitForUrl` polls `docker logs --timestamps` every 250 ms until `dsh web: http://...` appears, combines stdout and stderr through `combineLogStreams` and writes `web.log`. It throws `StartFailedError` when the container exits before printing a URL or the deadline passes. `normalizeDshUrl` rewrites the reported URL to `127.0.0.1:<hostPort>`, and `waitForHttpReady` accepts any HTTP response, including a redirect or 404, until the 120 second deadline. `extractStartupWarnings` reads `web.log` afterwards and keeps non-indented `dsh: warning:` lines plus `<id> (<name>):` lines whose detail starts with `failed` or `pending`, or whose first word ends in `Error`.

<a id="worker-layout"></a>
## Worker layout

```text
<stateDir>/
  <key>.lock                  SQLite lock held while a command works on this worker
  <key>/
    state.json                state record, written through a temporary file and rename
    web.log                   combined container stdout and stderr in timestamp order
    home/                     OS HOME, mounted at /dsh/home
    dsh-home/                 DSH_HOME, mounted at /dsh/dsh-home
      profiles/
        web/                  $DSH_HOME/profiles/web, the profileHome seed root
      cordis.patch.yml        home-layer patch rows
      .playground-packages/   staged plugin tarballs
    documents/                mounted at /dsh/documents
      deepseek-harness/
        default-workspace/    default workspace and container workdir
    tmp/                      TMPDIR, mounted at /dsh/tmp
    xdg-runtime/              XDG_RUNTIME_DIR, mounted at /dsh/runtime, mode 0700
  archive/
    <key>-<timestamp>-<pid>/
```

`workerKey(configFile, target, scenarioId)` hashes `resolve(configFile)`, a NUL byte, `target`, a NUL byte and `scenarioId`, and keeps the first 12 hex characters. A manual preview passes `""`, so a scenario named `preview` lands in a different worker. `containerName` prefixes the key with `dsh-playground-`, and the setup container is named `<containerName>-setup`. `stateDir` resolves against `configDir` and defaults to `.dsh-playground`.

`WorkerPaths` feeds `containerSpec` with the five fixed mounts in the tree, the default workspace as `workdir`, and any `mounts` entries from the seed. `profileHome` lives inside `dsh-home`, so it has no separate mount. `cordis.patch.yml` and `.playground-packages` are written by `seedProfile`.

Paths printed by DSH in `web.log` use container paths. The host counterparts are `data.dshHome`, `data.home`, `data.profileHome` and `data.workspace` from `prepare --json`.

<a id="seed-and-patch-layers"></a>
## Seed and patch layers

`mergeSeeds` produces the `MergedSeed` that `buildRunPlan` snapshots for the start phase. `seedWorkspace` writes `workspace`, `home` and `dshHome` files and assets; `profileHome` files wait for the setup container because profile initialization would wipe files written before it.

`seedProfile` copies each `profile.packages` tarball into `<dshHome>/.playground-packages/` as `<basename without .tgz>-<sha256-12>.tgz`, so identical tarballs share a path. It then runs `dsh plugin --profile web install` and one `dsh plugin --profile web add <container-path>` per tarball, joined with `&&`, in a one-shot setup container. The setup container takes the worker image, worker paths, resolved `seed.env`, seed mounts and network mode; its name is `<containerName>-setup`; `dockerRunArgs` is filtered to drop `--detach` and `--publish`; the entrypoint becomes `sh -c`; the timeout is 300 seconds; and `rm -f` runs in `finally`.

`patchLayersFor(userPatch)` splits rows between two files. User rows go to `profileHome/cordis.patch.yml`, which `seedProfile` creates only when it has rows. `CORE_PATCH` rows whose `id` the user patch does not override go to `dshHome/cordis.patch.yml`, which `seedProfile` writes on every run. Both files hold a JSON array, which is valid YAML. `seedProfile` writes `profileHome` files and assets after the patch layers.

`applyFileSeed` checks each destination with `destinationInside` before writing. `copyDereferenced` resolves symlinks itself because Node 24 `cpSync` ignores `dereference` for nested symlinks, and it rejects symlink cycles with `ConfigError`. `readonly: true` sets `0555` on copied directories and `0444` on copied files, skipping symlinks and leaving source files untouched. `resolveSeedEnv` replaces every `${VAR}` with an own-property value from the host environment and throws `ConfigError` when the variable is unset.

<a id="cli-error-boundaries"></a>
## CLI error boundaries

`errors.ts` defines `PlaygroundError` with `code` and `exitCode` fields fixed by its subclasses. `config.ts` and `seed.ts` raise `ConfigError`, `scenario.ts` raises `ScenarioError`, both with `CONFIG` and exit 1. Missing options, unknown targets, disallowed scenarios, existing workers and held locks raise `UsageError` with `USAGE` and exit 1. Image and container failures raise `EnvironmentError` with `ENVIRONMENT` and exit 2. Container startup and readiness failures raise `StartFailedError` with `START_FAILED` and exit 2.

`cli.ts` wraps every action in `runSafely`, which sends `PlaygroundError` instances through their own `code` and `exitCode` and maps any other exception to `INTERNAL` with exit 1 and a stack trace on stderr. With `--json`, failures print one `{ ok: false, command, error: { code, message } }` line on stdout; without it, `<command>: <message>` goes to stderr. `main` catches `CommanderError`: running with no arguments prints help to stderr and exits 1, `--help` and `--version` print plain text and exit 0 (including after a subcommand with `--json`), and unknown options such as root-level `--json` become `UsageError` reported on stdout as `USAGE` JSON. `doctor` sets exit 2 and the `ENVIRONMENT` code when any check fails and includes `data.checks`.

`stop` loads the config before it rejects `--target` together with `--all` as `UsageError`. `stop --all` scans non-`archive` subdirectories that contain a `state.json`, continues after individual failures, and throws the first failure at the end.

<a id="image-and-runtime"></a>
## Image and runtime environment

`dshVersion()` runs `--version` on `DSH_BIN` or `dsh` on the host and takes the first output line; failure raises `EnvironmentError`. `imageTag` formats `<CLI_BIN_NAME>:<host-dsh-version>-<arch>`, which is `dsh-web-profile-playground:<host-dsh-version>-<arch>` for this package, with `x64` mapped to `amd64` and `arm64` mapped to `arm64`; other architectures throw. `buildImage` passes `--build-arg DSH_VERSION=<version> -t <tag>` with a 600 second timeout and resolves the `../docker` context from `import.meta.url`, so both `src/` and the bundled `dist/` chunk find it. `imageProblems` checks the image in order with `image inspect`, `run --rm --entrypoint dsh <tag> --version` against the host version, and `run --rm --entrypoint pnpm <tag> --version`.

`doctor` checks Node against `NODE_ENGINE_RANGE`, the container CLI version, host `dshVersion()` and `imageProblems`; it skips the image check when the container CLI or host `dsh` check fails. Without a config file, `doctor` and `image build` use `["docker"]`.

`docker/Dockerfile` builds on `node:24-slim`, takes `DSH_VERSION` and `PNPM_VERSION` (default `12.15.0`) build arguments, installs `pnpm` and `@deepseek-ai/dsh` globally with npm, copies `entrypoint.sh` to `/usr/local/bin/dsh-web-entrypoint` and sets it as `ENTRYPOINT`. The entrypoint fills defaults for `DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR` and `DSH_PORT`, resolves the bind host from `DSH_HOST` or the first IP address `hostname -I` prints, and execs `dsh web --port "$DSH_PORT" --host "$host" --no-open "$@"`.

`containerSpec` translates a worker into a Docker-compatible spec: the fixed mounts, the default workspace as `workdir`, user `<uid>:<gid>` on Linux, core variables `DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR` and `DSH_PORT`, and `DSH_HOST=127.0.0.1` in `host` mode. Entries in `seed.env` with those core names are dropped. In `bridge` mode the container port is 8080 and `dockerRunArgs` publishes `127.0.0.1:<hostPort>:8080` with `--add-host host.docker.internal:host-gateway`; in `host` mode the container binds `hostPort` with `--network host`. `dockerRunArgs` also emits the read-only root filesystem, `--init`, a 512 MiB `/tmp` tmpfs, `--cap-drop ALL`, `no-new-privileges`, mounts and environment variables.
