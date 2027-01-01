import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { stringify } from "yaml";

import type { ResolvedPlaygroundConfig } from "./config.ts";
import {
  CONTAINER_LAYOUT,
  containerName,
  containerSpec,
  dockerRunArgs,
  isLoopbackHost,
  runCommand,
  WORKER_PROFILE_NAME,
  type ContainerMount,
} from "./container.ts";
import { ConfigError, EnvironmentError, StartFailedError, UsageError } from "./errors.ts";
import { dshVersion, imageProblems, imageTag } from "./image.ts";
import type { LoadedScenario } from "./scenario.ts";
import {
  mergeSeeds,
  patchLayersFor,
  resolveSeedEnv,
  type MergedSeed,
  type NormalizedFileSeed,
} from "./seed.ts";
import {
  acquireLock,
  listArchivedWorkers,
  listWorkerSlugs,
  markArchived,
  markFailed,
  markRunning,
  markStopped,
  readWorkerState,
  startWorker,
  workerPaths,
  workerSlug,
  type WorkerPaths,
  type WorkerState,
} from "./worker.ts";

export interface PreparedWorker {
  state: WorkerState;
  paths: WorkerPaths;
  url: string;
  scenarioFile: string | null;
  /** Non-fatal warnings printed by DSH at startup, such as a plugin failing to activate. */
  warnings: string[];
  /** Where the previous worker directory was archived, only when this run archived one. */
  archiveDir?: string;
  /** True only when an already running worker was returned instead of starting a new one. */
  reused?: boolean;
}

export interface PrepareWorkerOptions {
  config: ResolvedPlaygroundConfig;
  target: string;
  scenario?: LoadedScenario | null;
  reset?: boolean;
  reuse?: boolean;
  timeoutMs?: number;
  hostPort?: number;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const REUSE_READY_TIMEOUT_MS = 5000;
const RESET_OVER_REUSE_WARNING = "--reset takes precedence over --reuse";
/** Timeout for a container CLI call that returns without waiting for the worker URL. */
const COMMAND_TIMEOUT_MS = 120_000;
const SETUP_TIMEOUT_MS = 300_000;
const POLL_MS = 250;

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

/** A pre-validated run plan. Once built, the start phase trusts its values and never re-checks config. */
interface PreparedRunPlan {
  seed: MergedSeed;
  image: string;
  env: Record<string, string>;
  mounts: ContainerMount[];
}

/** One target seed that passed every static check, with its resolved host environment. */
export interface ValidatedSeed {
  seed: MergedSeed;
  env: Record<string, string>;
  mounts: ContainerMount[];
}

/**
 * Static validation of one target seed, optionally merged with a scenario: the target
 * exists and applies, seed conflicts surface, every `${VAR}` resolves, and every
 * package, asset and mount source exists on disk. Shared by `prepare` and `doctor`.
 */
export function validateTargetSeed(
  config: ResolvedPlaygroundConfig,
  target: string,
  scenario: LoadedScenario | null = null,
): ValidatedSeed {
  const targetSeed = config.targets[target];
  if (!Object.hasOwn(config.targets, target) || targetSeed === undefined) {
    throw new UsageError(
      `unknown target "${target}"; targets: ${Object.keys(config.targets).join(", ")}`,
    );
  }
  if (scenario?.targets && !scenario.targets.includes(target)) {
    throw new UsageError(`scenario ${scenario.id} does not apply to target ${target}`);
  }
  const seed = mergeSeeds(targetSeed, scenario ?? undefined);
  const env = resolveSeedEnv(seed.env);

  for (const packagePath of seed.profile.packages) {
    const full = resolve(config.configDir, packagePath);
    if (!existsSync(full) || !lstatSync(full).isFile()) {
      throw new ConfigError(`profile package does not exist: ${packagePath}`);
    }
  }
  for (const root of [seed.workspace, seed.dshHome, seed.home, seed.profileHome]) {
    for (const asset of Object.values(root.assets)) {
      const source = typeof asset === "string" ? asset : asset.source;
      resolveExistingSource(config.configDir, source, "seed asset");
    }
  }
  const mounts: ContainerMount[] = seed.mounts.map((mount) => ({
    source: resolveExistingSource(config.configDir, mount.source, "mount source"),
    target: mount.target,
    readonly: mount.readonly ?? true,
  }));
  return { seed, env, mounts };
}

/** Validate and resolve every config-derived input before stopping containers or moving directories. */
async function buildRunPlan(
  config: ResolvedPlaygroundConfig,
  target: string,
  scenario: LoadedScenario | null,
): Promise<PreparedRunPlan> {
  const { seed, env, mounts } = validateTargetSeed(config, target, scenario);

  const version = await dshVersion();
  const problems = await imageProblems(config.runtime.containerCommand, version);
  if (problems.length > 0) throw new EnvironmentError(problems.join("; "));

  return { seed, image: imageTag(version), env, mounts };
}

/** Prefix check applied at file-write time as filesystem safety, not config re-validation. */
function destinationInside(root: string, relativePath: string): string {
  const full = resolve(root, relativePath);
  const rel = relative(root, full);
  if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new ConfigError(`path escapes its root: ${relativePath}`);
  }
  return full;
}

