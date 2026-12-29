import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import type { ResolvedPlaygroundConfig } from "./config.ts";
import {
  CONTAINER_LAYOUT,
  containerName,
  containerSpec,
  dockerRunArgs,
  runCommand,
  WORKER_PROFILE_NAME,
  type ContainerMount,
} from "./container.ts";
import { ConfigError, EnvironmentError, StartFailedError, UsageError } from "./errors.ts";
import { currentImageTag, imageProblems } from "./image.ts";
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
  markFailed,
  markRunning,
  markStopped,
  readWorkerState,
  startWorker,
  workerKey,
  workerPaths,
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
}

export interface PrepareWorkerOptions {
  config: ResolvedPlaygroundConfig;
  target: string;
  scenario?: LoadedScenario | null;
  reset?: boolean;
  timeoutMs?: number;
  hostPort?: number;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const POLL_MS = 250;

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

/** Prefix validation: a seed may only write inside the worker it is seeded into. */
function inside(root: string, relativePath: string): string {
  if (isAbsolute(relativePath)) throw new ConfigError(`path must be relative: ${relativePath}`);
  const full = resolve(root, relativePath);
  const rel = relative(root, full);
  if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new ConfigError(`path escapes its root: ${relativePath}`);
  }
  return full;
}

/** Resolve a seed asset or mount source relative to configDir, refusing broad system roots. */
function sourceInside(configDir: string, source: string): string {
  if (isAbsolute(source))
    throw new ConfigError(`asset or mount source must be relative: ${source}`);
  const full = resolve(configDir, source);
  if (full === "/" || full === configDir) {
    throw new ConfigError(`source is too broad to seed or mount: ${source}`);
  }
  return full;
}

function makeReadOnly(target: string): void {
  const stats = statSync(target);
  if (!stats.isDirectory()) {
    chmodSync(target, 0o444);
    return;
  }
  for (const entry of readdirSync(target, { recursive: true })) {
    const path = join(target, String(entry));
    chmodSync(path, statSync(path).isDirectory() ? 0o555 : 0o444);
  }
  chmodSync(target, 0o555);
}

function applySeedFiles(root: string, files: Record<string, string>): void {
  for (const [name, content] of Object.entries(files)) {
    const target = inside(root, name);
    if (existsSync(target)) throw new ConfigError(`seed file already exists: ${name}`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, "utf8");
  }
}

function applySeedAssets(
  config: ResolvedPlaygroundConfig,
  root: string,
  assets: NormalizedFileSeed["assets"],
): void {
  for (const [name, asset] of Object.entries(assets)) {
    const spec = typeof asset === "string" ? { source: asset } : asset;
    const target = inside(root, name);
    const source = sourceInside(config.configDir, spec.source);
    if (!existsSync(source)) throw new ConfigError(`seed asset does not exist: ${spec.source}`);
    if (existsSync(target)) throw new ConfigError(`seed file already exists: ${name}`);
    mkdirSync(dirname(target), { recursive: true });
    if (statSync(source).isDirectory()) cpSync(source, target, { recursive: true });
    else copyFileSync(source, target);
    if (spec.readonly === true) makeReadOnly(target);
  }
}

function applyFileSeed(
  config: ResolvedPlaygroundConfig,
  seed: NormalizedFileSeed,
  root: string,
  forbiddenPaths: readonly string[] = [],
): void {
  for (const forbidden of forbiddenPaths) {
    if (Object.hasOwn(seed.files, forbidden) || Object.hasOwn(seed.assets, forbidden)) {
      throw new ConfigError(
        `seed writes "${forbidden}" directly; use profile.patch to configure patch rows instead`,
      );
    }
  }
  applySeedFiles(root, seed.files);
  applySeedAssets(config, root, seed.assets);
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
  applyFileSeed(config, seed.workspace, paths.workspace);
  applyFileSeed(config, seed.home, paths.home);
  applyFileSeed(config, seed.dshHome, paths.dshHome, ["cordis.patch.yml"]);
}

