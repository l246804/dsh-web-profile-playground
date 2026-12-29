import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

import { containerName, WORKER_PROFILE_NAME } from "./container.ts";
import { ConfigError, UsageError } from "./errors.ts";

/** The state file format version. Bump it when the shape changes. */
const WORKER_STATE_VERSION = 1;

type WorkerStatus = "preparing" | "running" | "stopped" | "failed";

export interface WorkerState {
  version: typeof WORKER_STATE_VERSION;
  key: string;
  target: string;
  /** The scenario under test; null is a manual preview. */
  scenario: string | null;
  status: WorkerStatus;
  containerName: string;
  url?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

/** state.json is external data: parse it at the boundary instead of trusting the file. */
const WorkerStateSchema = z.strictObject({
  version: z.literal(WORKER_STATE_VERSION),
  key: z.string(),
  target: z.string(),
  scenario: z.string().nullable(),
  status: z.enum(["preparing", "running", "stopped", "failed"]),
  containerName: z.string(),
  url: z.string().optional(),
  error: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export interface WorkerPaths {
  key: string;
  /** stateDir/<key>; the parent of every worker file. */
  root: string;
  stateFile: string;
  logFile: string;
  /** OS user home (`HOME`) directory. */
  home: string;
  /** DSH data home (`DSH_HOME`) directory. */
  dshHome: string;
  /** Web profile directory (`$DSH_HOME/profiles/web`) inside dshHome. */
  profileHome: string;
  documents: string;
  workspace: string;
  tmp: string;
  runtime: string;
}

/**
 * The worker key names one worker on disk. It covers the config file, the target and
 * the scenario, so a preview and a scenario run never share a directory.
 */
export function workerKey(configFile: string, target: string, scenarioId: string | null): string {
  return createHash("sha256")
    .update(resolve(configFile))
    .update("\0")
    .update(target)
    .update("\0")
    .update(scenarioId ?? "")
    .digest("hex")
    .slice(0, 12);
}

/** Every file one worker owns, all under stateDir/<key>. */
export function workerPaths(stateDir: string, key: string): WorkerPaths {
  const root = join(stateDir, key);
  const documents = join(root, "documents");
  const dshHome = join(root, "dsh-home");
  return {
    key,
    root,
    stateFile: join(root, "state.json"),
    logFile: join(root, "web.log"),
    home: join(root, "home"),
    dshHome,
    profileHome: join(dshHome, "profiles", WORKER_PROFILE_NAME),
    documents,
    workspace: join(documents, "deepseek-harness", "default-workspace"),
    tmp: join(root, "tmp"),
    runtime: join(root, "xdg-runtime"),
  };
}

/** The state machine: a new state file is always written as `preparing` by `startWorker`. */
const ALLOWED_TRANSITIONS: Record<WorkerStatus, readonly WorkerStatus[]> = {
  preparing: ["running", "failed", "stopped"],
  running: ["stopped"],
  failed: ["stopped"],
  stopped: [],
};

/** Move a worker to the next status, or refuse the move. */
function transitionState(state: WorkerState, next: WorkerStatus): WorkerState {
  if (!ALLOWED_TRANSITIONS[state.status].includes(next)) {
    throw new Error(`cannot move worker ${state.key} from ${state.status} to ${next}`);
  }
  return { ...state, status: next, updatedAt: new Date().toISOString() };
}

/** Write the state file through a temporary file, so a reader never sees a half file. */
function writeWorkerState(paths: WorkerPaths, state: WorkerState): void {
  mkdirSync(paths.root, { recursive: true });
  const temporary = `${paths.stateFile}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  renameSync(temporary, paths.stateFile);
}

/** Read the state of one worker. Returns null when the worker has no state file. */
export function readWorkerState(paths: WorkerPaths): WorkerState | null {
  if (!existsSync(paths.stateFile)) return null;
  try {
    return WorkerStateSchema.parse(JSON.parse(readFileSync(paths.stateFile, "utf8")));
  } catch (error) {
    throw new ConfigError(
      `invalid worker state file ${paths.stateFile}: ${error instanceof Error ? error.message : String(error)}. ` +
        `Playground leaves corrupted state files untouched. Move or remove ${paths.root} yourself before rebuilding.`,
      { cause: error },
    );
  }
}

/** Every worker state under stateDir, ordered by key. */
export function listWorkerStates(stateDir: string): WorkerState[] {
  if (!existsSync(stateDir)) return [];
  const states: WorkerState[] = [];
  for (const entry of readdirSync(stateDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "archive") continue;
    const state = readWorkerState(workerPaths(stateDir, entry.name));
    if (state !== null) states.push(state);
  }
  return states.sort((left, right) => left.key.localeCompare(right.key));
}

/**
 * Take the per-worker lock. The lock lives beside the worker directory and SQLite
 * releases it when the process dies, so an interrupted CLI leaves no stale lock.
 */
export function acquireLock(paths: WorkerPaths, label = paths.root): () => void {
  const lockFile = `${paths.root}.lock`;
  mkdirSync(dirname(lockFile), { recursive: true });
  const lock = new DatabaseSync(lockFile, { timeout: 0 });
  try {
    lock.exec("BEGIN IMMEDIATE");
  } catch (error) {
    lock.close();
    throw new UsageError(
      `worker ${label} (${paths.key}) is busy: another playground command is running on this worker. Wait for it to finish and retry.`,
      { cause: error },
    );
  }
  // Closing the connection drops the SQLite lock. The lock file stays, because
  // deleting it would hand a second holder a fresh file while a waiter holds the old one.
  return () => {
    lock.close();
  };
}

interface WorkerIdentity {
  target: string;
  /** The scenario under test; null is a manual preview. */
  scenarioId: string | null;
}

/**
 * Create the worker directories and record the worker as preparing. An existing
 * worker is refused; only a reset may replace it.
 */
export function startWorker(paths: WorkerPaths, identity: WorkerIdentity): WorkerState {
  const existing = readWorkerState(paths);
  if (existing !== null || existsSync(paths.root)) {
    const status = existing !== null ? ` (${existing.status})` : "";
    throw new UsageError(`worker ${paths.key}${status} already exists; use --reset to rebuild it`);
  }
  for (const directory of [
    paths.home,
    paths.dshHome,
    paths.documents,
    paths.workspace,
    paths.tmp,
    paths.runtime,
  ]) {
    mkdirSync(directory, { recursive: true });
  }
  chmodSync(paths.runtime, 0o700);
  const now = new Date().toISOString();
  const state: WorkerState = {
    version: WORKER_STATE_VERSION,
    key: paths.key,
    target: identity.target,
    scenario: identity.scenarioId,
    status: "preparing",
    containerName: containerName(paths.key),
    createdAt: now,
    updatedAt: now,
  };
  writeWorkerState(paths, state);
  return state;
}

/** Record a worker that serves the web profile, and the URL to reach it. */
export function markRunning(paths: WorkerPaths, url: string): WorkerState {
  const current = requireWorkerState(paths);
  const state = transitionState(current, "running");
  state.url = url;
  delete state.error;
  writeWorkerState(paths, state);
  return state;
}

/** Record a worker that could not start, and why. */
export function markFailed(paths: WorkerPaths, error: string): WorkerState {
  const state = transitionState(requireWorkerState(paths), "failed");
  state.error = error;
  writeWorkerState(paths, state);
  return state;
}

/** Record a stopped worker. The files stay for inspection. */
export function markStopped(paths: WorkerPaths): WorkerState {
  const state = transitionState(requireWorkerState(paths), "stopped");
  writeWorkerState(paths, state);
  return state;
}

function requireWorkerState(paths: WorkerPaths): WorkerState {
  const state = readWorkerState(paths);
  if (state === null) throw new Error(`worker ${paths.key} has no state file`);
  return state;
}