/** Resolve an asset or mount source relative to configDir, refusing broad system roots. */
function resolveSourcePath(configDir: string, source: string): string {
  if (isAbsolute(source)) {
    throw new ConfigError(`asset or mount source must be relative: ${source}`);
  }
  const full = resolve(configDir, source);
  if (full === "/" || full === configDir) {
    throw new ConfigError(`source is too broad to seed or mount: ${source}`);
  }
  return full;
}

function resolveExistingSource(configDir: string, source: string, kind: string): string {
  const full = resolveSourcePath(configDir, source);
  if (!existsSync(full)) throw new ConfigError(`${kind} does not exist: ${source}`);
  return full;
}

function makeReadOnly(target: string): void {
  const stats = lstatSync(target);
  if (stats.isSymbolicLink()) return;
  if (!stats.isDirectory()) {
    chmodSync(target, 0o444);
    return;
  }
  for (const entry of readdirSync(target, { recursive: true })) {
    const path = join(target, String(entry));
    const entryStat = lstatSync(path);
    if (entryStat.isSymbolicLink()) continue;
    chmodSync(path, entryStat.isDirectory() ? 0o555 : 0o444);
  }
  chmodSync(target, 0o555);
}

function makeTreeWritable(target: string): void {
  if (!existsSync(target)) return;
  const stats = lstatSync(target);
  if (stats.isSymbolicLink()) return;
  chmodSync(target, stats.isDirectory() ? 0o755 : 0o644);
  if (!stats.isDirectory()) return;
  for (const entry of readdirSync(target)) {
    makeTreeWritable(join(target, entry));
  }
}

/**
 * Copy a file or directory tree with symlinks dereferenced to real content on every
 * supported Node version (Node 24's cpSync ignores dereference for nested symlinks).
 */
function copyDereferenced(source: string, target: string, seen = new Set<string>()): void {
  const real = realpathSync(source);
  if (seen.has(real)) throw new ConfigError(`symlink cycle in source: ${source}`);
  const nextSeen = new Set(seen).add(real);
  const stat = lstatSync(real);
  if (stat.isDirectory()) {
    mkdirSync(target, { recursive: true });
    for (const entry of readdirSync(real)) {
      copyDereferenced(join(real, entry), join(target, entry), nextSeen);
    }
    return;
  }
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(real, target);
}