export function seedProfileHomeFiles(
  config: ResolvedPlaygroundConfig,
  seed: MergedSeed,
  paths: WorkerPaths,
): void {
  applyFileSeed(config, seed.profileHome, paths.profileHome, ["cordis.patch.yml", "package.json"]);
}

/**
 * Initialize the worker's web profile and install its tarballs inside a one-shot container
 * of the worker image. Installing on the host would write host pnpm store paths and tarball
 * paths into the profile, which break when the worker later runs `dsh plugin` in Docker.
 * Then write the two patch layers: isolation baseline in DSH_HOME, user rows in the profile.
 */
export function seedProfile(
  config: ResolvedPlaygroundConfig,
  seed: MergedSeed,
  paths: WorkerPaths,
): void {
  const profilePatchFile = join(paths.profileHome, "cordis.patch.yml");
  const packageStoreDir = join(paths.dshHome, ".playground-packages");
  const containerPackagePaths: string[] = [];
  for (const packagePath of seed.profile.packages) {
    const resolved = resolve(config.configDir, packagePath);
    if (!existsSync(resolved))
      throw new ConfigError(`profile package does not exist: ${packagePath}`);
    const hash = createHash("sha256").update(readFileSync(resolved)).digest("hex");
    mkdirSync(packageStoreDir, { recursive: true });
    const stagedName = `${basename(packagePath, ".tgz")}-${hash.slice(0, 12)}.tgz`;
    copyFileSync(resolved, join(packageStoreDir, stagedName));
    containerPackagePaths.push(`${CONTAINER_LAYOUT.dshHome}/.playground-packages/${stagedName}`);
    writeFileSync(`${paths.root}/package-${hash.slice(0, 12)}.sha256`, `${hash}  ${packagePath}\n`);
  }

  const commands = [
    `dsh plugin --profile ${WORKER_PROFILE_NAME} install`,
    ...containerPackagePaths.map(
      (target) => `dsh plugin --profile ${WORKER_PROFILE_NAME} add ${shellQuote(target)}`,
    ),
  ];
  runSetupContainer(config, paths, commands.join(" && "));

  const layers = patchLayersFor(seed.profile.patch);
  if (layers.profile.length > 0) {
    mkdirSync(dirname(profilePatchFile), { recursive: true });
    writeFileSync(profilePatchFile, `${JSON.stringify(layers.profile, null, 2)}\n`, "utf8");
  }

  writeFileSync(
    join(paths.dshHome, "cordis.patch.yml"),
    `${JSON.stringify(layers.dshHome, null, 2)}\n`,
    "utf8",
  );
  seedProfileHomeFiles(config, seed, paths);
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/** Run profile setup commands in a container with the worker's mounts and user. */
function runSetupContainer(
  config: ResolvedPlaygroundConfig,
  paths: WorkerPaths,
  script: string,
): void {
  const name = `${containerName(paths.key)}-setup`;
  const spec = containerSpec({
    key: paths.key,
    image: currentImageTag(),
    paths,
    networkMode: config.runtime.networkMode,
    hostPort: 0,
  });
  const args = dockerRunArgs({ ...spec, name }).filter((arg) => arg !== "--detach");
  const imageIndex = args.lastIndexOf(spec.image);
  args.splice(imageIndex, 1, "--entrypoint", "sh", spec.image, "-c", script);

  try {
    const result = runCommand([...config.runtime.containerCommand, ...args], 300_000);
    if (result.status !== 0) {
      throw new EnvironmentError(
        `worker profile setup failed (status ${result.status}): ${result.stderr || result.stdout}`,
      );
    }
  } finally {
    runCommand([...config.runtime.containerCommand, "rm", "-f", name], 20_000);
  }
}

export function resolveSeedMounts(
  config: ResolvedPlaygroundConfig,
  seed: MergedSeed,
): ContainerMount[] {
  return seed.mounts.map((mount) => {
    const source = sourceInside(config.configDir, mount.source);
    if (!existsSync(source)) throw new ConfigError(`mount source does not exist: ${mount.source}`);
    return { source, target: mount.target, readonly: mount.readonly ?? true };
  });
}

export function findDshUrl(log: string): string | null {
  const found = log.match(/dsh web:\s*(http:\/\/\S+)/)?.[1];
  return found ?? null;
}

export function normalizeDshUrl(value: string, hostPort: number): string {
  const url = new URL(value);
  url.hostname = "127.0.0.1";
  url.port = String(hostPort);
  return url.toString();
}

/** Extract startup warnings (such as failed plugin entries) from container logs. */
export function extractStartupWarnings(log: string): string[] {
  const warnings: string[] = [];
  for (const line of log.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("dsh: warning:") || /^\S+\s+\([^)]+\):\s*Error:/.test(trimmed)) {
      warnings.push(trimmed);
    }
  }
  return warnings;
}

