import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { ConfigError } from "../src/errors.ts";
import {
  acquireLock,
  listArchivedWorkers,
  listWorkerStates,
  markArchived,
  markFailed,
  markRunning,
  markStopped,
  readWorkerState,
  startWorker,
  workerPaths,
  workerSlug,
} from "../src/worker.ts";

const CONFIG = "/repo/playground.config.ts";
const SLUG_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/;

let stateDir: string;

beforeEach(() => {
  stateDir = mkdtempSync(join(tmpdir(), "dsh-playground-test-"));
});

afterEach(() => {
  rmSync(stateDir, { recursive: true, force: true });
});

describe("workerSlug", () => {
  it("uses the target alone for a manual preview and target--scenario for a scenario", () => {
    expect(workerSlug("baseline", null)).toBe("baseline");
    expect(workerSlug("baseline", "s1")).toBe("baseline--s1");
  });

  it("is stable for the same target and scenario", () => {
    expect(workerSlug("baseline", "s1")).toBe(workerSlug("baseline", "s1"));
    expect(workerSlug("我的目标", "场景 一")).toBe(workerSlug("我的目标", "场景 一"));
  });

  it("separates a manual preview from a scenario run of the same target", () => {
    expect(workerSlug("baseline", null)).not.toBe(workerSlug("baseline", "preview"));
  });

  it("separates different targets and different scenarios", () => {
    expect(workerSlug("baseline", "s1")).not.toBe(workerSlug("withPlugin", "s1"));
    expect(workerSlug("baseline", "s1")).not.toBe(workerSlug("baseline", "s2"));
  });

  it("folds unsafe characters, including Chinese, into a readable slug with a hash suffix", () => {
    const slug = workerSlug("我的 目标", null);
    const other = workerSlug("另一个 目标", null);

    expect(slug).toMatch(SLUG_PATTERN);
    expect(slug).toMatch(/^w-[0-9a-f]{8}$/);
    expect(slug).not.toBe(other);
    expect(workerSlug("a/b", null)).toMatch(/^a-b-[0-9a-f]{8}$/);
    expect(workerSlug("a/b", null)).not.toBe(workerSlug("a-b", null));
  });

  it("strips leading non-alphanumeric characters and truncates very long names", () => {
    const long = workerSlug("x".repeat(200), "y".repeat(50));
    const otherLong = workerSlug("x".repeat(200), "z".repeat(50));

    expect(long).toMatch(SLUG_PATTERN);
    expect(long.length).toBeLessThanOrEqual(73);
    expect(long).not.toBe(otherLong);
    expect(workerSlug("--leading", null)).toMatch(SLUG_PATTERN);
    expect(workerSlug("--leading", null)).not.toContain("--leading");
  });

  it("never collides when target or scenario contains --", () => {
    const left = workerSlug("a--b", "c");
    const right = workerSlug("a", "b--c");

    expect(left).not.toBe(right);
    expect(workerSlug("a--b", null)).toMatch(SLUG_PATTERN);
    expect(workerSlug("a", "b--c")).toMatch(SLUG_PATTERN);
  });
});

describe("workerPaths", () => {
  it("lays every worker file under stateDir/workers/<slug> and its lock under .locks", () => {
    const paths = workerPaths(stateDir, "abc123");

    expect(paths.slug).toBe("abc123");
    expect(paths.root).toBe(join(stateDir, "workers", "abc123"));
    expect(paths.lockFile).toBe(join(stateDir, ".locks", "abc123.lock"));
    expect(paths.stateFile).toBe(join(stateDir, "workers", "abc123", "state.json"));
    expect(paths.logFile).toBe(join(stateDir, "workers", "abc123", "web.log"));
    expect(paths.home).toBe(join(stateDir, "workers", "abc123", "home"));
    expect(paths.dshHome).toBe(join(stateDir, "workers", "abc123", "dsh-home"));
    expect(paths.profileHome).toBe(
      join(stateDir, "workers", "abc123", "dsh-home", "profiles", "web"),
    );
    expect(paths.documents).toBe(join(stateDir, "workers", "abc123", "documents"));
    expect(paths.workspace).toBe(
      join(stateDir, "workers", "abc123", "documents", "deepseek-harness", "default-workspace"),
    );
    expect(paths.tmp).toBe(join(stateDir, "workers", "abc123", "tmp"));
    expect(paths.runtime).toBe(join(stateDir, "workers", "abc123", "xdg-runtime"));
  });

  it("keeps no bare slug directory or lock file beside the workers directory", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: null, configFile: CONFIG });
    const release = acquireLock(paths);
    release();

    expect(existsSync(join(stateDir, "abc123"))).toBe(false);
    expect(existsSync(join(paths.root, "abc123.lock"))).toBe(false);
    expect(existsSync(join(stateDir, "workers", "abc123.lock"))).toBe(false);
    expect(existsSync(paths.lockFile)).toBe(true);
    expect(readdirSync(stateDir).sort()).toEqual([".locks", "workers"]);
  });
});