function applyFileSeed(configDir: string, seed: NormalizedFileSeed, root: string): void {
  for (const [name, content] of Object.entries(seed.files)) {
    const target = destinationInside(root, name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, "utf8");
  }
  for (const [name, asset] of Object.entries(seed.assets)) {
    const spec = typeof asset === "string" ? { source: asset } : asset;
    const target = destinationInside(root, name);
    const source = resolveSourcePath(configDir, spec.source);
    mkdirSync(dirname(target), { recursive: true });
    copyDereferenced(source, target);
    if (spec.readonly === true) makeReadOnly(target);
  }
}

/**
 * Seed workspace, OS home (home) and DSH data home (dshHome) before setup.
 * profileHome is seeded after profile initialization so setup does not wipe files.
 */
export function seedWorkspace(
  config: ResolvedPlaygroundConfig,
  seed: MergedSeed,
  paths: WorkerPaths,
): void {
  applyFileSeed(config.configDir, seed.workspace, paths.workspace);
  applyFileSeed(config.configDir, seed.home, paths.home);
  applyFileSeed(config.configDir, seed.dshHome, paths.dshHome);
}

/**
 * Initialize the worker's web profile and install its tarballs inside a one-shot container
 * of the worker image. Installing on the host would write host pnpm store paths and tarball
 * paths into the profile, which break when the worker later runs `dsh plugin` in Docker.
 * Then write the two patch layers: isolation baseline in DSH_HOME, user rows in the profile.
 */
export interface SeedProfileContext {
  image: string;
  env: Record<string, string>;
  mounts: ContainerMount[];
}

export async function seedProfile(
  config: ResolvedPlaygroundConfig,
  seed: MergedSeed,
  paths: WorkerPaths,
  context: SeedProfileContext,
): Promise<void> {
  const profilePatchFile = join(paths.profileHome, "cordis.patch.yml");
  const packageStoreDir = join(paths.dshHome, ".playground-packages");
  const containerPackagePaths: string[] = [];
  for (const packagePath of seed.profile.packages) {
    const resolved = resolve(config.configDir, packagePath);
    const hash = createHash("sha256").update(readFileSync(resolved)).digest("hex");
    mkdirSync(packageStoreDir, { recursive: true });
    const stagedName = `${basename(packagePath, ".tgz")}-${hash.slice(0, 12)}.tgz`;
    copyFileSync(resolved, join(packageStoreDir, stagedName));
    containerPackagePaths.push(`${CONTAINER_LAYOUT.dshHome}/.playground-packages/${stagedName}`);
  }

  const commands = [
    `dsh plugin --profile ${WORKER_PROFILE_NAME} install`,
    ...containerPackagePaths.map(
      (target) => `dsh plugin --profile ${WORKER_PROFILE_NAME} add ${shellQuote(target)}`,
    ),
  ];
  await runSetupContainer(config, paths, context, commands.join(" && "));

  const layers = patchLayersFor(seed.profile.patch);
  if (layers.profile.length > 0) {
    mkdirSync(dirname(profilePatchFile), { recursive: true });
    writeFileSync(profilePatchFile, stringify(layers.profile, { lineWidth: 0 }), "utf8");
  }

  writeFileSync(
    join(paths.dshHome, "cordis.patch.yml"),
    stringify(layers.dshHome, { lineWidth: 0 }),
    "utf8",
  );
  applyFileSeed(config.configDir, seed.profileHome, paths.profileHome);
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/** Run profile setup commands in a container with the worker's mounts and user. */
async function runSetupContainer(
  config: ResolvedPlaygroundConfig,
  paths: WorkerPaths,
  context: SeedProfileContext,
  script: string,
): Promise<void> {
  const name = `${containerName(paths.slug)}-setup`;
  const spec = containerSpec({
    slug: paths.slug,
    image: context.image,
    paths,
    networkMode: config.runtime.networkMode,
    hostPort: 0,
    extraMounts: context.mounts,
    extraEnv: context.env,
  });
  const args = dockerRunArgs({ ...spec, name }).filter((arg, index, all) => {
    if (arg === "--detach") return false;
    // A one-shot setup container does not serve HTTP and must not publish host ports.
    if (arg === "--publish") return false;
    return !(all[index - 1] === "--publish");
  });
  const imageIndex = args.lastIndexOf(spec.image);
  args.splice(imageIndex, 1, "--entrypoint", "sh", spec.image, "-c", script);

  try {
    const result = await runCommand(
      [...config.runtime.containerCommand, ...args],
      SETUP_TIMEOUT_MS,
    );
    if (!result.ok) {
      throw new EnvironmentError(
        `worker profile setup failed (status ${result.status}): ${result.stderr || result.stdout}`,
      );
    }
  } finally {
    await runCommand([...config.runtime.containerCommand, "rm", "-f", name], 20_000);
  }
}

export function findDshUrl(log: string): string | null {
  const found = log.match(/dsh web:\s*(http:\/\/\S+)/)?.[1];
  return found ?? null;
}

export function normalizeDshUrl(value: string, hostPort: number, publicHost = "127.0.0.1"): string {
  const url = new URL(value);
  url.hostname = publicHost;
  url.port = String(hostPort);
  return url.toString();
}

/**
 * Extract startup warnings and failed/pending plugin activation lines from container logs.
 * DSH prints `dsh: warning: N entries did not activate` followed by `<id> (<name>): <detail>` lines.
 */
export function extractStartupWarnings(log: string): string[] {
  const warnings: string[] = [];
  for (const line of log.split(/\r?\n/)) {
    if (/^\s/.test(line)) continue;
    const trimmed = line.trim();
    if (
      trimmed.startsWith("dsh: warning:") ||
      /^[^\s(][^():\n]*\s\([^()\n]+\):\s*(?:failed\b|Error\b|\w*Error\b|pending\b)/.test(trimmed)
    ) {
      warnings.push(trimmed);
    }
  }
  return warnings;
}

async function findFreePort(host: string): Promise<number> {
  return new Promise((resolvePromise, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, host, () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      server.close(() => resolvePromise(port));
    });
  });
}

