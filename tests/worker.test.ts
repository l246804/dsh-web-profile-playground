import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { ConfigError } from "../src/errors.ts";
import {
  acquireLock,
  listWorkerStates,
  markFailed,
  markRunning,
  markStopped,
  readWorkerState,
  startWorker,
  workerKey,
  workerPaths,
} from "../src/worker.ts";

const CONFIG = "/repo/playground.config.ts";

let stateDir: string;

beforeEach(() => {
  stateDir = mkdtempSync(join(tmpdir(), "dsh-playground-test-"));
});

afterEach(() => {
  rmSync(stateDir, { recursive: true, force: true });
});

describe("workerKey", () => {
  it("is stable for the same config, target and scenario", () => {
    const first = workerKey(CONFIG, "baseline", "s1");
    const second = workerKey(CONFIG, "baseline", "s1");

    expect(first).toBe(second);
    expect(first).toHaveLength(12);
    expect(first).toMatch(/^[0-9a-f]{12}$/);
  });

  it("separates a manual preview from a scenario run of the same target", () => {
    const preview = workerKey(CONFIG, "baseline", null);
    const scenario = workerKey(CONFIG, "baseline", "s1");

    expect(preview).not.toBe(scenario);
  });

  it("never collides a manual preview with a scenario named preview", () => {
    expect(workerKey(CONFIG, "baseline", null)).not.toBe(workerKey(CONFIG, "baseline", "preview"));
  });

  it("separates different targets and different scenarios", () => {
    expect(workerKey(CONFIG, "baseline", "s1")).not.toBe(workerKey(CONFIG, "withPlugin", "s1"));
    expect(workerKey(CONFIG, "baseline", "s1")).not.toBe(workerKey(CONFIG, "baseline", "s2"));
  });

  it("changes with the config file location", () => {
    expect(workerKey("/repo/a/playground.config.ts", "baseline", null)).not.toBe(
      workerKey("/repo/b/playground.config.ts", "baseline", null),
    );
  });
});

describe("workerPaths", () => {
  it("puts every worker file under stateDir/<key>", () => {
    const paths = workerPaths(stateDir, "abc123");

    expect(paths.root).toBe(join(stateDir, "abc123"));
    expect(paths.stateFile).toBe(join(stateDir, "abc123", "state.json"));
    expect(paths.logFile).toBe(join(stateDir, "abc123", "web.log"));
    expect(paths.home).toBe(join(stateDir, "abc123", "home"));
    expect(paths.dshHome).toBe(join(stateDir, "abc123", "dsh-home"));
    expect(paths.profileHome).toBe(join(stateDir, "abc123", "dsh-home", "profiles", "web"));
    expect(paths.documents).toBe(join(stateDir, "abc123", "documents"));
    expect(paths.workspace).toBe(
      join(stateDir, "abc123", "documents", "deepseek-harness", "default-workspace"),
    );
    expect(paths.tmp).toBe(join(stateDir, "abc123", "tmp"));
    expect(paths.runtime).toBe(join(stateDir, "abc123", "xdg-runtime"));
  });
});

