# Architecture

<p>English · <a href="./architecture.zh.md">中文</a></p>

This package prepares isolated DSH `web` profile workers for plugin verification. User-facing rules live in the root README: [CLI contract](../README.md#cli-contract), [configuration](../README.md#configuration), [merge rules](../README.md#merge-rules) and [containers and network](../README.md#containers-and-runtimes). This document describes internal module boundaries and runtime mechanics. Recorded design decisions live in [the ADRs directory](./adr/), and canonical terms live in [the glossary](../GLOSSARY.md).

<a id="module-map"></a>
## Module map

`Depends on` lists internal `src/` modules imported by each module. The responsibility column names external packages (`commander`, `c12`, `zod`, `tinyglobby`, `semver`, `execa`, `yaml`).

| Module | Files | Responsibility | Depends on |
| --- | --- | --- | --- |
| `cli` | `src/cli.ts` | `commander` command tree with `.exitOverride()` and `configureOutput` so `--json` handles argument errors, the `clean` command and `doctor` checks (adding a `config` check when a config file is found or loaded), and mapping failures to exit codes and the JSON envelope, forwarding `PlaygroundError.data`. | `config`, `container`, `errors`, `image`, `package-meta`, `prepare`, `scenario`, `skill`, `worker` |
| `index` | `src/index.ts` | Public library exports and types. | `config`, `container`, `errors`, `image`, `package-meta`, `prepare`, `scenario`, `seed`, `skill`, `worker` |
| `config` | `src/config.ts` | `c12` config loading: `SCRIPT_EXTENSIONS` restricts config files to script module extensions, `extend: false` disables `extends`; optional lookup and `.env` reading beside the config file; strict zod schemas for `PlaygroundConfig` and `Target` (including `runtime.publicHost`); resolution of `configFile`, `configDir` and `stateDir`. | `container`, `errors`, `seed` |
| `scenario` | `src/scenario.ts` | `Scenario` zod schema, `tinyglobby` file matching relative to `configDir` (a matched non-script extension raises `ScenarioError`), scenario import, target-name and duplicate-id checks, loading all scenarios or one by id. | `config`, `errors`, `seed` |
| `seed` | `src/seed.ts` | Seed zod schemas, path normalization and conflict checks, `mergeSeeds`, `patchLayersFor`, `CORE_PATCH`, `resolveSeedEnv`. | `container`, `errors` |
| `container` | `src/container.ts` | `CONTAINER_LAYOUT`, `CONTAINER_PORT`, `containerName`, `isLoopbackHost`, `containerSpec` and `dockerRunArgs` translation (including `publishHost`, `bindHost` and `webArgs` after the image name), `runCommand` (`execa` with a timeout, `SIGKILL` on timeout so a trapped `SIGTERM` cannot look like success, a 32 MiB buffer cap, a `timedOut` result flag and an optional `onOutput` callback that receives live stdout and stderr chunks while the full output stays buffered). | none |
| `image` | `src/image.ts` | Host `dsh` version lookup (`DSH_BIN`), image tag and `../docker` context resolution, `imageProblems` probes, `buildImage` and `DEFAULT_IMAGE_BUILD_TIMEOUT_SECONDS`. | `container`, `errors`, `package-meta` |
| `worker` | `src/worker.ts` | `workerSlug`, `WorkerPaths` (`workers/<slug>` tree and `.locks/<slug>.lock`), zod-validated `state.json` reads, atomic `state.json` writes through a temporary file and rename, `listWorkerSlugs`, `listWorkerStates`, `listArchivedWorkers`, per-worker SQLite lock, state transitions (`startWorker`, `markRunning`, `markFailed`, `markStopped` and `markArchived`). | `container`, `errors` |
| `prepare` | `src/prepare.ts` | Run-plan validation (`buildRunPlan` and static `validateTargetSeed`), `prepareWorker` (including the read-only `--reuse` branch in `reuseWorker`), `stopWorker` and `cleanWorkers`, file seeding (`seedWorkspace`, `seedProfile` writing patch layers with `yaml` `stringify`), setup container, URL and HTTP readiness polling, `extractStartupWarnings`, `archiveWorkerDir` (calling `markArchived` to write `stopped` and `archivedAt` before moving). | `config` (type only), `container`, `errors`, `image`, `scenario` (type only), `seed`, `worker` |
| `skill` | `src/skill.ts` | Absolute path of the bundled `SKILL.md` or `SKILL.zh.md` via `skillFilePath()`. | none |
| `package-meta` | `src/package-meta.ts` | Reads `package.json` beside `src/` or `dist/` for `PACKAGE_NAME`, `PACKAGE_VERSION`, `PACKAGE_DESCRIPTION`, `CLI_BIN_NAME` and `NODE_ENGINE_RANGE`; `semver` engine check. | none |
| `errors` | `src/errors.ts` | `PlaygroundError` with `code`, `exitCode` and optional `data` fields and its `UsageError`, `ConfigError`, `ScenarioError`, `EnvironmentError` and `StartFailedError` subclasses. | none |

<a id="prepare-lifecycle"></a>
## Prepare lifecycle

`prepareWorker` acquires the worker lock and checks any existing worker first. With `--reuse` (and without `--reset`) it returns a healthy running worker without building a run plan; otherwise it validates and snapshots the entire run plan before it stops a container or moves a worker directory. The start phase then trusts the planned values.

```text
acquireLock       <stateDir>/.locks/<slug>.lock，SQLite BEGIN IMMEDIATE
readWorkerState   损坏的 state.json 在这里失败
                  同一 slug 已属于另一个 configFile 时在这里报 USAGE
reuseWorker       仅 --reuse 且未加 --reset 时：核对 status 为 running、记录的 url 与 --port、
                  docker inspect 确认容器运行、URL 在最多 5 秒内响应 HTTP；
                  满足则直接返回 reused: true，不写 state.json、不重新 seed、不停容器
buildRunPlan      目标存在吗？场景允许该目标吗？mergeSeeds + resolveSeedEnv？
                  package、asset 和 mount 源是否存在？imageProblems 是否为空？
findFreePort      省略 --port 时在 publicHost 上查找空闲端口
stopContainer     对工作实例容器名执行 stop -t 10 与 rm -f
archiveWorkerDir  仅 --reset 时执行：归档副本写为 stopped 并记录 archivedAt，
                  移到 archive/<slug>/<timestamp>
startWorker       创建目录并把 state.json 写为 preparing
seedWorkspace     写入 workspace、home 和 dshHome 的文件与资源
seedProfile       暂存安装包、运行设置容器、写入 patch 层、预置 profileHome
startContainer    docker run --detach，轮询日志中的 dsh web 网址，再轮询网址的 HTTP 响应
markRunning       把 state.json 写为 running 并记录宿主网址
```

`prepare` validates `--port` in the CLI before it loads the scenario. `buildRunPlan` calls `validateTargetSeed`, resolves source paths against `configDir`, expands `seed.env` references and requires `imageProblems` to be empty. `validateTargetSeed` is shared with the `config` check of `doctor`: the target exists, the scenario allows that target, the seeds merge without conflict, `${VAR}` resolves, and every `profile.packages` file, `assets` source and `mounts.source` exists. A held lock fails with `UsageError` naming the target and scenario, or the worker identity on `stop`, and touches no container or worker directory.

An existing state file or worker directory fails with `UsageError` unless `--reuse` or `--reset` applies. `--reuse` without `--reset` is refused with `UsageError` before acquiring the lock when a scenario is set. When an existing worker is reusable, `reuseWorker` checks recorded `status: "running"`, a recorded URL port, optional `--port` match, `docker inspect -f '{{.State.Running}}'` equal to `true`, and `waitForHttpReady` capped at 5 seconds, returning `reused: true` with warnings re-read from `web.log` and leaving `state.json` and files untouched. Every other existing-worker case without `--reset`, including a non-running state, unresponsive URL, mismatched port or reused scenario request, fails with `UsageError` pointing to `--reset`. With no state file, `--reuse` falls through to a normal start with `reused: false`, and still refuses a directory without a state file. When `configFile` in the existing `state.json` differs from the current config, the command fails with `UsageError` whether or not `--reset` or `--reuse` is passed. When both `--reuse` and `--reset` are passed, `--reset` wins and prepends `--reset takes precedence over --reuse` to `warnings`. `--reset` calls `archiveWorkerDir` after `stopContainer`; `archiveWorkerDir` first writes the archived copy as `stopped` with `archivedAt` through `markArchived`, then renames `<stateDir>/workers/<slug>` into `<stateDir>/archive/<slug>/<timestamp>/`, adding a process id and suffix on timestamp collisions; only a cross-device `EXDEV` rename falls back to `copyDereferenced`, `makeTreeWritable` and removal. A corrupt `state.json` fails `readWorkerState` with `ConfigError` before any stop or archive. Lock acquisition has already run before that point, so `stateDir` and `.locks/<slug>.lock` may exist; plan validation now runs after the reuse check and before `stopContainer`.

If preparation fails after `startWorker`, `markFailed` records `failed` and the error message. The setup container is removed in its `finally` block, and `startContainer` removes the worker container when startup fails.

During a start or reset run of `prepare`, `SIGINT` and `SIGTERM` handlers stop the worker container, mark the state `failed` when the state file exists, and exit with 130 or 143. These handlers are installed only after the reuse branch so a reuse probe never stops a worker it does not own. The lock releases in `finally`, and SQLite also releases it when the process dies.

The worker state machine in `ALLOWED_TRANSITIONS`:

- `startWorker` writes `preparing` and refuses an existing state file or directory.
- `preparing` moves to `running` (`markRunning`, sets `url`, clears `error`) or `failed` (`markFailed`, sets `error`).
- `preparing`, `running` and `failed` move to `stopped` (`markStopped`); `stopWorker` returns an already stopped state unchanged and otherwise stops the container and marks it stopped.
- `stopped` has no outgoing transition. Rebuilding goes through `prepare --reset`, which archives the old directory first. `markArchived` rewrites the archived copy to `stopped` with `archivedAt` before the move, so archived records never claim the worker still runs.
- `clean` performs no state transition and only deletes directories: `--archived` removes each `<slug>` archive bucket directory under `archive/` (with its timestamp subdirectories) and returns those bucket paths in `data.removed`; `--stopped` reads each worker state, skips corrupt or missing `state.json` files and `running` or `preparing` workers, takes `acquireLock` on the rest and removes `<stateDir>/workers/<slug>` while keeping the `.locks/<slug>.lock` file; a held lock fails without deleting.

`startContainer` runs `dockerRunArgs`, then `waitForUrl` polls `docker logs --timestamps` every 250 ms until `dsh web: http://...` appears, combines stdout and stderr through `combineLogStreams` and writes `web.log`. It throws `StartFailedError` when the container exits before printing a URL or the deadline passes. `normalizeDshUrl` rewrites the reported URL host to `publicHost` and port to `hostPort`, and `waitForHttpReady` accepts any HTTP response, including a redirect or 404, until the 120 second deadline. `extractStartupWarnings` reads `web.log` afterwards and keeps non-indented `dsh: warning:` lines plus `<id> (<name>):` lines whose detail starts with `failed` or `pending`, or whose first word ends in `Error`. `web.log` holds only the startup-phase logs captured by `prepare`; runtime logs stay with the container's own log driver.

<a id="worker-layout"></a>
## Worker layout

```text
<stateDir>/
  workers/
    <slug>/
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
  .locks/
    <slug>.lock                 SQLite lock held while a command works on this worker
  archive/
    <slug>/
      <timestamp>/
```

`workerSlug(target, scenarioId)` returns `target` without a scenario and `${target}--${scenarioId}` with one. When the candidate itself matches `^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$` and neither `target` nor `scenarioId` contains `--`, it is used as is; otherwise unsafe characters fold to `-`, consecutive `-` collapse, leading non-alphanumerics and trailing `.-` are trimmed, the base is truncated and `-` plus the first 8 hex chars of `sha256(target + "\0" + (scenarioId ?? ""))` is appended, giving a deterministic collision-resistant name. `containerName` prefixes the `slug` with `dsh-playground-`, and the setup container is named `<containerName>-setup`. `stateDir` resolves against `configDir` and defaults to `.dsh-playground`.

`state.json` has no version field and holds `slug`, `configFile`, `target`, `scenario`, `status`, `containerName`, optional `url`, `error` and `archivedAt`, plus `createdAt` and `updatedAt`. `configFile` records the absolute path of the config that created the directory, and `prepare` uses it to refuse cross-config overwrites of one `slug`. `readWorkerState` parses state files with a strict zod schema for the current shape only, with no migration or backward compatibility, and raises `ConfigError` with the directory path when they are corrupt or have a different shape.

`listWorkerSlugs` and `listWorkerStates` read only direct subdirectories of `workers/`; `stop --all` uses the same path, and `archive/` and `.locks/` are never scanned. `listArchivedWorkers` separately lists the archive bucket directories under `archive/` for `clean --archived`.

`WorkerPaths` feeds `containerSpec` with the five fixed mounts in the tree, the default workspace as `workdir`, and any `mounts` entries from the seed, and carries `slug` plus the `.locks/<slug>.lock` path. `profileHome` lives inside `dsh-home`, so it has no separate mount. `cordis.patch.yml` and `.playground-packages` are written by `seedProfile`.

Paths printed by DSH in `web.log` use container paths. The host counterparts are `data.dshHome`, `data.home`, `data.profileHome` and `data.workspace` from `prepare --json`.

<a id="seed-and-patch-layers"></a>
## Seed and patch layers

`mergeSeeds` produces the `MergedSeed` that `buildRunPlan` snapshots for the start phase. `seedWorkspace` writes `workspace`, `home` and `dshHome` files and assets; `profileHome` files wait for the setup container because profile initialization would wipe files written before it.

`seedProfile` copies each `profile.packages` tarball into `<dshHome>/.playground-packages/` as `<basename without .tgz>-<sha256-12>.tgz`, so identical tarballs share a path. It then runs `dsh plugin --profile web install` and one `dsh plugin --profile web add <container-path>` per tarball, joined with `&&`, in a one-shot setup container. The setup container takes the worker image, worker paths, resolved `seed.env`, seed mounts and network mode; its name is `<containerName>-setup`; `dockerRunArgs` is filtered to drop `--detach` and `--publish`; the entrypoint becomes `sh -c` with no Web arguments appended; the timeout is 300 seconds; and `rm -f` runs in `finally`.

`patchLayersFor(userPatch)` splits rows between two files. User rows go to `profileHome/cordis.patch.yml`, which `seedProfile` creates only when it has rows. `CORE_PATCH` rows whose `id` the user patch does not override go to `dshHome/cordis.patch.yml`, which `seedProfile` writes on every run. Both files are written with the `yaml` package's `stringify` as standard block YAML sequences (`- id: ...`; an empty array writes `[]`), which is readable and works with tools that treat block lists as text. `seedProfile` writes `profileHome` files and assets after the patch layers.

`applyFileSeed` checks each destination with `destinationInside` before writing. `copyDereferenced` resolves symlinks itself because Node 24 `cpSync` ignores `dereference` for nested symlinks, and it rejects symlink cycles with `ConfigError`. `readonly: true` sets `0555` on copied directories and `0444` on copied files, skipping symlinks and leaving source files untouched. `resolveSeedEnv` replaces every `${VAR}` with an own-property value from the host environment and throws `ConfigError` when the variable is unset.

<a id="cli-error-boundaries"></a>
## CLI error boundaries

`errors.ts` defines `PlaygroundError` with `code`, `exitCode` and optional `data` fields, the first two fixed by its subclasses. `config.ts` and `seed.ts` raise `ConfigError`, `scenario.ts` raises `ScenarioError`, both with `CONFIG` and exit 1. Missing options, unknown targets, disallowed scenarios, existing workers, a `slug` owned by another config file, held locks and bad `stop`/`clean` flag combinations raise `UsageError` with `USAGE` and exit 1. Image and container failures raise `EnvironmentError` with `ENVIRONMENT` and exit 2. Container startup and readiness failures raise `StartFailedError` with `START_FAILED` and exit 2.

`cli.ts` wraps every action in `runSafely`, which sends `PlaygroundError` instances through their own `code` and `exitCode` and maps any other exception to `INTERNAL` with exit 1 and a stack trace on stderr. With `--json`, failures print one `{ ok: false, command, error: { code, message } }` line on stdout, plus a `data` field when `PlaygroundError.data` is defined; without it, `<command>: <message>` goes to stderr. `main` catches `CommanderError`: running with no arguments prints help to stderr and exits 1, `--help` and `--version` print plain text and exit 0 (including after a subcommand with `--json`), and unknown options such as root-level `--json` become `UsageError` reported on stdout as `USAGE` JSON.

`stop` loads the config before it rejects `--target` together with `--all` as `UsageError`. `stop --all` scans only direct subdirectories under `workers/`, continues after individual failures, and throws the first failure wrapped as a `PlaygroundError` carrying `data: { stopped }`. `clean` requires exactly one of `--archived` and `--stopped` and raises `UsageError` when neither or both are passed; success returns a sorted list of absolute paths.

<a id="image-and-runtime"></a>
## Image and runtime environment

`dshVersion()` runs `--version` on `DSH_BIN` or `dsh` on the host and takes the first output line; failure raises `EnvironmentError`. `imageTag` formats `<CLI_BIN_NAME>:<host-dsh-version>-<arch>`, which is `dsh-web-profile-playground:<host-dsh-version>-<arch>` for this package, with `x64` mapped to `amd64` and `arm64` mapped to `arm64`; other architectures throw. `buildImage(containerCommand, options)` passes `--build-arg DSH_VERSION=<version> -t <tag>` and resolves the `../docker` context from `import.meta.url`, so both `src/` and the bundled `dist/` chunk find it. It waits `DEFAULT_IMAGE_BUILD_TIMEOUT_SECONDS` (1800 seconds) unless `options.timeoutSeconds` overrides it, and forwards `options.onOutput` to `runCommand`, so output streams while the full output stays buffered in the result. A failed build raises `EnvironmentError` with `image build failed with status <status>: ...`; a build that reaches the limit raises one whose message starts `image build timed out after <seconds>s: `. `image build` parses `--timeout <seconds>` at the CLI boundary as an integer in 1..86400 before it reads config or starts the build, then writes every output chunk to stderr, which keeps stdout to the single JSON line under `--json`. `imageProblems` checks the image in order with `image inspect`, `run --rm --entrypoint dsh <tag> --version` against the host version, and `run --rm --entrypoint pnpm <tag> --version`.

`doctor` checks Node against `NODE_ENGINE_RANGE`, the container CLI version, host `dshVersion()` and `imageProblems`; it skips the image check when the container CLI or host `dsh` check fails. When a config file is found or loaded, `doctor` adds the `config` check: it loads every matched scenario, calls `validateTargetSeed(config, target, null)` for each target, and then `validateTargetSeed(config, target, scenario)` for each scenario on every allowed target, without starting containers or writing the working directory. Without a config file, `doctor` and `image build` use `["docker"]`.

`docker/Dockerfile` builds on `node:24-slim`, takes `DSH_VERSION` and `PNPM_VERSION` (default `12.15.0`) build arguments, installs `pnpm` and `@deepseek-ai/dsh` globally with npm, copies `entrypoint.sh` to `/usr/local/bin/dsh-web-entrypoint` and sets it as `ENTRYPOINT`. The entrypoint fills defaults for `DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR` and `DSH_PORT`, resolves the bind host from `DSH_HOST` or the first IP address `hostname -I` prints, and execs `dsh web --port "$DSH_PORT" --host "$host" --no-open "$@"`; the trailing `"$@"` forwards arguments appended after the image name by `docker run` straight to `dsh web`.

`containerSpec` translates a worker into a Docker-compatible spec: the fixed mounts, the default workspace as `workdir`, user `<uid>:<gid>` on Linux, core variables `DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR` and `DSH_PORT`, plus `publishHost`, `bindHost` and `webArgs` after the image name. Entries in `seed.env` with core names are dropped. In `bridge` mode the container port is 8080 and `dockerRunArgs` publishes `<publishHost>:<hostPort>:8080` with `--add-host host.docker.internal:host-gateway`; in `host` mode the container binds `hostPort` with `--network host` and sets `DSH_HOST` to `bindHost`. `dockerRunArgs` also emits the read-only root filesystem, `--init`, a 512 MiB `/tmp` tmpfs, `--cap-drop ALL`, `no-new-privileges`, mounts and environment variables, and appends `webArgs` after the image name.

`runtime.publicHost` defaults to `127.0.0.1`. When `isLoopbackHost(publicHost)` holds, `bridge` publishes `127.0.0.1:<hostPort>:8080`, `host` mode uses `DSH_HOST=127.0.0.1`, and no Web arguments are appended. When `publicHost` is non-loopback, `bridge` publishes `publicHost:<hostPort>:8080` binding only that interface; `host` mode sets `DSH_HOST` to `publicHost`; and both modes append `--public-url http://<publicHost>:<hostPort>/ --trusted-host <publicHost>` after the image name, forwarded to `dsh web` by the entrypoint's `"$@"`. `normalizeDshUrl` rewrites the reported URL host with `publicHost`, and `waitForHttpReady` and `findFreePort` work against `publicHost` as well. The setup container passes no `webArgs` and no `bindHost`, keeping the `sh -c` entrypoint.

`config.ts` validates `publicHost` as a bare hostname or IPv4 literal without scheme, port, path, whitespace or `@`.