/** Stop and remove a container, treating an already absent container as success. */
async function stopContainer(command: string[], name: string): Promise<void> {
  const stop = await runCommand([...command, "stop", "-t", "10", name], 20_000);
  const remove = await runCommand([...command, "rm", "-f", name], 20_000);
  if (!remove.ok) {
    const inspect = await runCommand([...command, "inspect", name], 15_000);
    if (inspect.ok) {
      throw new EnvironmentError(
        `cannot remove container ${name}: ${remove.stderr || stop.stderr}`,
      );
    }
  }
}

/** Poll the URL until any HTTP response arrives; a redirect or 404 still means DSH is up. */
export async function waitForHttpReady(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(3000) });
      return true;
    } catch {
      await sleep(POLL_MS);
    }
  }
  return false;
}

/**
 * Merge `docker logs` stdout and stderr lines using their `--timestamps` prefix so
 * `web.log` keeps chronological order instead of grouping all stdout before all stderr.
 */
function combineLogStreams(stdout: string, stderr: string): string {
  const parseLines = (text: string) =>
    text
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        const match = line.match(/^(\d{4}-\d{2}-\d{2}T\S+)\s+(.*)$/);
        return match
          ? { ts: match[1] ?? "", text: match[2] ?? "", stamped: true }
          : { ts: "", text: line, stamped: false };
      });
  const out = parseLines(stdout);
  const err = parseLines(stderr);
  const all = [...out, ...err];
  if (all.length === 0 || all.some((item) => !item.stamped)) {
    return `${stdout}${stderr}`;
  }
  return all
    .map((item, index) => ({ ...item, index }))
    .sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : a.index - b.index))
    .map((item) => item.text)
    .join("\n");
}