describe("worker state", () => {
  it("records a started worker as preparing with identity fields", () => {
    const paths = workerPaths(stateDir, "abc123");
    const state = startWorker(paths, {
      target: "baseline",
      scenarioId: "s1",
      configFile: CONFIG,
    });

    expect(state.slug).toBe("abc123");
    expect(state.configFile).toBe(CONFIG);
    expect(state.status).toBe("preparing");
    expect(state.target).toBe("baseline");
    expect(state.scenario).toBe("s1");
    expect(state.containerName).toBe("dsh-playground-abc123");
    expect(readWorkerState(paths)).toEqual(state);
  });

  it("records a preview worker with a null scenario", () => {
    const paths = workerPaths(stateDir, "abc123");
    const state = startWorker(paths, {
      target: "baseline",
      scenarioId: null,
      configFile: CONFIG,
    });

    expect(state.scenario).toBeNull();
  });

  it("stores the url when the worker starts serving", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });

    const running = markRunning(paths, "http://127.0.0.1:45123");

    expect(running.status).toBe("running");
    expect(running.url).toBe("http://127.0.0.1:45123");
    expect(readWorkerState(paths)?.url).toBe("http://127.0.0.1:45123");
  });

  it("stores the error when a worker fails to start", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });

    const failed = markFailed(paths, "image not found");

    expect(failed.status).toBe("failed");
    expect(failed.error).toBe("image not found");
    expect(readWorkerState(paths)?.error).toBe("image not found");
  });

  it("stops a worker and keeps its files", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });
    markRunning(paths, "http://127.0.0.1:45123");

    const stopped = markStopped(paths);

    expect(stopped.status).toBe("stopped");
    expect(readWorkerState(paths)?.status).toBe("stopped");
    expect(readWorkerState(paths)?.url).toBe("http://127.0.0.1:45123");
  });

  it("records the archived status and timestamp before the directory moves", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });
    markRunning(paths, "http://127.0.0.1:45123");

    const archived = markArchived(paths);

    expect(archived?.status).toBe("stopped");
    expect(archived?.archivedAt).toBeDefined();
    expect(archived?.url).toBe("http://127.0.0.1:45123");
    expect(readWorkerState(paths)).toEqual(archived);
  });

  it("refuses to restart a stopped worker without a reset", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });
    markStopped(paths);

    expect(() => markRunning(paths, "http://127.0.0.1:45123")).toThrow(/cannot move worker/);
  });

  it("refuses to start a worker that already exists", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });

    expect(() =>
      startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG }),
    ).toThrow(/--reset/);
  });

  it("creates every worker directory and makes the runtime directory private", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });

    for (const directory of [
      paths.home,
      paths.dshHome,
      paths.documents,
      paths.workspace,
      paths.tmp,
    ]) {
      expect(existsSync(directory)).toBe(true);
      expect(statSync(directory).isDirectory()).toBe(true);
    }
    expect(statSync(paths.runtime).mode & 0o777).toBe(0o700);
  });

  it("starts a worker again after its directory was removed", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });
    markStopped(paths);
    rmSync(paths.root, { recursive: true, force: true });

    const restarted = startWorker(paths, {
      target: "baseline",
      scenarioId: "s1",
      configFile: CONFIG,
    });

    expect(restarted.status).toBe("preparing");
    expect(readWorkerState(paths)?.status).toBe("preparing");
  });

  it("refuses a start when a directory exists without a state file", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });
    rmSync(paths.stateFile, { force: true });

    expect(() =>
      startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG }),
    ).toThrow(/--reset/);
  });

  it("replaces the state file atomically and leaves no temporary files behind", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });
    markRunning(paths, "http://127.0.0.1:45123");

    expect(listWorkerStates(stateDir)).toHaveLength(1);
    expect(readWorkerState(paths)?.status).toBe("running");
    expect(readdirSync(paths.root).filter((entry) => entry.endsWith(".tmp"))).toEqual([]);
  });

  it("keeps state.json atomic on the stopped transition and readable back", () => {
    const paths = workerPaths(stateDir, "abc123");
    const initial = startWorker(paths, {
      target: "baseline",
      scenarioId: "s1",
      configFile: CONFIG,
    });
    writeFileSync(paths.stateFile, `${JSON.stringify(initial, null, 2)}\n`, "utf8");
    expect(readWorkerState(paths)).toEqual(initial);

    const stopped = markStopped(paths);
    expect(stopped.status).toBe("stopped");
    expect(readWorkerState(paths)).toEqual(stopped);
    expect(readdirSync(paths.root).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  it("wraps a corrupt state file in ConfigError so CLI reports a CONFIG exit 1", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1", configFile: CONFIG });
    writeFileSync(paths.stateFile, "{ not valid json", "utf8");

    expect(() => readWorkerState(paths)).toThrow(ConfigError);
  });

  it("rejects a state file that does not match the current shape", () => {
    const paths = workerPaths(stateDir, "abc123");
    mkdirSync(paths.root, { recursive: true });
    writeFileSync(
      paths.stateFile,
      JSON.stringify({
        key: "abc123",
        target: "baseline",
        scenario: null,
        status: "running",
        containerName: "dsh-playground-abc123",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
      "utf8",
    );

    expect(() => readWorkerState(paths)).toThrow(ConfigError);
  });
});

describe("listWorkerStates", () => {
  it("returns an empty list when no worker was started", () => {
    expect(listWorkerStates(stateDir)).toEqual([]);
  });

  it("returns every worker state ordered by slug", () => {
    const first = workerPaths(stateDir, "aaa111");
    const second = workerPaths(stateDir, "bbb222");
    startWorker(first, { target: "baseline", scenarioId: null, configFile: CONFIG });
    startWorker(second, { target: "withPlugin", scenarioId: "s1", configFile: CONFIG });
    markRunning(second, "http://127.0.0.1:45123");

    const states = listWorkerStates(stateDir);

    expect(states.map((state) => state.slug)).toEqual(["aaa111", "bbb222"]);
    expect(states.map((state) => state.status)).toEqual(["preparing", "running"]);
  });

  it("never scans archive or locks", () => {
    const paths = workerPaths(stateDir, "baseline");
    startWorker(paths, { target: "baseline", scenarioId: null, configFile: CONFIG });
    const archived = join(stateDir, "archive", "baseline", "2026-12-30T09-30-00-123Z");
    mkdirSync(archived, { recursive: true });
    writeFileSync(
      join(archived, "state.json"),
      JSON.stringify({
        slug: "baseline",
        configFile: CONFIG,
        target: "baseline",
        scenario: null,
        status: "stopped",
        containerName: "dsh-playground-baseline",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
      "utf8",
    );
    mkdirSync(join(stateDir, ".locks"), { recursive: true });
    writeFileSync(join(stateDir, ".locks", "other.lock"), "", "utf8");

    const states = listWorkerStates(stateDir);

    expect(states.map((state) => state.slug)).toEqual(["baseline"]);
    expect(listArchivedWorkers(stateDir)).toEqual([join(stateDir, "archive", "baseline")]);
  });
});

describe("listArchivedWorkers", () => {
  it("returns one bucket per archived slug and nothing when there is no archive", () => {
    expect(listArchivedWorkers(stateDir)).toEqual([]);
    mkdirSync(join(stateDir, "archive", "zeta", "2026-12-30T09-30-00-123Z"), { recursive: true });
    mkdirSync(join(stateDir, "archive", "alpha", "2026-12-30T09-30-00-123Z"), { recursive: true });

    expect(listArchivedWorkers(stateDir)).toEqual([
      join(stateDir, "archive", "alpha"),
      join(stateDir, "archive", "zeta"),
    ]);
  });
});

describe("acquireLock", () => {
  it("refuses a second holder with UsageError and lets the first release", () => {
    const paths = workerPaths(stateDir, "abc123");
    const release = acquireLock(paths);

    expect(() => acquireLock(paths, 'target "dev"')).toThrow(/busy.*Wait for it to finish/);

    release();

    const secondRelease = acquireLock(paths);
    secondRelease();
  });

  it("keeps the lock file so a waiter cannot pick up a fresh one", () => {
    const paths = workerPaths(stateDir, "abc123");
    const release = acquireLock(paths);
    release();

    expect(existsSync(paths.lockFile)).toBe(true);
  });

  it("releases the lock when the holder throws", () => {
    const paths = workerPaths(stateDir, "abc123");

    expect(() => {
      const release = acquireLock(paths);
      try {
        throw new Error("boom");
      } finally {
        release();
      }
    }).toThrow("boom");

    const release = acquireLock(paths);
    release();
  });
});