describe("worker state", () => {
  it("records a started worker as preparing", () => {
    const paths = workerPaths(stateDir, "abc123");
    const state = startWorker(paths, { target: "baseline", scenarioId: "s1" });

    expect(state.status).toBe("preparing");
    expect(state.target).toBe("baseline");
    expect(state.scenario).toBe("s1");
    expect(state.containerName).toBe("dsh-playground-abc123");
    expect(state.version).toBe(1);
    expect(readWorkerState(paths)).toEqual(state);
  });

  it("records a preview worker with a null scenario", () => {
    const paths = workerPaths(stateDir, "abc123");
    const state = startWorker(paths, { target: "baseline", scenarioId: null });

    expect(state.scenario).toBeNull();
  });

  it("stores the url when the worker starts serving", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });

    const running = markRunning(paths, "http://127.0.0.1:45123");

    expect(running.status).toBe("running");
    expect(running.url).toBe("http://127.0.0.1:45123");
    expect(readWorkerState(paths)?.url).toBe("http://127.0.0.1:45123");
  });

  it("stores the error when a worker fails to start", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });

    const failed = markFailed(paths, "image not found");

    expect(failed.status).toBe("failed");
    expect(failed.error).toBe("image not found");
    expect(readWorkerState(paths)?.error).toBe("image not found");
  });

  it("stops a worker and keeps its files", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });
    markRunning(paths, "http://127.0.0.1:45123");

    const stopped = markStopped(paths);

    expect(stopped.status).toBe("stopped");
    expect(readWorkerState(paths)?.status).toBe("stopped");
    expect(readWorkerState(paths)?.url).toBe("http://127.0.0.1:45123");
  });

  it("refuses to restart a stopped worker without a reset", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });
    markStopped(paths);

    expect(() => markRunning(paths, "http://127.0.0.1:45123")).toThrow(/cannot move worker/);
  });

  it("refuses to start a worker that already exists", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });

    expect(() => startWorker(paths, { target: "baseline", scenarioId: "s1" })).toThrow(/--reset/);
  });

  it("creates every worker directory and makes the runtime directory private", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });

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
    startWorker(paths, { target: "baseline", scenarioId: "s1" });
    markStopped(paths);
    rmSync(paths.root, { recursive: true, force: true });

    const restarted = startWorker(paths, { target: "baseline", scenarioId: "s1" });

    expect(restarted.status).toBe("preparing");
    expect(readWorkerState(paths)?.status).toBe("preparing");
  });

  it("refuses a start when a directory exists without a state file", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });
    rmSync(paths.stateFile, { force: true });

    expect(() => startWorker(paths, { target: "baseline", scenarioId: "s1" })).toThrow(/--reset/);
  });

  it("replaces the state file atomically and leaves no temporary files behind", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });
    markRunning(paths, "http://127.0.0.1:45123");

    expect(listWorkerStates(stateDir)).toHaveLength(1);
    expect(readWorkerState(paths)?.status).toBe("running");
    expect(readdirSync(paths.root).filter((entry) => entry.endsWith(".tmp"))).toEqual([]);
  });

  it("keeps state.json atomic on the stopped transition and readable back", () => {
    const paths = workerPaths(stateDir, "abc123");
    const initial = startWorker(paths, { target: "baseline", scenarioId: "s1" });
    writeFileSync(paths.stateFile, `${JSON.stringify(initial, null, 2)}\n`, "utf8");
    expect(readWorkerState(paths)).toEqual(initial);

    const stopped = markStopped(paths);
    expect(stopped.status).toBe("stopped");
    expect(readWorkerState(paths)).toEqual(stopped);
    expect(readdirSync(paths.root).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  it("reads back a valid state file", () => {
    const paths = workerPaths(stateDir, "abc123");
    const state = startWorker(paths, { target: "baseline", scenarioId: "s1" });
    writeFileSync(paths.stateFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");

    expect(readWorkerState(paths)).toEqual(state);
  });

  it("wraps a corrupt state file in ConfigError so CLI reports a CONFIG exit 1", () => {
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });
    writeFileSync(paths.stateFile, "{ not valid json", "utf8");

    expect(() => readWorkerState(paths)).toThrow(ConfigError);
  });
});

describe("listWorkerStates", () => {
  it("returns an empty list when no worker was started", () => {
    expect(listWorkerStates(stateDir)).toEqual([]);
  });

  it("returns every worker state ordered by key", () => {
    const first = workerPaths(stateDir, "aaa111");
    const second = workerPaths(stateDir, "bbb222");
    startWorker(first, { target: "baseline", scenarioId: null });
    startWorker(second, { target: "withPlugin", scenarioId: "s1" });
    markRunning(second, "http://127.0.0.1:45123");

    const states = listWorkerStates(stateDir);

    expect(states.map((state) => state.key)).toEqual(["aaa111", "bbb222"]);
    expect(states.map((state) => state.status)).toEqual(["preparing", "running"]);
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

    expect(existsSync(`${paths.root}.lock`)).toBe(true);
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