async function waitForUrl(
  command: string[],
  name: string,
  logFile: string,
  hostPort: number,
  publicHost: string,
  timeoutMs: number,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let log = "";
  while (Date.now() < deadline) {
    const logs = await runCommand([...command, "logs", "--timestamps", name], 15_000);
    log = combineLogStreams(logs.stdout, logs.stderr);
    const found = findDshUrl(log);
    if (found !== null) {
      const url = normalizeDshUrl(found, hostPort, publicHost);
      writeFileSync(logFile, `${log.trimEnd()}\n`);
      const remaining = Math.max(0, deadline - Date.now());
      if (await waitForHttpReady(url, remaining)) return url;
      throw new StartFailedError(
        `container ${name} reported ${url} but did not answer in ${timeoutMs}ms: ${log.trim()}`,
      );
    }
    const running = await runCommand([...command, "inspect", "-f", "{{.State.Running}}", name]);
    if (!running.ok || running.stdout.trim() !== "true") {
      writeFileSync(logFile, `${log.trimEnd()}\n`);
      throw new StartFailedError(`container ${name} exited before reporting a URL: ${log.trim()}`);
    }
    await sleep(POLL_MS);
  }
  writeFileSync(logFile, `${log.trimEnd()}\n`);
  throw new StartFailedError(
    `container ${name} did not report a URL in ${timeoutMs}ms: ${log.trim()}`,
  );
}

async function startContainer(
  config: ResolvedPlaygroundConfig,
  plan: PreparedRunPlan,
  paths: WorkerPaths,
  hostPort: number,
  timeoutMs: number,
): Promise<string> {
  const publicHost = config.runtime.publicHost;
  const customHost = !isLoopbackHost(publicHost);
  const spec = containerSpec({
    slug: paths.slug,
    image: plan.image,
    paths,
    networkMode: config.runtime.networkMode,
    hostPort,
    publishHost: publicHost,
    ...(customHost ? { bindHost: publicHost } : {}),
    webArgs: customHost
      ? ["--public-url", `http://${publicHost}:${hostPort}/`, "--trusted-host", publicHost]
      : [],
    extraMounts: plan.mounts,
    extraEnv: plan.env,
  });
  try {
    const result = await runCommand(
      [...config.runtime.containerCommand, ...dockerRunArgs(spec)],
      COMMAND_TIMEOUT_MS,
    );
    if (!result.ok) {
      throw new StartFailedError(`container start failed: ${result.stderr || result.stdout}`);
    }
    return await waitForUrl(
      config.runtime.containerCommand,
      spec.name,
      paths.logFile,
      hostPort,
      publicHost,
      timeoutMs,
    );
  } catch (error) {
    await runCommand([...config.runtime.containerCommand, "rm", "-f", spec.name], 20_000);
    throw error;
  }
}

/**
 * Move a worker directory out of the way instead of deleting it: reset keeps the evidence.
 * Returns the archive path, or null when there was no directory to archive.
 * The archive lives at stateDir/archive/<slug>/<timestamp> and records the archived state
 * before the move, so the kept state.json never claims the worker still runs.
 * Only a cross-device rename (EXDEV) falls back to copy and remove.
 */
export function archiveWorkerDir(
  stateDir: string,
  slug: string,
  paths: WorkerPaths,
): string | null {
  if (!existsSync(paths.root)) return null;
  const bucket = join(resolve(stateDir), "archive", slug);
  const stamp = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
  let archiveDir = join(bucket, stamp);
  if (existsSync(archiveDir)) archiveDir = join(bucket, `${stamp}-${process.pid}`);
  for (let suffix = 1; existsSync(archiveDir); suffix += 1) {
    archiveDir = join(bucket, `${stamp}-${process.pid}-${suffix}`);
  }
  mkdirSync(bucket, { recursive: true });
  markArchived(paths);
  try {
    renameSync(paths.root, archiveDir);
  } catch (error) {
    if (!(error instanceof Error) || (error as NodeJS.ErrnoException).code !== "EXDEV") {
      throw error;
    }
    copyDereferenced(paths.root, archiveDir);
    makeTreeWritable(paths.root);
    rmSync(paths.root, { recursive: true, force: true });
  }
  return archiveDir;
}

