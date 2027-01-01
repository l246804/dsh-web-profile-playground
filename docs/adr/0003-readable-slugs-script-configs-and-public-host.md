# 0003 Readable worker slugs, script-only configs, and controllable public host

<p>English · <a href="./0003-readable-slugs-script-configs-and-public-host.zh.md">中文</a></p>

## Status

Accepted, 2026-12-30. Supersedes the hash-key and archive-path format in decision 3 of [ADR 0001](./0001-shared-seed-and-patch-layers.md). This version does not read or migrate the previous on-disk state layout. Part of decision 5 (the `prepare --json` field list) is superseded by [ADR 0004](./0004-reuse-running-manual-worker.md).

## Context

The first real-world onboarding exposed several connected problems:

1. Worker directories were named after a 12-character hash of the config file path, target, and scenario, and sat next to `archive/` and sibling `.lock` files. You could not tell which target a directory belonged to without opening `state.json`, and plain-text `list` output did not print the target. Archived `state.json` files kept `status: "running"` with stale URLs, and archives grew forever.
2. `seedProfile` wrote `cordis.patch.yml` with `JSON.stringify`, producing a flow sequence. JSON is valid YAML, but DSH tools and users read and write block YAML sequences (`- id: ...`), and tools that append block items as text produced invalid YAML after a closing `]`.
3. `loadPlaygroundConfig` delegated extension handling to `c12`, which accepted 12 extensions and enabled `extends`. README and SKILL documents claimed support for static data configs. Static configs cannot import shared values or branch on environment variables, and the quick-start template bundled `clean: {}` and a `hello` scenario into first-time setup.
4. `normalizeDshUrl` hardcoded `127.0.0.1` and Docker published only on `127.0.0.1`, so a browser on another machine could not open `data.url`. DSH `web` rejects wildcard `--host 0.0.0.0`, and `/api` enforces a Host/Origin trust fence, so changing the publish address alone breaks API calls with 403.

## Decision

1. Replace hash keys with readable worker slugs and separate workers, locks, and archives on disk. `state.json` carries no version field and is validated only against the current shape:
   - `workerSlug(target, scenarioId)` forms the candidate `target` when `scenarioId` is `null`, or `${target}--${scenarioId}` otherwise. When the candidate contains only `[a-zA-Z0-9_.-]`, starts with a letter or digit, is at most 80 characters long, and neither `target` nor `scenarioId` contains `--`, that candidate is the `slug`. Otherwise non-safe characters collapse to `-`, leading non-alphanumeric characters are stripped, the result is truncated, and `-` plus the first 8 hex characters of `sha256(target + "\0" + (scenarioId ?? ""))` is appended so slugs stay deterministic and collision-free.
   - Disk layout: `<stateDir>/workers/<slug>/` holds worker files, `<stateDir>/.locks/<slug>.lock` holds the SQLite lock, and `<stateDir>/archive/<slug>/<timestamp>/` holds archives. `list` and `stop --all` scan only direct child directories of `workers/`.
   - `WorkerState` holds `slug`, `configFile`, `target`, `scenario`, `status`, `containerName`, `createdAt`, `updatedAt`, plus optional `url`, `error`, and `archivedAt`. `containerName` is `dsh-playground-<slug>`. `state.json` has no format version and no migration or backward-compatibility path; when its shape changes, users clean or rebuild workers instead of migrating them.
   - When two configs share a `stateDir` and produce the same `slug` from different `configFile` paths, `prepare` throws `USAGE` naming the config file that owns the directory and asks the caller to use a different `stateDir`.
   - `archiveWorkerDir` writes `status: "stopped"` and `archivedAt` into the archived copy's `state.json` before moving it to `archive/<slug>/<timestamp>/`.
   - `stopWorker(config, target, scenarioId?)` takes the same target/scenario identity as `prepareWorker`: omitting `--scenario` affects only that target's scenario-less worker.
   - A new `clean` subcommand requires exactly one of `--archived` (delete all archive directories) or `--stopped` (remove worker directories whose state is `stopped` or `failed`, keeping lock files and never touching `running` or `preparing` workers or corrupted `state.json` files). `clean` returns `{ removed: string[] }`.
