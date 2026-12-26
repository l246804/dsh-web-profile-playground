import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { parsePlaygroundConfig } from "../src/config.ts";
import { findDshUrl, normalizeDshUrl, seedWorkspace } from "../src/prepare.ts";
import { parseScenario } from "../src/scenario.ts";
import { startWorker, workerPaths } from "../src/worker.ts";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dsh-playground-prepare-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("seedWorkspace", () => {
  it("writes inline files and asset copies into the worker workspace and home", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "asset.txt"), "from disk");
    mkdirSync(join(dir, "home-asset"), { recursive: true });
    writeFileSync(join(dir, "home-asset", "note.txt"), "home text");
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: ["docker"] }, targets: { baseline: {} } },
      join(dir, "playground.config.ts"),
    );
    const scenario = parseScenario(
      {
        id: "s1",
        steps: [{ text: "look" }],
        rubric: "works",
        workspace: {
          files: { "notes/a.txt": "hello" },
          assets: {
            "asset.txt": "asset.txt",
            "home-asset/note.txt": { source: "home-asset/note.txt", root: "home" },
          },
        },
      },
      join(dir, "scenario.ts"),
    );
    const paths = workerPaths(config.runtime.stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });

    seedWorkspace(config, scenario, paths);

    expect(readFileSync(join(paths.workspace, "notes/a.txt"), "utf8")).toBe("hello");
    expect(readFileSync(join(paths.workspace, "asset.txt"), "utf8")).toBe("from disk");
    expect(readFileSync(join(paths.home, "home-asset/note.txt"), "utf8")).toBe("home text");
  });

  it("rejects a path that escapes the workspace root", () => {
    const dir = tempDir();
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: ["docker"] }, targets: { baseline: {} } },
      join(dir, "playground.config.ts"),
    );
    const scenario = parseScenario(
      {
        id: "s1",
        steps: [{ text: "look" }],
        rubric: "works",
        workspace: { files: { "../escape": "x" } },
      },
      join(dir, "scenario.ts"),
    );
    const paths = workerPaths(config.runtime.stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: "s1" });

    expect(() => seedWorkspace(config, scenario, paths)).toThrow(/escapes/);
    expect(existsSync(join(dir, "escape"))).toBe(false);
  });
});

describe("dsh URL helpers", () => {
  it("finds the URL on the dsh web log line", () => {
    expect(findDshUrl("noise\ndsh web: http://10.0.0.5:8080/?token=abc\nmore")).toBe(
      "http://10.0.0.5:8080/?token=abc",
    );
    expect(findDshUrl("noise")).toBeNull();
  });

  it("maps the URL to the loopback host port", () => {
    expect(normalizeDshUrl("http://10.0.0.5:8080/?token=abc", 45123)).toBe(
      "http://127.0.0.1:45123/?token=abc",
    );
  });
});