function explicitPort(url: string): number | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const port = Number(parsed.port);
  return parsed.port === "" || !Number.isInteger(port) || port <= 0 ? null : port;
}

async function reuseWorker(
  config: ResolvedPlaygroundConfig,
  existing: WorkerState,
  paths: WorkerPaths,
  timeoutMs: number,
  requestedHostPort: number | undefined,
): Promise<PreparedWorker> {
  const slug = paths.slug;
  if (existing.status !== "running") {
    throw new UsageError(`worker ${slug} exists (${existing.status}); use --reset to rebuild`);
  }
  const url = existing.url;
  const port = url === undefined ? null : explicitPort(url);
  if (url === undefined || port === null) {
    throw new UsageError(`worker ${slug} has no usable recorded URL; use --reset to rebuild`);
  }
  if (requestedHostPort !== undefined && requestedHostPort !== port) {
    throw new UsageError(
      `worker ${slug} is running on port ${port}, not the requested --port ${requestedHostPort}; use --reset to rebuild`,
    );
  }
  const container = existing.containerName;
  const inspect = await runCommand(
    [...config.runtime.containerCommand, "inspect", "-f", "{{.State.Running}}", container],
    15_000,
  );
  if (!inspect.ok || inspect.stdout.trim() !== "true") {
    throw new UsageError(
      `worker ${slug} is recorded as running but container ${container} is not running; use --reset to rebuild`,
    );
  }
  const readyTimeoutMs = Math.min(timeoutMs, REUSE_READY_TIMEOUT_MS);
  if (!(await waitForHttpReady(url, readyTimeoutMs))) {
    throw new UsageError(
      `worker ${slug} at ${url} did not answer within ${readyTimeoutMs}ms; use --reset to rebuild`,
    );
  }
  const warnings = existsSync(paths.logFile)
    ? extractStartupWarnings(readFileSync(paths.logFile, "utf8"))
    : [];
  return { state: existing, paths, url, scenarioFile: null, warnings, reused: true };
}