2. Config and scenario files are script modules only (`.js`, `.mjs`, `.cjs`, `.ts`, `.mts`, `.cts`):
   - `src/config.ts` defines and exports one `SCRIPT_EXTENSIONS` list. `loadPlaygroundConfig` passes it to `c12` to restrict loadable extensions, disables `extends` (`extend: false`), and checks the resolved config file extension. Non-script config files throw `ConfigError`.
   - `scenarios` matches whose extension is not in `SCRIPT_EXTENSIONS` throw `ScenarioError`.
   - Seed fields and environment variable substitution stay unchanged, but docs show script expressions for optional credentials (such as `...(process.env.DEEPSEEK_API_KEY ? { env: { DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY } } : {})`) instead of mandatory `${DEEPSEEK_API_KEY}` strings.
3. Serialize `cordis.patch.yml` with `yaml`'s `stringify` as a standard block YAML sequence (`[]\n` for an empty array) instead of `JSON.stringify`.
4. Add `runtime.publicHost` for direct LAN access, defaulting to `"127.0.0.1"`:
   - `publicHost` is the hostname or local interface IP that browsers use. The default `127.0.0.1` keeps today's behavior: bridge publishes on `127.0.0.1` and the container entrypoint picks the container's default bind address.
   - For a non-loopback `publicHost` (such as the host's LAN IPv4 address), bridge mode publishes `publicHost:<hostPort>:8080` (binding only that interface, never all interfaces) and host mode sets the in-container `DSH_HOST` bind address to `publicHost` (in-container port `hostPort`). In both modes, `docker run` appends `--public-url http://<publicHost>:<hostPort>/ --trusted-host <publicHost>` after the image name, and the existing `entrypoint.sh` forwards `"$@"` to `dsh web`. This satisfies DSH's Host/Origin trust fence and advertised URL together without rebuilding the image. `prepare` passes the final `hostPort` into `--public-url` and uses the `dsh web` URL from container logs directly (already the advertised `publicHost` URL). `runSetupContainer` keeps overriding the entrypoint with `sh -c` and never passes the Web CLI flags. Free-port probing listens on `publicHost`.
5. Command and check contracts:
   - `prepare --json` returns `slug`, `target`, `scenario`, `url`, `home`, `dshHome`, `profileHome`, `workspace`, `documents`, `stateFile`, `scenarioFile`, `warnings`, and optional `archiveDir` in `data` (no `key`).
   - `list --json` returns each entry in `workers` as a `WorkerState` plus `paths` (containing `slug`, `lockFile`, and all existing path fields).
   - `PlaygroundError` accepts optional `data`, and `reportFailure` includes `data` in `--json` failures when present. When `stop --all` hits individual failures, it keeps stopping the remaining workers and finally throws an error carrying `data: { stopped }` for the workers it stopped.
   - When `doctor` loads a config file, it adds a `config` check that loads all matched scenarios and statically validates every target seed's package paths, asset paths, mount source paths, and `${VAR}` environment references without starting containers or writing directories. If `config` fails and every other check passes, `doctor` exits 1 with `CONFIG` and `data.checks`; failures of the other checks keep `ENVIRONMENT` and exit code 2.

## Consequences

- The target and scenario of any worker are visible directly from the directory name, `docker ps`, and `dsh-wpp list` without reading each `state.json`.
- Lock files and archives never mix with active worker directories, archived records never claim a worker is running, and `clean` provides an explicit way to reclaim disk space.
- Configs must be script modules and can use imports, constants, and conditional expressions; static JSON/YAML configs and `extends` are gone.
- `cordis.patch.yml` uses block YAML like DSH's own profile patch files, which is easier to read and safer for block-oriented patch writers.
- Setting `runtime.publicHost` to the machine's LAN IP lets browsers on other machines open `data.url` directly and pass API authentication, while the default stays bound to `127.0.0.1`.
- Old `<stateDir>/<key>` directories are neither read nor removed automatically; containers left over from before the upgrade must be removed manually (`docker rm -f`, see the root README FAQ).