async function findFreePort(): Promise<number> {
  return new Promise((resolvePromise, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      server.close(() => resolvePromise(port));
    });
  });
}

function containerLogs(command: string[], name: string): string {
  const result = runCommand([...command, "logs", name], 15_000);
  return `${result.stdout}${result.stderr}`;
}

/** Stop and remove a container. Fail when it is still there after both commands fail. */
export function stopContainer(command: string[], name: string): void {
  const stop = runCommand([...command, "stop", "-t", "10", name], 20_000);
  const remove = runCommand([...command, "rm", "-f", name], 20_000);
  if (stop.status !== 0 && remove.status !== 0) {
    const inspect = runCommand([...command, "inspect", name], 15_000);
    if (inspect.status === 0) {
      throw new EnvironmentError(`cannot stop container ${name}: ${stop.stderr || remove.stderr}`);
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

export async function waitForUrl(
  command: string[],
  name: string,
  logFile: string,
  hostPort: number,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let log = "";
  while (Date.now() < deadline) {
    log = containerLogs(command, name);
    const found = findDshUrl(log);
    if (found !== null) {
      const url = normalizeDshUrl(found, hostPort);
      writeFileSync(logFile, `${log}\n`);
      const remaining = Math.max(0, deadline - Date.now());
      if (await waitForHttpReady(url, remaining, fetchImpl)) return url;
      throw new StartFailedError(
        `container ${name} reported ${url} but did not answer in ${timeoutMs}ms: ${log.trim()}`,
      );
    }
    const running = runCommand([...command, "inspect", "-f", "{{.State.Running}}", name]);
    if (running.status !== 0 || running.stdout.trim() !== "true") {
      writeFileSync(logFile, `${log}\n`);
      throw new StartFailedError(`container ${name} exited before reporting a URL: ${log.trim()}`);
    }
    await sleep(POLL_MS);
  }
  writeFileSync(logFile, `${log}\n`);
  throw new StartFailedError(
    `container ${name} did not report a URL in ${timeoutMs}ms: ${log.trim()}`,
  );
}

async function startContainer(
  config: ResolvedPlaygroundConfig,
  paths: WorkerPaths,
  hostPort: number,
  timeoutMs: number,
  seed: MergedSeed,
): Promise<string> {
  const spec = containerSpec({
    key: paths.key,
    image: currentImageTag(),
    paths,
    networkMode: config.runtime.networkMode,
    hostPort,
    extraMounts: resolveSeedMounts(config, seed),
    extraEnv: resolveSeedEnv(seed.env),
  });
  try {
    const result = runCommand(
      [...config.runtime.containerCommand, ...dockerRunArgs(spec)],
      120_000,
    );
    if (result.status !== 0) {
      throw new StartFailedError(`container start failed: ${result.stderr || result.stdout}`);
    }
    return await waitForUrl(
      config.runtime.containerCommand,
      spec.name,
      paths.logFile,
      hostPort,
      timeoutMs,
    );
  } catch (error) {
    runCommand([...config.runtime.containerCommand, "rm", "-f", spec.name], 20_000);
    throw error;
  }
}

/**
 * Move a worker directory out of the way instead of deleting it: reset keeps the evidence.
 * Returns the archive path, or null when there was no directory to archive.
 */
export function archiveWorkerDir(stateDir: string, key: string, paths: WorkerPaths): string | null {
  if (!existsSync(paths.root)) return null;
  mkdirSync(join(stateDir, "archive"), { recursive: true });
  const archiveDir = join(
    stateDir,
    "archive",
    `${key}-${new Date().toISOString().replaceAll(":", "-")}-${process.pid}`,
  );
  try {
    renameSync(paths.root, archiveDir);
  } catch {
    cpSync(paths.root, archiveDir, { recursive: true });
    rmSync(paths.root, { recursive: true, force: true });
  }
  return archiveDir;
}

export async function prepareWorker(options: PrepareWorkerOptions): Promise<PreparedWorker> {
  const { config, target, scenario = null, reset = false } = options;
  if (!Object.hasOwn(config.targets, target)) {
    throw new UsageError(
      `unknown target "${target}"; targets: ${Object.keys(config.targets).join(", ")}`,
    );
  }
  if (scenario?.targets && !scenario.targets.includes(target)) {
    throw new UsageError(`scenario ${scenario.id} does not apply to target ${target}`);
  }
  const seed = mergeSeeds(config.targets[target], scenario ?? undefined);
  const problems = imageProblems(config.runtime.containerCommand);
  if (problems.length > 0) throw new EnvironmentError(problems.join("; "));

  const key = workerKey(config.configFile, target, scenario?.id ?? null);
  const paths = workerPaths(config.runtime.stateDir, key);
  const name = containerName(key);
  const release = acquireLock(paths);
  try {
    const existing = readWorkerState(paths);
    if (existing !== null && !reset) {
      throw new UsageError(`worker ${key} exists (${existing.status}); use --reset to rebuild`);
    }
    if (existing === null && existsSync(paths.root) && !reset) {
      throw new UsageError(`worker ${key} exists; use --reset to rebuild`);
    }
    let archiveDir: string | undefined;
    if (reset) {
      stopContainer(config.runtime.containerCommand, name);
      archiveDir = archiveWorkerDir(config.runtime.stateDir, key, paths) ?? undefined;
    }
    stopContainer(config.runtime.containerCommand, name);

    startWorker(paths, { target, scenarioId: scenario?.id ?? null });
    try {
      seedWorkspace(config, seed, paths);
      seedProfile(config, seed, paths);
      const hostPort = options.hostPort ?? (await findFreePort());
      const url = await startContainer(
        config,
        paths,
        hostPort,
        options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        seed,
      );
      const warnings = extractStartupWarnings(readFileSync(paths.logFile, "utf8"));
      const state = markRunning(paths, url);
      return {
        state,
        paths,
        url,
        scenarioFile: scenario?.file ?? null,
        warnings,
        ...(archiveDir === undefined ? {} : { archiveDir }),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      try {
        markFailed(paths, message);
      } catch {
        // If no state was written, leave the directory for inspection.
      }
      throw error;
    }
  } finally {
    release();
  }
}

export function stopWorker(config: ResolvedPlaygroundConfig, key: string): WorkerState {
  const paths = workerPaths(config.runtime.stateDir, key);
  const release = acquireLock(paths);
  try {
    const state = readWorkerState(paths);
    if (state === null) throw new UsageError(`worker ${key} does not exist`);
    if (state.status === "stopped") return state;
    stopContainer(config.runtime.containerCommand, state.containerName);
    return markStopped(paths);
  } finally {
    release();
  }
}