export async function prepareWorker(options: PrepareWorkerOptions): Promise<PreparedWorker> {
  const { config, target, scenario = null, reset = false, reuse = false } = options;
  if (reuse && !reset && scenario !== null) {
    throw new UsageError(
      "--reuse only applies to manual preview runs without --scenario; use --reset for scenario workers",
    );
  }

  const slug = workerSlug(target, scenario?.id ?? null);
  const paths = workerPaths(config.runtime.stateDir, slug);
  const name = containerName(slug);
  const label = `target "${target}"${scenario ? ` scenario "${scenario.id}"` : " (manual preview)"}`;
  const release = acquireLock(paths, label);

  try {
    // Corrupted state.json throws ConfigError with manual-recovery instructions before touching anything.
    const existing = readWorkerState(paths);
    if (existing !== null && existing.configFile !== config.configFile) {
      throw new UsageError(
        `worker ${slug} at ${paths.root} belongs to config ${existing.configFile}, but the current config is ${config.configFile}. Set a different runtime.stateDir for each config file.`,
      );
    }
    if (!reset) {
      if (existing !== null) {
        if (reuse) {
          return await reuseWorker(
            config,
            existing,
            paths,
            options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
            options.hostPort,
          );
        }
        throw new UsageError(`worker ${slug} exists (${existing.status}); use --reset to rebuild`);
      }
      if (existsSync(paths.root)) {
        throw new UsageError(`worker ${slug} already exists; use --reset to rebuild`);
      }
    }

    const plan = await buildRunPlan(config, target, scenario);
    const hostPort = options.hostPort ?? (await findFreePort(config.runtime.publicHost));
    const optionWarnings = reuse && reset ? [RESET_OVER_REUSE_WARNING] : [];

    const onInterrupt = (signal: "SIGINT" | "SIGTERM") => async () => {
      try {
        await stopContainer(config.runtime.containerCommand, name);
      } catch {
        // Best effort during shutdown; process exit still releases the SQLite lock.
      }
      if (existsSync(paths.stateFile)) {
        try {
          markFailed(paths, `interrupted by ${signal}`);
        } catch {
          // Preserve exit path even if state already moved on.
        }
      }
      process.exit(signal === "SIGINT" ? 130 : 143);
    };
    const handleSigint = onInterrupt("SIGINT");
    const handleSigterm = onInterrupt("SIGTERM");
    process.on("SIGINT", handleSigint);
    process.on("SIGTERM", handleSigterm);

    try {
      await stopContainer(config.runtime.containerCommand, name);
      const archiveDir = reset
        ? (archiveWorkerDir(config.runtime.stateDir, slug, paths) ?? undefined)
        : undefined;

      startWorker(paths, {
        target,
        scenarioId: scenario?.id ?? null,
        configFile: config.configFile,
      });
      try {
        seedWorkspace(config, plan.seed, paths);
        await seedProfile(config, plan.seed, paths, {
          image: plan.image,
          env: plan.env,
          mounts: plan.mounts,
        });
        const url = await startContainer(
          config,
          plan,
          paths,
          hostPort,
          options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        );
        const warnings = extractStartupWarnings(readFileSync(paths.logFile, "utf8"));
        const state = markRunning(paths, url);
        return {
          state,
          paths,
          url,
          scenarioFile: scenario?.file ?? null,
          warnings: [...optionWarnings, ...warnings],
          reused: false,
          ...(archiveDir === undefined ? {} : { archiveDir }),
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        try {
          markFailed(paths, message);
        } catch {
          // Best effort: never hide the original error if the failed state cannot be written.
        }
        throw error;
      }
    } finally {
      process.off("SIGINT", handleSigint);
      process.off("SIGTERM", handleSigterm);
    }
  } finally {
    release();
  }
}

export async function stopWorker(
  config: ResolvedPlaygroundConfig,
  target: string,
  scenarioId: string | null = null,
): Promise<WorkerState> {
  const slug = workerSlug(target, scenarioId);
  const paths = workerPaths(config.runtime.stateDir, slug);
  const release = acquireLock(paths, `worker ${slug}`);
  try {
    const state = readWorkerState(paths);
    if (state === null) throw new UsageError(`worker ${slug} does not exist`);
    if (state.status === "stopped") return state;
    await stopContainer(config.runtime.containerCommand, state.containerName);
    return markStopped(paths);
  } finally {
    release();
  }
}

/**
 * Remove archived or stopped worker directories. `--archived` drops every archive
 * bucket; `--stopped` drops the directories of stopped and failed workers, keeps the
 * lock files, leaves running and preparing workers alone and skips unreadable state
 * files so one corrupt directory never blocks cleaning the rest.
 */
export function cleanWorkers(
  config: ResolvedPlaygroundConfig,
  options: { archived: boolean; stopped: boolean },
): string[] {
  const stateDir = config.runtime.stateDir;
  const removed: string[] = [];
  if (options.archived) {
    for (const bucket of listArchivedWorkers(stateDir)) {
      rmSync(bucket, { recursive: true, force: true });
      removed.push(bucket);
    }
  }
  if (options.stopped) {
    for (const slug of listWorkerSlugs(stateDir)) {
      const paths = workerPaths(stateDir, slug);
      let state: WorkerState | null;
      try {
        state = readWorkerState(paths);
      } catch {
        continue;
      }
      if (state === null) continue;
      if (state.status !== "stopped" && state.status !== "failed") continue;
      const release = acquireLock(paths, `worker ${slug}`);
      try {
        rmSync(paths.root, { recursive: true, force: true });
        removed.push(paths.root);
      } finally {
        release();
      }
    }
  }
  return removed.sort((left, right) => left.localeCompare(right));
}
