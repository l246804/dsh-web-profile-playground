# Architecture

<p>English · <a href="./architecture.zh.md">中文</a></p>

This package prepares isolated DSH `web` profile workers for plugin verification. Recorded design decisions live in [the ADRs directory](./adr/). Glossary terms are defined in [the glossary](../GLOSSARY.md).

The repository is a single Vite+ package. `src/` holds the implementation, `tests/` the tests, and the repository root the configuration (`package.json`, `vite.config.ts`, `tsconfig.json`, `bump.config.ts`). `src/index.ts` is the library entry point; `src/cli.ts` is the `dsh-web-profile-playground` bin (alias `dsh-wpp`). Runnable examples live in the [examples](../examples/README.md) directory.

The CLI command list, flags, JSON envelope, exit codes, `data` fields and configuration field rules are documented in one place: the [CLI contract](../README.md#cli-contract) and [configuration](../README.md#configuration) chapters of the root README. This document describes internal boundaries and runtime mechanics.

## Modules

`Depends on` lists internal `src/` modules imported by each module. External packages (`commander`, `c12`, `zod`, `tinyglobby`, `semver`, `execa`, Node built-ins) are noted in the responsibility column.

| Module | Files | Responsibility | Depends on |
| --- | --- | --- | --- |
| cli | src/cli.ts | Commands defined with `commander` (`doctor`, `image build`, `skill`, `list`, `prepare`, `stop`) using `.exitOverride()` and `configureOutput` so `--json` handles argument errors without framework exits. Non-`PlaygroundError` exceptions map to `INTERNAL` (exit 1) with stack traces on stderr. Also runs the `doctor` environment checks. | config, container, errors, image, package-meta, prepare, scenario, skill, worker |
| index | src/index.ts | Public library exports and their types. | config, container, errors, image, package-meta, prepare, scenario, seed, skill, worker |
| config | src/config.ts | `c12` load (optional when `optional: true`, required when `configFile` is given), `.env` loading beside the config file, and strict zod schema for `PlaygroundConfig` (`runtime`, `targets`, `scenarios`). `defineConfig()` for typing. | container, errors, seed |
| scenario | src/scenario.ts | `Scenario` schema (`id`, `steps`, `rubric`, `targets` plus Seed fields), `defineScenario()`, `tinyglobby` glob matching relative to `configDir` (supports `!` exclusions), target-name checks, duplicate `id` checks, load all or one scenario by id. | config (type-only), errors, seed |
| seed | src/seed.ts | Seed schemas (`SeedFields` with `profile`, `workspace`, `dshHome`, `home`, `profileHome`, `env`, `mounts`), path normalization (canonical POSIX relative paths, forbidden files, file/directory overlap), mount target and deduplication rules, `mergeSeeds` (cross-target/scenario conflicts), `patchLayersFor`, `CORE_PATCH`, `resolveSeedEnv`. | container, errors |
| container | src/container.ts | `CONTAINER_LAYOUT`, `DEFAULT_CONTAINER_COMMAND`, `containerSpec` to Docker-compatible spec and `dockerRunArgs`, `runCommand` (async `execa` with `timeout` + `killSignal: "SIGKILL"` so timeouts always return `ok: false` even if a child traps `SIGTERM`, plus a 32 MiB buffer cap). | none |
| image | src/image.ts | Host `dsh` binary lookup (`DSH_BIN`), `dsh --version` probe, image tag and Docker context, image existence/version/pnpm checks (`imageProblems`), image build (`buildImage`). | container, errors, package-meta |
| worker | src/worker.ts | `WorkerPaths`, `workerKey` hash, atomic `state.json` read/write (`state.json` errors become `ConfigError`), `listWorkerStates`, per-worker SQLite lock, state transitions and helpers (`startWorker`, `markRunning`, `markFailed`, `markStopped`). | container, errors |
| prepare | src/prepare.ts | Up-front run-plan validation (target/scenario applicability, `mergeSeeds`, `resolveSeedEnv`, asset/package/mount source existence, image check) before stopping or modifying existing workers or directories (the image check itself runs one-shot `--rm` probes); file seeding (`seedWorkspace` plus `profileHome` in `seedProfile`), `seedProfile` one-shot setup container, start/stop worker, readiness polling, startup warning extraction (`extractStartupWarnings`), `archiveWorkerDir`. | config, container, errors, image, scenario, seed, worker |
| skill | src/skill.ts | Absolute path of the bundled `SKILL.md` (or `SKILL.zh.md` when given `"zh"`) returned by `skillFilePath()` for the `skill` CLI command. | none |
| package-meta | src/package-meta.ts | Reads `package.json` beside `src/` or `dist/` for `PACKAGE_NAME`, `PACKAGE_VERSION`, `PACKAGE_DESCRIPTION`, `CLI_BIN_NAME` and `NODE_ENGINE_RANGE` (`satisfiesNodeEngine` via `semver`). | none |
| errors | src/errors.ts | `PlaygroundError` and exit-code subclasses: `UsageError` (`USAGE`, 1), `ConfigError` (`CONFIG`, 1), `ScenarioError` (`CONFIG`, 1), `EnvironmentError` (`ENVIRONMENT`, 2), `StartFailedError` (`START_FAILED`, 2). | none |

## Seed data flow

A target is a Seed. A scenario is `{ id, steps, rubric, targets? }` plus the same optional Seed fields. `prepareWorker` builds and validates the entire run plan first, and only after that succeeds stops or archives anything:

```text
loadPlaygroundConfig (zod strict schema + seed path rules)
  + loadScenarioById (zod strict scenario schema)
  -> buildRunPlan (target known? scenario allowed on target? mergeSeeds, resolveSeedEnv,
                   package/asset/mount sources exist? imageProblems empty?)
  -> acquireLock (SQLite lock file beside worker dir)
  -> stopContainer (stops and removes existing container with this key's name, if any)
  -> if --reset: archiveWorkerDir (rename to archive/<key>-<timestamp>-<pid>; EXDEV -> copy + remove)
  -> startWorker (create directories, write state.json as `preparing`)
  -> seedWorkspace (workspace, home and dshHome files and assets)
  -> seedProfile (stage tarballs, run one-shot setup container, write patch layers, then profileHome files)
  -> startContainer (docker run --detach, poll logs for `dsh web:` URL, poll URL over HTTP)
  -> markRunning (write state.json with `running` and `url`)
```

If preparation fails after `startWorker`, the directory stays on disk with status `failed` and `error` message, and a running worker container from this attempt is removed. If an existing `state.json` cannot be parsed, `readWorkerState` throws `ConfigError` before stopping containers or modifying the existing worker directory (though plan validation and lock acquisition have already run, and `stateDir` plus `<key>.lock` may already exist); the message instructs the user to move or remove `<stateDir>/<key>` manually first. `stop` loads config before checking the `--target`/`--all` combination. `prepare` checks the `--port` range right after loading config, before it loads the scenario and builds the run plan. A held per-worker lock raises `UsageError` (`USAGE`, exit 1) naming the target and scenario. `stop --all` only considers subdirectories that contain `state.json` (skipping `archive/` and unrelated folders), continues stopping remaining candidates after individual failures, and finally throws the first failure.

- `profile.packages` concatenates and deduplicates. `profile.patch` keeps one row per `id`: a scenario row with the same `id` replaces the target row in place; rows without an `id` (such as `insert` lists) append in order.
- Four roots share `{ files, assets }`: `workspace`, `dshHome` (`$DSH_HOME`), `home` (OS `HOME`) and `profileHome` (`$DSH_HOME/profiles/web`). Destination keys are normalized (`posix.normalize` on `/`-separated paths) so `./a` and `a` collide. Conflicting paths (including file/directory prefix overlaps) and forbidden files throw `ConfigError`.
- `mounts` from both sides combine; duplicate `target` values anywhere and non-top-level or reserved `/dsh/...` targets are rejected.
- `MergedSeed.profile.patch` holds only the user's patch rows. `patchLayersFor(userPatch)` returns the two patch arrays without writing files: user rows for `profileHome/cordis.patch.yml`, and `CORE_PATCH` (`hmr` and `client-hmr` disabled, `workspace-controller.documentsDirectory` set to `/dsh/documents`) minus rows whose `id` the user overrides for `dshHome/cordis.patch.yml`. `seedProfile` writes them to disk, creating `profileHome/cordis.patch.yml` only when it has at least one row.

`seedWorkspace` copies files and assets into `workspace`, `home` and `dshHome`. `seedProfile` copies each `profile.packages` tarball into `<dshHome>/.playground-packages/` (named `<basename>-<sha256-12>.tgz` so identical tarballs deduplicate and changed tarballs get a fresh path), then runs `dsh plugin --profile web install` and `dsh plugin --profile web add <container-path>` in a one-shot container of the worker image with the worker's mounts and host UID/GID. The setup container also receives the resolved `seed.env` and extra `mounts` (so custom registries or certs apply during install) and has `--publish` flags stripped because it serves no HTTP port. It then writes the two patch layers and seeds `profileHome` files and assets.

Asset copying (`copyDereferenced`) resolves symlinks explicitly rather than relying on `fs.cpSync` `dereference`, because Node 24 does not dereference nested symlinks inside directories. `readonly: true` sets directories to `0555` and files to `0444` on the copied worker files only, never on source files. On `--reset`, `archiveWorkerDir` renames `<stateDir>/<key>` into `<stateDir>/archive/<key>-<timestamp>-<pid>/` (renames are atomic on the same filesystem). Only a cross-device `EXDEV` error triggers a copy-then-remove fallback, which restores directory write bits before removing the old tree.

`resolveSeedEnv` replaces every `${VAR}` (`[A-Za-z_][A-Za-z0-9_]*`) in `seed.env` with the host environment value (own-property lookup); a missing variable is a `ConfigError`. Reserved container variable names (`DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR`, `DSH_PORT`, and `DSH_HOST`) are always stripped from `extraEnv` without error and set by the playground itself. `DSH_HOST` is set to `127.0.0.1` only in `host` network mode.

## Worker disk layout

```text
<stateDir>/
  <key>.lock                  SQLite per-worker lock file
  <key>/
    state.json
    web.log                   Combined container stdout/stderr ordered by log timestamps
    dsh-home/                 ($DSH_HOME)
      profiles/
        web/                  ($DSH_HOME/profiles/web, i.e. profileHome)
      cordis.patch.yml        (home-level isolation layer)
      sessions/               (if the DSH build persists sessions here; storages/ in 0.4.x)
      storages/
      .playground-packages/   (staged tarballs)
    home/                     ($HOME, OS home)
    documents/                (/dsh/documents)
      deepseek-harness/
        default-workspace/    (default workspace)
    tmp/                      ($TMPDIR, /dsh/tmp)
    xdg-runtime/              ($XDG_RUNTIME_DIR, /dsh/runtime, mode 0700)
  archive/
    <key>-<timestamp>-<pid>/
```

`key` is the first 12 hex characters of the sha256 of `resolve(configFile)`, a NUL byte (`\0`), `target`, `\0`, and `scenarioId` (empty string `""` for a manual preview, never the literal string `"preview"`). Fixed container mounts are `documents` at `/dsh/documents`, `dsh-home` at `/dsh/dsh-home`, `home` at `/dsh/home`, `tmp` at `/dsh/tmp` and `xdg-runtime` at `/dsh/runtime`. `profileHome` lives inside `dsh-home`, so it needs no separate mount. `stateDir` defaults to `.dsh-playground` beside the config file.

With `networkMode: "bridge"`, the container binds its bridge address on `CONTAINER_PORT` (8080), Docker publishes it as `127.0.0.1:<hostPort>:8080`, and `--add-host host.docker.internal:host-gateway` is added. With `networkMode: "host"`, `--network host` is used and `DSH_PORT`/`DSH_HOST` bind `hostPort` on `127.0.0.1`. On Linux the container runs as `--user <uid>:<gid>` of the host process.

## Image and lifecycle

`dsh-web-profile-playground image build` builds the image from `docker/` (resolved relative to `image.ts` or its bundled chunk) with tag `dsh-web-profile-playground:<host-dsh-version>-<arch>` (`amd64` for `x64`, `arm64` for `arm64`) and build arg `DSH_VERSION`. The base image is `node:24-slim`; the Dockerfile installs `pnpm` (`PNPM_VERSION` arg, default `12.15.0`) and `@deepseek-ai/dsh` globally with npm, copies `docker/entrypoint.sh` to `/usr/local/bin/dsh-web-entrypoint` and sets it as `ENTRYPOINT`.

`entrypoint.sh` exports `DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR`, `DSH_PORT`, resolves the bind host as `DSH_HOST` or the first non-loopback IP from `hostname -I`, and `exec`s `dsh web --port "$DSH_PORT" --host "$host" --no-open "$@"`.

The worker state machine (`ALLOWED_TRANSITIONS` in `src/worker.ts`) is:

- `startWorker` writes a new `preparing` record (allowed only when no `state.json` and no worker directory exist).
- `preparing -> running` (`markRunning`, sets `url`) and `preparing -> failed` (`markFailed`, sets `error`).
- `preparing -> stopped`, `running -> stopped` and `failed -> stopped` (`markStopped`; `stop` is idempotent on an already-stopped worker and stops/removes the container for any non-`stopped` state).
- `stopped` has no outgoing transitions: rebuilding an existing worker always goes through `prepare --reset`, which archives the old directory first.

During `prepare` and `prepare --reset`, the CLI listens for `SIGINT` and `SIGTERM` (until the attempt finishes): on signal it stops/removes the worker container, marks `state.json` `failed` if still writable, releases the lock and exits (130 for `SIGINT`, 143 for `SIGTERM`).

`prepare` polls `docker logs --timestamps` for a `dsh web: http://...` line and then fetches the rewritten loopback URL until any HTTP response arrives, up to 120 seconds by default. Startup warning extraction (`extractStartupWarnings`) picks non-indented lines starting with `dsh: warning:` plus plugin-entry outcome lines of the form `<id> (<package>): failed...` / `Error...` / `pending...`. Container mount paths in logs and CLI output belong to the container, not the host: use `data.dshHome`, `data.home` and `data.workspace` for host-side file access.
