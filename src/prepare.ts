import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

import type { ResolvedPlaygroundConfig } from "./config.ts";
import { containerSpec, dockerRunArgs, runCommand } from "./container.ts";
import { currentImageTag, imageProblems } from "./image.ts";
import type { LoadedScenario } from "./scenario.ts";
import {
  acquireLock,
  markFailed,
  markRunning,
  markStopped,
  readWorkerState,
  removeWorkerDir,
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

/** Prefix validation: a scenario file may only write inside the worker it is seeded into. */
function inside(root: string, relativePath: string): string {
  if (isAbsolute(relativePath)) throw new Error(`path must be relative: ${relativePath}`);
  const full = resolve(root, relativePath);
  const rel = relative(root, full);
  if (rel === "" || rel.startsWith(`..${sep}`) || rel === ".." || isAbsolute(rel)) {
    throw new Error(`path escapes its root: ${relativePath}`);
  }
  return full;
}

/** Copy a scenario's inline files and assets into the worker before it starts. */
export function seedWorkspace(
  config: ResolvedPlaygroundConfig,
  scenario: LoadedScenario | null | undefined,
  paths: WorkerPaths,
): void {
  if (scenario?.workspace?.files) {
    for (const [name, content] of Object.entries(scenario.workspace.files)) {
      const target = inside(paths.workspace, name);
      if (existsSync(target)) throw new Error(`workspace file already exists: ${name}`);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content, "utf8");
    }
  }
  for (const [name, asset] of Object.entries(scenario?.workspace?.assets ?? {})) {
    const spec = typeof asset === "string" ? { source: asset, root: "workspace" as const } : asset;
    const root = spec.root === "home" ? paths.home : paths.workspace;
    const target = inside(root, name);
    const source = inside(config.configDir, spec.source);
    if (!existsSync(source) || !statSync(source).isFile()) {
      throw new Error(`workspace asset does not exist: ${spec.source}`);
    }
    if (existsSync(target)) throw new Error(`workspace file already exists: ${name}`);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
}

const CORE_PATCH = [
  { id: "hmr", disabled: true },
  { id: "client-hmr", disabled: true },
  { id: "workspace-controller", config: { documentsDirectory: "/dsh/documents" } },
  { id: "agent-preset-registry", config: { default: "standard" } },
];

/** Write the home-level loader patch and hand package tarballs to the profile installer. */
export function seedProfile(
  config: ResolvedPlaygroundConfig,
  target: string,
  paths: WorkerPaths,
): void {
  const profile = config.targets[target]?.profile;
  const dsh = process.env.DSH_BIN ?? "dsh";
  const env = { ...process.env, DSH_HOME: paths.home };

  const install = spawnSync(dsh, ["plugin", "--profile", "web", "install"], {
    cwd: paths.home,
    env,
    encoding: "utf8",
    timeout: 120_000,
  });
  if (install.status !== 0) {
    throw new Error(`cannot initialize the web profile: ${install.stderr || install.stdout}`);
  }

  for (const packagePath of profile?.packages ?? []) {
    const resolved = resolve(config.configDir, packagePath);
    if (!existsSync(resolved)) throw new Error(`profile package does not exist: ${packagePath}`);
    const hash = createHash("sha256").update(readFileSync(resolved)).digest("hex");
    const add = spawnSync(dsh, ["plugin", "--profile", "web", "add", resolved], {
      cwd: paths.home,
      env,
      encoding: "utf8",
      timeout: 120_000,
    });
    if (add.status !== 0) {
      throw new Error(`cannot install profile package ${packagePath}: ${add.stderr || add.stdout}`);
    }
    writeFileSync(`${paths.root}/package-${hash.slice(0, 12)}.sha256`, `${hash}  ${packagePath}\n`);
  }

  writeFileSync(
    `${paths.home}/cordis.patch.yml`,
    `${JSON.stringify([...CORE_PATCH, ...(profile?.patch ?? [])], null, 2)}\n`,
    "utf8",
  );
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
      throw new Error(`cannot stop container ${name}: ${stop.stderr || remove.stderr}`);
    }
  }
}

async function waitForUrl(
  command: string[],
  name: string,
  logFile: string,
  hostPort: number,
  timeoutMs: number,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let log = "";
  while (Date.now() < deadline) {
    log = containerLogs(command, name);
    const found = findDshUrl(log);
    if (found !== null) {
      writeFileSync(logFile, `${log}\n`);
      return normalizeDshUrl(found, hostPort);
    }
    const running = runCommand([...command, "inspect", "-f", "{{.State.Running}}", name]);
    if (running.status !== 0 || running.stdout.trim() !== "true") {
      writeFileSync(logFile, `${log}\n`);
      throw new Error(`container ${name} exited before reporting a URL: ${log.trim()}`);
    }
    await sleep(POLL_MS);
  }
  writeFileSync(logFile, `${log}\n`);
  throw new Error(`container ${name} did not report a URL in ${timeoutMs}ms: ${log.trim()}`);
}

async function startContainer(
  config: ResolvedPlaygroundConfig,
  paths: WorkerPaths,
  hostPort: number,
  timeoutMs: number,
): Promise<string> {
  const spec = containerSpec({
    key: paths.key,
    image: currentImageTag(),
    paths,
    networkMode: config.runtime.networkMode,
    hostPort,
  });
  try {
    const result = runCommand(
      [...config.runtime.containerCommand, ...dockerRunArgs(spec)],
      120_000,
    );
    if (result.status !== 0) {
      throw new Error(`container start failed: ${result.stderr || result.stdout}`);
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

export async function prepareWorker(options: PrepareWorkerOptions): Promise<PreparedWorker> {
  const { config, target, scenario = null, reset = false } = options;
  if (!Object.hasOwn(config.targets, target)) {
    throw new Error(
      `unknown target "${target}"; targets: ${Object.keys(config.targets).join(", ")}`,
    );
  }
  if (scenario?.targets && !scenario.targets.includes(target)) {
    throw new Error(`scenario ${scenario.id} does not apply to target ${target}`);
  }
  const problems = imageProblems(config.runtime.containerCommand);
  if (problems.length > 0) throw new Error(problems.join("; "));

  const key = workerKey(config.configFile, target, scenario?.id ?? null);
  const paths = workerPaths(config.runtime.stateDir, key);
  const release = acquireLock(paths);
  try {
    const existing = readWorkerState(paths);
    if (existing !== null && !reset) {
      throw new Error(`worker ${key} exists (${existing.status}); use --reset to rebuild`);
    }
    if (reset && existing !== null) {
      stopContainer(config.runtime.containerCommand, existing.containerName);
      removeWorkerDir(paths);
    }

    startWorker(paths, { target, scenarioId: scenario?.id ?? null }, { reset: true });
    try {
      seedWorkspace(config, scenario, paths);
      seedProfile(config, target, paths);
      const hostPort = options.hostPort ?? (await findFreePort());
      const url = await startContainer(
        config,
        paths,
        hostPort,
        options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      );
      const state = markRunning(paths, url);
      return { state, paths, url, scenarioFile: scenario?.file ?? null };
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
    if (state === null) throw new Error(`worker ${key} does not exist`);
    if (state.status === "stopped") return state;
    stopContainer(config.runtime.containerCommand, state.containerName);
    return markStopped(paths);
  } finally {
    release();
  }
}
