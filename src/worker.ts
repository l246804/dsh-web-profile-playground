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

type WorkerStatus = "preparing" | "running" | "stopped" | "failed";

export interface WorkerState {
  slug: string;
  /** Absolute path of the config file that owns this worker directory. */
  configFile: string;
  target: string;
  /** The scenario under test; null is a manual preview. */
  scenario: string | null;
  status: WorkerStatus;
  containerName: string;
  url?: string;
  error?: string;
  /** Set when the directory was moved under `archive/`. */
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** state.json is external data: parse it at the boundary instead of trusting the file. */
const WorkerStateSchema = z.strictObject({
  slug: z.string(),
  configFile: z.string(),
  target: z.string(),
  scenario: z.string().nullable(),
  status: z.enum(["preparing", "running", "stopped", "failed"]),
  containerName: z.string(),
  url: z.string().optional(),
  error: z.string().optional(),
  archivedAt: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export interface WorkerPaths {
  slug: string;
  /** stateDir/workers/<slug>; the parent of every worker file. */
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
  /** stateDir/.locks/<slug>.lock; the SQLite lock file. */
  lockFile: string;
}

const SLUG_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/;
const MAX_HASHED_SLUG_BASE = 64;

function slugHash8(target: string, scenarioId: string | null): string {
  return createHash("sha256")
    .update(target)
    .update("\0")
    .update(scenarioId ?? "")
    .digest("hex")
    .slice(0, 8);
}

/**
 * The worker slug names one worker on disk and in `docker ps`. A plain target and
 * scenario id read as `${target}` or `${target}--${scenarioId}`. Anything outside
 * `[a-zA-Z0-9_.-]` is folded to `-` and the result gets a deterministic hash suffix,
 * so two different inputs never share a directory.
 */
export function workerSlug(target: string, scenarioId: string | null): string {
  const candidate = scenarioId === null ? target : `${target}--${scenarioId}`;
  const hasSeparator = target.includes("--") || (scenarioId !== null && scenarioId.includes("--"));
  if (!hasSeparator && SLUG_PATTERN.test(candidate)) return candidate;
  const base = candidate
    .replace(/[^a-zA-Z0-9_.-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[^a-zA-Z0-9]+/, "")
    .slice(0, MAX_HASHED_SLUG_BASE)
    .replace(/[.-]+$/, "");
  return `${base || "w"}-${slugHash8(target, scenarioId)}`;
}

/** Every file one worker owns, all under stateDir/workers/<slug>. */
export function workerPaths(stateDir: string, slug: string): WorkerPaths {
  const root = join(stateDir, "workers", slug);
  const documents = join(root, "documents");
  const dshHome = join(root, "dsh-home");
  return {
    slug,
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
    lockFile: join(stateDir, ".locks", `${slug}.lock`),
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
    throw new Error(`cannot move worker ${state.slug} from ${state.status} to ${next}`);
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

/** Every worker directory name under stateDir/workers, ordered by slug. */
export function listWorkerSlugs(stateDir: string): string[] {
  const workersDir = join(stateDir, "workers");
  if (!existsSync(workersDir)) return [];
  return readdirSync(workersDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
}

/** Every worker state under stateDir/workers, ordered by slug. Archive and locks are never scanned. */
export function listWorkerStates(stateDir: string): WorkerState[] {
  const states: WorkerState[] = [];
  for (const slug of listWorkerSlugs(stateDir)) {
    const state = readWorkerState(workerPaths(stateDir, slug));
    if (state !== null) states.push(state);
  }
  return states.sort((left, right) => left.slug.localeCompare(right.slug));
}

/** Every archive bucket under stateDir/archive, one per slug, as absolute paths. */
export function listArchivedWorkers(stateDir: string): string[] {
  const archiveDir = resolve(stateDir, "archive");
  if (!existsSync(archiveDir)) return [];
  return readdirSync(archiveDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(archiveDir, entry.name))
    .sort((left, right) => left.localeCompare(right));
}

/**
 * Take the per-worker lock. The lock lives under stateDir/.locks and SQLite
 * releases it when the process dies, so an interrupted CLI leaves no stale lock.
 */
export function acquireLock(paths: WorkerPaths, label = paths.root): () => void {
  const lockFile = paths.lockFile;
  mkdirSync(dirname(lockFile), { recursive: true });
  const lock = new DatabaseSync(lockFile, { timeout: 0 });
  try {
    lock.exec("BEGIN IMMEDIATE");
  } catch (error) {
    lock.close();
    throw new UsageError(
      `worker ${label} (${paths.slug}) is busy: another playground command is running on this worker. Wait for it to finish and retry.`,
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
  /** The config file that owns this worker directory. */
  configFile: string;
}

/**
 * Create the worker directories and record the worker as preparing. An existing
 * worker is refused; only a reset may replace it.
 */
export function startWorker(paths: WorkerPaths, identity: WorkerIdentity): WorkerState {
  const existing = readWorkerState(paths);
  if (existing !== null || existsSync(paths.root)) {
    const status = existing !== null ? ` (${existing.status})` : "";
    throw new UsageError(`worker ${paths.slug}${status} already exists; use --reset to rebuild it`);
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
    slug: paths.slug,
    configFile: resolve(identity.configFile),
    target: identity.target,
    scenario: identity.scenarioId,
    status: "preparing",
    containerName: containerName(paths.slug),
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

/**
 * Record that the worker directory is about to move under `archive/`. The archive
 * keeps an honest record: stopped, with the archive timestamp. A missing or
 * unreadable state file is left as is.
 */
export function markArchived(paths: WorkerPaths): WorkerState | null {
  if (!existsSync(paths.stateFile)) return null;
  let current: WorkerState | null;
  try {
    current = readWorkerState(paths);
  } catch {
    return null;
  }
  if (current === null) return null;
  const now = new Date().toISOString();
  const archived: WorkerState = {
    ...current,
    status: "stopped",
    archivedAt: now,
    updatedAt: now,
  };
  writeWorkerState(paths, archived);
  return archived;
}

function requireWorkerState(paths: WorkerPaths): WorkerState {
  const state = readWorkerState(paths);
  if (state === null) throw new Error(`worker ${paths.slug} has no state file`);
  return state;
}
