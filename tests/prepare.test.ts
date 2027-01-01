import { createServer } from "node:http";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { parse as parseYaml } from "yaml";

import { parsePlaygroundConfig, type ResolvedPlaygroundConfig } from "../src/config.ts";
import { ConfigError, UsageError } from "../src/errors.ts";
import {
  archiveWorkerDir,
  cleanWorkers,
  extractStartupWarnings,
  findDshUrl,
  normalizeDshUrl,
  prepareWorker,
  seedWorkspace,
  stopWorker,
  waitForHttpReady,
} from "../src/prepare.ts";
import { parseScenario } from "../src/scenario.ts";
import { mergeSeeds } from "../src/seed.ts";
import {
  acquireLock,
  markRunning,
  readWorkerState,
  startWorker,
  workerPaths,
} from "../src/worker.ts";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dsh-playground-prepare-"));
  tempDirs.push(dir);
  return dir;
}

function forceRemove(target: string): void {
  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (stat === undefined) return;
  if (stat.isDirectory()) {
    chmodSync(target, 0o755);
    for (const entry of readdirSync(target)) forceRemove(join(target, entry));
    rmdirSync(target);
    return;
  }
  rmSync(target, { force: true });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) forceRemove(dir);
});

function writeExecutable(file: string, content: string): string {
  writeFileSync(file, content, { mode: 0o755 });
  return file;
}

function writeFakeDsh(dir: string, logFile: string): string {
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(args) + "\\n");
if (args[0] === "--version") { console.log("0.4.0"); process.exit(0); }
if (args[0] === "plugin") {
  if (args.includes("install")) {
    const target = path.join(process.env.DSH_HOME, "profiles", "web");
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, "cordis.patch.yml"), "# template\\n[]\\n");
  }
  process.exit(0);
}
process.exit(0);
`;
  return writeExecutable(join(dir, "dsh"), script);
}

export function fakeDockerScript(): string {
  return `#!/usr/bin/env node
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("Docker version 99.0.0"); process.exit(0); }
if (args[0] === "image" && args[1] === "inspect") process.exit(0);
if (args[0] === "run") {
  const at = args.indexOf("--entrypoint");
  const ep = at >= 0 ? args[at + 1] : undefined;
  if (ep === "pnpm" || ep === "dsh") {
    console.log(ep === "pnpm" ? "10.28.0" : "0.4.0");
    process.exit(0);
  }
  if (ep === "sh") {
    const cmdIdx = args.indexOf("-c");
    let script = args[cmdIdx + 1];
    let dshHome = "";
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-v" && args[i + 1].endsWith(":/dsh/dsh-home:rw")) dshHome = args[i + 1].split(":")[0];
    }
    if (!dshHome) { console.error("missing dshHome mount"); process.exit(3); }
    if (process.env.DSH_BIN) script = script.replaceAll("dsh plugin", process.env.DSH_BIN + " plugin");
    const env = { ...process.env, DSH_HOME: dshHome };
    try {
      execSync(script, { shell: "/bin/sh", env, stdio: "pipe" });
      process.exit(0);
    } catch (e) {
      console.error(String(e.stdout || "") + String(e.stderr || ""));
      process.exit(1);
    }
  }
  console.log("fake-container-id");
  process.exit(0);
}
if (args[0] === "logs") { console.log("noise"); console.log("dsh web: http://10.0.0.5:8080/?token=abc"); process.exit(0); }
if (args[0] === "inspect") { console.log("true"); process.exit(0); }
process.exit(0);
`;
}

function writeFakeDocker(dir: string): string {
  return writeExecutable(join(dir, "fake-docker"), fakeDockerScript());
}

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
          },
        },
        dshHome: {
          assets: {
            "dsh-asset/note.txt": { source: "home-asset/note.txt", readonly: true },
          },
        },
        home: { files: { ".bashrc": "export TEST_HOME=1\n" } },
      },
      join(dir, "scenario.ts"),
    );
    const paths = workerPaths(config.runtime.stateDir, "abc123");
    startWorker(paths, {
      target: "baseline",
      scenarioId: "s1",
      configFile: config.configFile,
    });

    seedWorkspace(config, mergeSeeds(config.targets.baseline, scenario), paths);

    expect(readFileSync(join(paths.workspace, "notes/a.txt"), "utf8")).toBe("hello");
    expect(readFileSync(join(paths.workspace, "asset.txt"), "utf8")).toBe("from disk");
    expect(readFileSync(join(paths.dshHome, "dsh-asset/note.txt"), "utf8")).toBe("home text");
    expect(readFileSync(join(paths.home, ".bashrc"), "utf8")).toBe("export TEST_HOME=1\n");
  });

  it("seeds target workspace, dshHome and profileHome files even without a scenario", async () => {
    const dir = tempDir();
    const fakeDocker = writeFakeDocker(dir);
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: [fakeDocker] },
        targets: {
          baseline: {
            workspace: { files: { "target.md": "from target" } },
            dshHome: { files: { ".env": "DEEPSEEK_API_KEY=secret" } },
            profileHome: { files: { "notes.txt": "profile note" } },
          },
        },
      },
      join(dir, "playground.config.ts"),
    );
    const server = createServer((_req, res) => {
      res.statusCode = 200;
      res.end("ok");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address();
    const port = typeof addr === "object" && addr !== null ? addr.port : 0;
    const previous = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      const result = await prepareWorker({
        config,
        target: "baseline",
        hostPort: port,
        timeoutMs: 3000,
      });
      expect(readFileSync(join(result.paths.workspace, "target.md"), "utf8")).toBe("from target");
      expect(readFileSync(join(result.paths.dshHome, ".env"), "utf8")).toBe(
        "DEEPSEEK_API_KEY=secret",
      );
      expect(readFileSync(join(result.paths.profileHome, "notes.txt"), "utf8")).toBe(
        "profile note",
      );
    } finally {
      if (previous === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = previous;
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it("copies a directory asset recursively", () => {
    const dir = tempDir();
    mkdirSync(join(dir, "tree", "nested"), { recursive: true });
    writeFileSync(join(dir, "tree", "nested", "a.txt"), "tree text");
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: ["docker"] },
        targets: { baseline: { workspace: { assets: { tree: "tree" } } } },
      },
      join(dir, "playground.config.ts"),
    );
    const paths = workerPaths(config.runtime.stateDir, "abc123");
    startWorker(paths, {
      target: "baseline",
      scenarioId: null,
      configFile: config.configFile,
    });

    seedWorkspace(config, mergeSeeds(config.targets.baseline), paths);

    expect(readFileSync(join(paths.workspace, "tree", "nested", "a.txt"), "utf8")).toBe(
      "tree text",
    );
  });

  it("dereferences symlinks inside readonly assets so host files never become read-only", () => {
    const dir = tempDir();
    mkdirSync(join(dir, "tree"), { recursive: true });
    writeFileSync(join(dir, "host-secret.txt"), "host content");
    chmodSync(join(dir, "host-secret.txt"), 0o644);
    symlinkSync(join(dir, "host-secret.txt"), join(dir, "tree", "link.txt"));
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: ["docker"] },
        targets: {
          baseline: { workspace: { assets: { copied: { source: "tree", readonly: true } } } },
        },
      },
      join(dir, "playground.config.ts"),
    );
    const paths = workerPaths(config.runtime.stateDir, "abc123");
    startWorker(paths, {
      target: "baseline",
      scenarioId: null,
      configFile: config.configFile,
    });

    seedWorkspace(config, mergeSeeds(config.targets.baseline), paths);

    expect(statSync(join(dir, "host-secret.txt")).mode & 0o777).toBe(0o644);
    expect(statSync(join(paths.workspace, "copied", "link.txt")).mode & 0o777).toBe(0o444);
    expect(readFileSync(join(paths.workspace, "copied", "link.txt"), "utf8")).toBe("host content");
  });

  it("rejects a path that escapes the workspace root when parsing the scenario", () => {
    const dir = tempDir();
    expect(() =>
      parseScenario(
        {
          id: "s1",
          steps: [{ text: "look" }],
          rubric: "works",
          workspace: { files: { "../escape": "x" } },
        },
        join(dir, "scenario.ts"),
      ),
    ).toThrow(/escapes/);
    expect(existsSync(join(dir, "escape"))).toBe(false);
  });
});

describe("profile setup and patch layers", () => {
  it("installs tarballs and writes the profile and home patch layers via prepareWorker", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "plugin.tgz"), "fake tarball");
    const logFile = join(dir, "dsh-calls.log");
    const fakeDsh = writeFakeDsh(dir, logFile);
    const fakeDocker = writeFakeDocker(dir);
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: [fakeDocker] },
        targets: {
          baseline: {
            profile: {
              packages: ["./plugin.tgz"],
              patch: [
                { id: "workspace-controller", config: { documentsDirectory: "/custom" } },
                { id: "agent-default-model", config: { model: "x" } },
              ],
            },
            home: { files: { ".env": "DEEPSEEK_API_KEY=secret" } },
          },
        },
      },
      join(dir, "playground.config.ts"),
    );
    const server = createServer((_req, res) => {
      res.statusCode = 200;
      res.end("ok");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address();
    const port = typeof addr === "object" && addr !== null ? addr.port : 0;
    const previous = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      const { paths } = await prepareWorker({
        config,
        target: "baseline",
        hostPort: port,
        timeoutMs: 3000,
      });
      const setupLog = readFileSync(logFile, "utf8");
      expect(setupLog).toContain('"plugin","--profile","web","install"');
      const homePatchText = readFileSync(join(paths.dshHome, "cordis.patch.yml"), "utf8");
      expect(homePatchText.trimStart().startsWith("- id:")).toBe(true);
      const homePatch = parseYaml(homePatchText) as Array<{ id: string }>;
      expect(homePatch.map((row) => row.id)).toEqual(["hmr", "client-hmr"]);

      const profilePatchText = readFileSync(join(paths.profileHome, "cordis.patch.yml"), "utf8");
      expect(profilePatchText.trimStart().startsWith("- id:")).toBe(true);
      expect(parseYaml(profilePatchText)).toEqual([
        { id: "workspace-controller", config: { documentsDirectory: "/custom" } },
        { id: "agent-default-model", config: { model: "x" } },
      ]);
    } finally {
      if (previous === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = previous;
      await new Promise<void>((r) => server.close(() => r()));
    }

    const calls = readFileSync(logFile, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as string[]);
    expect(calls.some((args) => args.includes("install"))).toBe(true);
    expect(
      calls.some(
        (args) =>
          args.includes("add") &&
          args.some((arg) => arg.startsWith("/dsh/dsh-home/.playground-packages/")),
      ),
    ).toBe(true);
  });

  it("keeps every isolation row in the home layer when the user does not override it", async () => {
    const dir = tempDir();
    const logFile = join(dir, "dsh-calls.log");
    const fakeDsh = writeFakeDsh(dir, logFile);
    const fakeDocker = writeFakeDocker(dir);
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: [fakeDocker] }, targets: { baseline: {} } },
      join(dir, "playground.config.ts"),
    );
    const server = createServer((_req, res) => {
      res.statusCode = 200;
      res.end("ok");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address();
    const port = typeof addr === "object" && addr !== null ? addr.port : 0;
    const previous = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      const { paths } = await prepareWorker({
        config,
        target: "baseline",
        hostPort: port,
        timeoutMs: 3000,
      });
      const homePatch = parseYaml(
        readFileSync(join(paths.dshHome, "cordis.patch.yml"), "utf8"),
      ) as Array<{
        id: string;
      }>;
      expect(homePatch.map((row) => row.id)).toEqual(["hmr", "client-hmr", "workspace-controller"]);
    } finally {
      if (previous === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = previous;
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});

describe("archiveWorkerDir", () => {
  it("moves the old worker directory under archive and keeps its evidence", () => {
    const stateDir = tempDir();
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, {
      target: "baseline",
      scenarioId: null,
      configFile: join(stateDir, "playground.config.ts"),
    });
    markRunning(paths, "http://127.0.0.1:45123");
    writeFileSync(join(paths.home, "evidence.txt"), "old evidence");

    const archived = archiveWorkerDir(stateDir, "abc123", paths);

    expect(archived).not.toBeNull();
    expect(archived?.startsWith(join(stateDir, "archive", "abc123") + "/")).toBe(true);
    expect(archived?.split("/").at(-1)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z/);
    expect(readFileSync(join(archived ?? "", "home", "evidence.txt"), "utf8")).toBe("old evidence");
    const archivedState = JSON.parse(readFileSync(join(archived ?? "", "state.json"), "utf8")) as {
      status: string;
      archivedAt?: string;
      url?: string;
    };
    expect(archivedState.status).toBe("stopped");
    expect(archivedState.archivedAt).toBeDefined();
    expect(archivedState.url).toBe("http://127.0.0.1:45123");
    expect(existsSync(paths.root)).toBe(false);
    expect(readWorkerState(paths)).toBeNull();
  });

  it("returns null when the worker directory does not exist", () => {
    const stateDir = tempDir();
    expect(archiveWorkerDir(stateDir, "abc123", workerPaths(stateDir, "abc123"))).toBeNull();
  });

  it("archives a tree containing read-only assets intact", () => {
    const stateDir = tempDir();
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, {
      target: "baseline",
      scenarioId: null,
      configFile: join(stateDir, "playground.config.ts"),
    });
    writeFileSync(join(paths.workspace, "locked.txt"), "readonly evidence");
    chmodSync(join(paths.workspace, "locked.txt"), 0o444);
    chmodSync(paths.workspace, 0o555);

    const archived = archiveWorkerDir(stateDir, "abc123", paths);

    expect(archived).not.toBeNull();
    expect(
      readFileSync(
        join(archived ?? "", "documents", "deepseek-harness", "default-workspace", "locked.txt"),
        "utf8",
      ),
    ).toBe("readonly evidence");
    chmodSync(join(archived ?? "", "documents", "deepseek-harness", "default-workspace"), 0o755);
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

  it("keeps a non-loopback public host and rewrites only the port", () => {
    expect(normalizeDshUrl("http://10.0.0.5:8080/?token=abc", 45123, "192.168.9.100")).toBe(
      "http://192.168.9.100:45123/?token=abc",
    );
    expect(normalizeDshUrl("http://192.168.9.100:45123/?token=abc", 45123, "192.168.9.100")).toBe(
      "http://192.168.9.100:45123/?token=abc",
    );
  });

  it("collects DSH startup warnings and failed plugin activation lines", () => {
    const log = [
      "dsh: initialized profile web",
      "dsh: warning: 2 entries did not activate",
      'team-review-toolkit (team-review-toolkit): Error: cannot get property "tools" without inject',
      "broken-import (pkg-broken): failed to import: ModuleNotFoundError: Cannot find package 'pkg-broken'",
      "waiting-plugin (pkg-waiting): pending (waiting for service: tools)",
      "    at new apply (file:///dsh/home/index.js:10:7)",
      "dsh web: http://10.0.0.5:8080/?token=abc",
    ].join("\n");
    expect(extractStartupWarnings(log)).toEqual([
      "dsh: warning: 2 entries did not activate",
      'team-review-toolkit (team-review-toolkit): Error: cannot get property "tools" without inject',
      "broken-import (pkg-broken): failed to import: ModuleNotFoundError: Cannot find package 'pkg-broken'",
      "waiting-plugin (pkg-waiting): pending (waiting for service: tools)",
    ]);
  });
});

describe("waitForHttpReady", () => {
  it("accepts any HTTP response, including a redirect", async () => {
    const server = createServer((_request, response) => {
      response.statusCode = 303;
      response.setHeader("location", "/");
      response.end();
    });
    await new Promise<void>((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    try {
      expect(await waitForHttpReady(`http://127.0.0.1:${port}/`, 2000)).toBe(true);
    } finally {
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });

  it("returns false when the timeout runs out", async () => {
    const fetchImpl = (async () => {
      throw new Error("connection refused");
    }) as unknown as typeof fetch;
    expect(await waitForHttpReady("http://127.0.0.1:1/", 60, fetchImpl)).toBe(false);
  });

  it("merges docker logs stdout and stderr by --timestamps so warnings precede the URL line", async () => {
    const dir = tempDir();
    const logsScript =
      `if (args[0] === "logs") { ` +
      `if (args.includes("--timestamps")) { ` +
      `process.stdout.write("2026-12-29T10:00:05.000Z dsh web: http://172.17.0.5:8080/?token=abc\\n"); ` +
      `process.stderr.write("2026-12-29T10:00:04.000Z dsh: warning: 1 entry did not activate\\n2026-12-29T10:00:04.500Z broken (pkg-broken): failed to import: ModuleNotFoundError\\n"); ` +
      `} process.exit(0); }`;
    const dockerCode = fakeDockerScript().replace(
      /if \(args\[0\] === "logs"\)[^\n]+\n/,
      `${logsScript}\n`,
    );
    const fakeDocker = writeExecutable(join(dir, "fake-docker"), dockerCode);
    const server = createServer((_req, res) => {
      res.statusCode = 200;
      res.end("ok");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address();
    const port = typeof addr === "object" && addr !== null ? addr.port : 0;
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: [fakeDocker], stateDir: "state" }, targets: { baseline: {} } },
      join(dir, "playground.config.ts"),
    );
    const prevPath = process.env.PATH;
    const prevDsh = process.env.DSH_BIN;
    process.env.PATH = `${dir}:${prevPath ?? ""}`;
    process.env.DSH_BIN = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    try {
      const result = await prepareWorker({
        config,
        target: "baseline",
        hostPort: port,
        timeoutMs: 3000,
      });
      const logLines = readFileSync(result.paths.logFile, "utf8").trim().split("\n");
      expect(logLines[0]).toBe("dsh: warning: 1 entry did not activate");
      expect(logLines[2]).toContain("dsh web:");
      expect(result.warnings).toEqual([
        "dsh: warning: 1 entry did not activate",
        "broken (pkg-broken): failed to import: ModuleNotFoundError",
      ]);
    } finally {
      process.env.PATH = prevPath ?? "";
      if (prevDsh === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = prevDsh;
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});

describe("prepareWorker with a fake container command", () => {
  it("waits for an HTTP response, records the URL, and archives on reset", async () => {
    const dir = tempDir();
    const fakeDocker = writeFakeDocker(dir);
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    writeFileSync(join(dir, "playground.config.mjs"), "export default {};\n");
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: [fakeDocker], stateDir: "state" },
        targets: { baseline: {} },
      },
      join(dir, "playground.config.ts"),
    );
    const server = createServer((_request, response) => {
      response.statusCode = 200;
      response.end("ok");
    });
    await new Promise<void>((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    const previousPath = process.env.PATH;
    const previousDshBin = process.env.DSH_BIN;
    process.env.PATH = `${dir}:${previousPath ?? ""}`;
    process.env.DSH_BIN = fakeDsh;
    try {
      const first = await prepareWorker({
        config,
        target: "baseline",
        hostPort: port,
        timeoutMs: 5000,
      });

      expect(first.state.status).toBe("running");
      expect(first.url).toBe(`http://127.0.0.1:${port}/?token=abc`);
      expect(readWorkerState(first.paths)?.url).toBe(first.url);
      await expect(
        prepareWorker({ config, target: "baseline", hostPort: port, timeoutMs: 5000 }),
      ).rejects.toThrow(/--reset/);

      writeFileSync(join(first.paths.home, "sessions.json"), "old session");
      const reset = await prepareWorker({
        config,
        target: "baseline",
        hostPort: port,
        timeoutMs: 5000,
        reset: true,
      });

      expect(reset.archiveDir).toBeDefined();
      expect(readFileSync(join(reset.archiveDir ?? "", "home", "sessions.json"), "utf8")).toBe(
        "old session",
      );
      expect(existsSync(join(reset.paths.home, "sessions.json"))).toBe(false);
      expect(reset.state.status).toBe("running");

      const stopped = await stopWorker(config, reset.state.target, reset.state.scenario);
      expect(stopped.status).toBe("stopped");
      expect((await stopWorker(config, reset.state.target, reset.state.scenario)).status).toBe(
        "stopped",
      );
    } finally {
      process.env.PATH = previousPath;
      if (previousDshBin === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = previousDshBin;
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });

  it("validates sources, packages and env variables before touching containers or archiving", async () => {
    const dir = tempDir();
    const logFile = join(dir, "docker-calls.log");
    const fakeDocker = writeExecutable(
      join(dir, "fake-docker"),
      `#!/usr/bin/env node
const fs = require("node:fs");
fs.appendFileSync(${JSON.stringify(logFile)}, process.argv.slice(2).join(" ") + "\\n");
process.exit(0);
`,
    );
    writeFileSync(join(dir, "playground.config.mjs"), "export default {};\n");

    const makeConfig = (targets: Record<string, unknown>) =>
      parsePlaygroundConfig(
        { runtime: { containerCommand: [fakeDocker], stateDir: "state" }, targets },
        join(dir, "playground.config.ts"),
      );

    await expect(prepareWorker({ config: makeConfig({}), target: "missing" })).rejects.toThrow(
      /unknown target/,
    );

    await expect(
      prepareWorker({
        config: makeConfig({ badAsset: { workspace: { assets: { "a.txt": "./missing.txt" } } } }),
        target: "badAsset",
      }),
    ).rejects.toThrow(ConfigError);

    await expect(
      prepareWorker({
        config: makeConfig({ badPkg: { profile: { packages: ["./missing.tgz"] } } }),
        target: "badPkg",
      }),
    ).rejects.toThrow(ConfigError);

    await expect(
      prepareWorker({
        config: makeConfig({
          badEnv: { env: { MISSING_VAR: "${THIS_ENV_VAR_IS_DEFINITELY_NOT_SET_98765}" } },
        }),
        target: "badEnv",
      }),
    ).rejects.toThrow(ConfigError);

    expect(existsSync(logFile)).toBe(false);

    // A --reset with an invalid source must not archive or stop an existing worker first.
    const existing = await (async () => {
      const fakeDockerFull = writeFakeDocker(dir);
      const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
      const server = createServer((_req, res) => {
        res.statusCode = 200;
        res.end("ok");
      });
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      const addr = server.address();
      const port = typeof addr === "object" && addr !== null ? addr.port : 0;
      const prevPath = process.env.PATH;
      const prevDsh = process.env.DSH_BIN;
      process.env.PATH = `${dir}:${prevPath ?? ""}`;
      process.env.DSH_BIN = fakeDsh;
      try {
        const goodDocker = parsePlaygroundConfig(
          {
            runtime: { containerCommand: [fakeDockerFull], stateDir: "state" },
            targets: { keep: {} },
          },
          join(dir, "playground.config.ts"),
        );
        const made = await prepareWorker({
          config: goodDocker,
          target: "keep",
          hostPort: port,
          timeoutMs: 5000,
        });
        writeFileSync(join(made.paths.home, "evidence.txt"), "keep me");
        return made;
      } finally {
        process.env.PATH = prevPath ?? "";
        if (prevDsh === undefined) delete process.env.DSH_BIN;
        else process.env.DSH_BIN = prevDsh;
        await new Promise<void>((r) => server.close(() => r()));
      }
    })();

    await expect(
      prepareWorker({
        config: makeConfig({
          keep: { workspace: { assets: { "missing.txt": "./missing.txt" } } },
        }),
        target: "keep",
        reset: true,
      }),
    ).rejects.toThrow(ConfigError);

    expect(readFileSync(join(existing.paths.home, "evidence.txt"), "utf8")).toBe("keep me");
    expect(existsSync(join(dir, "state", "archive"))).toBe(false);
  });

  it("refuses --reset on a corrupt state.json and tells the user which directory to move manually", async () => {
    const dir = tempDir();
    const fakeDocker = writeFakeDocker(dir);
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: [fakeDocker] }, targets: { dev: {} } },
      join(dir, "playground.config.ts"),
    );
    const server = createServer((_req, res) => {
      res.statusCode = 200;
      res.end("ok");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address();
    const port = typeof addr === "object" && addr !== null ? addr.port : 0;
    const prevDsh = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      const first = await prepareWorker({ config, target: "dev", hostPort: port, timeoutMs: 3000 });
      writeFileSync(first.paths.stateFile, "{ broken json", "utf8");

      await expect(
        prepareWorker({ config, target: "dev", hostPort: port, timeoutMs: 3000, reset: true }),
      ).rejects.toThrow(
        new RegExp(`Move or remove ${first.paths.root.replaceAll("/", "\\/")} yourself`),
      );
      expect(readFileSync(first.paths.stateFile, "utf8")).toContain("broken json");
      expect(existsSync(join(config.runtime.stateDir, "archive"))).toBe(false);
    } finally {
      if (prevDsh === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = prevDsh;
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it("passes target env and extra mounts to the profile setup container and never publishes ports", async () => {
    const dir = tempDir();
    mkdirSync(join(dir, "team-skills"), { recursive: true });
    const rawArgsFile = join(dir, "docker-argv.log");
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    const dockerScript = `#!/usr/bin/env node
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(rawArgsFile)}, JSON.stringify(args) + "\\n");
if (args[0] === "--version") { console.log("Docker 99"); process.exit(0); }
if (args[0] === "image") process.exit(0);
if (args[0] === "run") {
  const ep = args[args.indexOf("--entrypoint") + 1];
  if (ep === "dsh" || ep === "pnpm") { console.log(ep === "dsh" ? "0.4.0" : "12.0.0"); process.exit(0); }
  if (ep === "sh") {
    const shArgs = args.slice(args.indexOf("-c") + 1);
    const replaced = shArgs.map(s => s.replaceAll("dsh plugin", ${JSON.stringify(fakeDsh)} + " plugin"));
    let dshHome = "";
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-v" && args[i + 1].endsWith(":/dsh/dsh-home:rw")) dshHome = args[i + 1].split(":")[0];
    }
    execFileSync("sh", ["-c", replaced[0]], { env: { ...process.env, DSH_HOME: dshHome }, stdio: "pipe" });
    process.exit(0);
  }
  process.exit(0);
}
if (args[0] === "logs") { console.log("dsh web: http://127.0.0.1:8080/?token=x"); process.exit(0); }
if (args[0] === "inspect") { console.log("true"); process.exit(0); }
process.exit(0);
`;
    const fakeDocker = writeExecutable(join(dir, "fake-docker-setup-check"), dockerScript);
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: [fakeDocker] },
        targets: {
          dev: {
            env: { NPM_CONFIG_REGISTRY: "https://internal-registry.example" },
            mounts: [{ source: "./team-skills", target: "/dsh/team-skills" }],
          },
        },
      },
      join(dir, "playground.config.ts"),
    );
    const server = createServer((_req, res) => {
      res.statusCode = 200;
      res.end("ok");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const addr = server.address();
    const port = typeof addr === "object" && addr !== null ? addr.port : 0;
    const prevDsh = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      await prepareWorker({ config, target: "dev", hostPort: port, timeoutMs: 3000 });
      const allArgs = readFileSync(rawArgsFile, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as string[]);
      const setupArgv = allArgs.find(
        (a) => a.includes("sh") && a.some((x) => x.includes("plugin")),
      );
      expect(setupArgv).toBeDefined();
      const joined = setupArgv?.join(" ") ?? "";
      expect(joined).toContain("NPM_CONFIG_REGISTRY=https://internal-registry.example");
      expect(joined).toContain(":/dsh/team-skills:ro");
      expect(joined).not.toContain("--publish");
    } finally {
      if (prevDsh === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = prevDsh;
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});

function localNonLoopbackIpv4(): string | undefined {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === "IPv4" && !address.internal) return address.address;
    }
  }
  return undefined;
}

/** A fake container CLI that records every argv and reports a fixed dsh web URL. */
function writeRecordingDocker(dir: string, logFile: string, fakeDsh: string): string {
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(args) + "\\n");
if (args[0] === "--version") { console.log("Docker 99"); process.exit(0); }
if (args[0] === "image") process.exit(0);
if (args[0] === "run") {
  const ep = args[args.indexOf("--entrypoint") + 1];
  if (ep === "dsh" || ep === "pnpm") { console.log(ep === "dsh" ? "0.4.0" : "12.0.0"); process.exit(0); }
  if (ep === "sh") {
    const shArgs = args.slice(args.indexOf("-c") + 1);
    const replaced = shArgs.map((s) => s.replaceAll("dsh plugin", ${JSON.stringify(fakeDsh)} + " plugin"));
    let dshHome = "";
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-v" && args[i + 1].endsWith(":/dsh/dsh-home:rw")) dshHome = args[i + 1].split(":")[0];
    }
    execFileSync("sh", ["-c", replaced[0]], { env: { ...process.env, DSH_HOME: dshHome }, stdio: "pipe" });
    process.exit(0);
  }
  process.exit(0);
}
if (args[0] === "logs") { console.log("dsh web: http://10.0.0.5:8080/?token=abc"); process.exit(0); }
if (args[0] === "inspect") { console.log("true"); process.exit(0); }
process.exit(0);
`;
  return writeExecutable(join(dir, "fake-docker-record"), script);
}

function readArgv(logFile: string): string[][] {
  return readFileSync(logFile, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as string[]);
}

function startHttpServer(host: string): Promise<{ port: number; close: () => Promise<void> }> {
  const server = createServer((_request, response) => {
    response.statusCode = 200;
    response.end("ok");
  });
  return new Promise((resolvePromise) => {
    server.listen(0, host, () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      resolvePromise({
        port,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

describe("runtime.publicHost", () => {
  it("keeps the loopback publish and passes no web arguments for the default host", async () => {
    const dir = tempDir();
    const argvFile = join(dir, "docker-argv.log");
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    const fakeDocker = writeRecordingDocker(dir, argvFile, fakeDsh);
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: [fakeDocker], stateDir: "state" },
        targets: { baseline: {} },
      },
      join(dir, "playground.config.ts"),
    );
    const server = await startHttpServer("127.0.0.1");
    const prevDsh = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      const result = await prepareWorker({
        config,
        target: "baseline",
        hostPort: server.port,
        timeoutMs: 5000,
      });
      expect(result.url).toBe(`http://127.0.0.1:${server.port}/?token=abc`);
      const all = readArgv(argvFile);
      const webArgv = all.find((args) => args[0] === "run" && args.includes("--detach"));
      expect(webArgv?.[webArgv.indexOf("--publish") + 1]).toBe(`127.0.0.1:${server.port}:8080`);
      expect(webArgv?.join(" ")).not.toContain("--public-url");
      expect(webArgv?.join(" ")).not.toContain("--trusted-host");
      const setupArgv = all.find((args) => args.includes("sh") && args.includes("-c"));
      expect(setupArgv?.join(" ")).not.toContain("--publish");
      expect(setupArgv?.join(" ")).not.toContain("--public-url");
    } finally {
      if (prevDsh === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = prevDsh;
      await server.close();
    }
  }, 20_000);

  it("publishes a non-loopback host, appends web args and reports that host in the URL", async () => {
    const publicHost = localNonLoopbackIpv4();
    if (publicHost === undefined) return;
    const dir = tempDir();
    const argvFile = join(dir, "docker-argv.log");
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    const fakeDocker = writeRecordingDocker(dir, argvFile, fakeDsh);
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: [fakeDocker], stateDir: "state", publicHost },
        targets: { baseline: {} },
      },
      join(dir, "playground.config.ts"),
    );
    const server = await startHttpServer("0.0.0.0");
    const prevDsh = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      const result = await prepareWorker({
        config,
        target: "baseline",
        hostPort: server.port,
        timeoutMs: 5000,
      });
      expect(result.url).toBe(`http://${publicHost}:${server.port}/?token=abc`);
      const all = readArgv(argvFile);
      const webArgv = all.find((args) => args[0] === "run" && args.includes("--detach"));
      expect(webArgv?.[webArgv.indexOf("--publish") + 1]).toBe(`${publicHost}:${server.port}:8080`);
      const args = webArgv ?? [];
      const imageName = args.find((arg) => arg.startsWith("dsh-web-profile-playground:")) ?? "";
      expect(imageName).not.toBe("");
      expect(args.slice(args.indexOf(imageName) + 1)).toEqual([
        "--public-url",
        `http://${publicHost}:${server.port}/`,
        "--trusted-host",
        publicHost,
      ]);
      expect(webArgv?.join(" ")).not.toContain("DSH_HOST=");
      const setupArgv = all.find((args) => args.includes("sh") && args.includes("-c"));
      expect(setupArgv?.join(" ")).not.toContain("--publish");
      expect(setupArgv?.join(" ")).not.toContain("--public-url");
      expect(setupArgv?.join(" ")).not.toContain("--trusted-host");
    } finally {
      if (prevDsh === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = prevDsh;
      await server.close();
    }
  }, 20_000);
});

describe("prepareWorker worker identity", () => {
  it("refuses to overwrite a slug owned by another config file", async () => {
    const dir = tempDir();
    const fakeDocker = writeFakeDocker(dir);
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    const raw = {
      runtime: { containerCommand: [fakeDocker], stateDir: "state" },
      targets: { baseline: {} },
    };
    const configA = parsePlaygroundConfig(raw, join(dir, "a.config.ts"));
    const configB = parsePlaygroundConfig(raw, join(dir, "b.config.ts"));
    const server = await startHttpServer("127.0.0.1");
    const prevDsh = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      const made = await prepareWorker({
        config: configA,
        target: "baseline",
        hostPort: server.port,
        timeoutMs: 5000,
      });
      expect(made.state.slug).toBe("baseline");
      expect(made.state.configFile).toBe(join(dir, "a.config.ts"));

      const error = await prepareWorker({
        config: configB,
        target: "baseline",
        hostPort: server.port,
        timeoutMs: 5000,
      }).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(UsageError);
      expect((error as UsageError).code).toBe("USAGE");
      expect((error as UsageError).message).toContain(join(dir, "a.config.ts"));
      expect((error as UsageError).message).toContain(join(dir, "b.config.ts"));
      expect((error as UsageError).message).toContain("stateDir");
      const kept = readWorkerState(made.paths);
      expect(kept?.status).toBe("running");
      expect(kept?.configFile).toBe(join(dir, "a.config.ts"));
    } finally {
      if (prevDsh === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = prevDsh;
      await server.close();
    }
  }, 20_000);

  it("archives a reset worker under archive/<slug>/<timestamp> with a stopped state", async () => {
    const dir = tempDir();
    const fakeDocker = writeFakeDocker(dir);
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: [fakeDocker], stateDir: "state" },
        targets: { baseline: {} },
      },
      join(dir, "playground.config.ts"),
    );
    const server = await startHttpServer("127.0.0.1");
    const prevDsh = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      const first = await prepareWorker({
        config,
        target: "baseline",
        hostPort: server.port,
        timeoutMs: 5000,
      });
      writeFileSync(join(first.paths.home, "sessions.json"), "old session");
      const reset = await prepareWorker({
        config,
        target: "baseline",
        hostPort: server.port,
        timeoutMs: 5000,
        reset: true,
      });
      expect(reset.archiveDir).toBeDefined();
      const bucket = join(config.runtime.stateDir, "archive", "baseline");
      expect(reset.archiveDir?.startsWith(`${bucket}/`)).toBe(true);
      expect(readFileSync(join(reset.archiveDir ?? "", "home", "sessions.json"), "utf8")).toBe(
        "old session",
      );
      const archivedState = JSON.parse(
        readFileSync(join(reset.archiveDir ?? "", "state.json"), "utf8"),
      ) as { status: string; archivedAt?: string; slug: string };
      expect(archivedState.status).toBe("stopped");
      expect(archivedState.archivedAt).toBeDefined();
      expect(archivedState.slug).toBe("baseline");
    } finally {
      if (prevDsh === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = prevDsh;
      await server.close();
    }
  }, 20_000);
});

describe("prepareWorker --reuse", () => {
  interface PrepareHarness {
    config: ResolvedPlaygroundConfig;
    configWith: (docker: string) => ResolvedPlaygroundConfig;
    docker: string;
    port: number;
    calls: () => string[][];
    close: () => Promise<void>;
  }

  async function startPrepareHarness(
    dir: string,
    options: { dockerScript?: string; dockerName?: string } = {},
  ): Promise<PrepareHarness> {
    const dockerName = options.dockerName ?? "fake-docker";
    const logFile = join(dir, `${dockerName}.log`);
    const script = (options.dockerScript ?? fakeDockerScript()).replace(
      "const args = process.argv.slice(2);",
      `const args = process.argv.slice(2);\nfs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(args) + "\\n");`,
    );
    const docker = writeExecutable(join(dir, dockerName), script);
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    const configFile = join(dir, "playground.config.ts");
    const configWith = (command: string) =>
      parsePlaygroundConfig(
        { runtime: { containerCommand: [command], stateDir: "state" }, targets: { baseline: {} } },
        configFile,
      );
    const server = await startHttpServer("127.0.0.1");
    const previousDsh = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    return {
      config: configWith(docker),
      configWith,
      docker,
      port: server.port,
      calls: () => (existsSync(logFile) ? readArgv(logFile) : []),
      close: async () => {
        if (previousDsh === undefined) delete process.env.DSH_BIN;
        else process.env.DSH_BIN = previousDsh;
        await server.close();
      },
    };
  }

  it("starts fresh with reused false, then returns the healthy worker untouched with reuse true", async () => {
    const dir = tempDir();
    const harness = await startPrepareHarness(dir);
    try {
      const first = await prepareWorker({
        config: harness.config,
        target: "baseline",
        hostPort: harness.port,
        timeoutMs: 5000,
      });
      expect(first.reused).toBe(false);
      expect(first.warnings).toEqual([]);
      writeFileSync(join(first.paths.home, "evidence.txt"), "keep me");
      const stateBefore = readFileSync(first.paths.stateFile, "utf8");
      const callsBefore = harness.calls().length;

      const reused = await prepareWorker({
        config: harness.config,
        target: "baseline",
        reuse: true,
        timeoutMs: 5000,
      });

      expect(reused.reused).toBe(true);
      expect(reused.url).toBe(first.url);
      expect(reused.state).toEqual(first.state);
      expect(reused.warnings).toEqual([]);
      expect(reused.scenarioFile).toBeNull();
      expect(reused.archiveDir).toBeUndefined();
      expect(readFileSync(first.paths.stateFile, "utf8")).toBe(stateBefore);
      expect(readFileSync(join(first.paths.home, "evidence.txt"), "utf8")).toBe("keep me");
      expect(existsSync(join(harness.config.runtime.stateDir, "archive"))).toBe(false);
      const during = harness.calls().slice(callsBefore);
      expect(during.length).toBeGreaterThan(0);
      expect(during.every((args) => args[0] === "inspect")).toBe(true);
    } finally {
      await harness.close();
    }
  }, 20_000);

  it("keeps the stored URL without a port, accepts a matching port and rejects a different one", async () => {
    const dir = tempDir();
    const harness = await startPrepareHarness(dir);
    try {
      const first = await prepareWorker({
        config: harness.config,
        target: "baseline",
        hostPort: harness.port,
        timeoutMs: 5000,
      });

      const noPort = await prepareWorker({
        config: harness.config,
        target: "baseline",
        reuse: true,
        timeoutMs: 5000,
      });
      expect(noPort.reused).toBe(true);
      expect(noPort.url).toBe(first.url);

      const samePort = await prepareWorker({
        config: harness.config,
        target: "baseline",
        reuse: true,
        hostPort: harness.port,
        timeoutMs: 5000,
      });
      expect(samePort.reused).toBe(true);
      expect(samePort.url).toBe(first.url);

      const otherPort = harness.port === 65535 ? harness.port - 1 : harness.port + 1;
      const error = await prepareWorker({
        config: harness.config,
        target: "baseline",
        reuse: true,
        hostPort: otherPort,
        timeoutMs: 5000,
      }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(UsageError);
      expect((error as UsageError).code).toBe("USAGE");
      expect((error as UsageError).message).toContain(String(harness.port));
      expect((error as UsageError).message).toContain(String(otherPort));
      expect((error as UsageError).message).toContain("--reset");
    } finally {
      await harness.close();
    }
  }, 20_000);

  it("reuses a healthy worker even when the current config seed would fail validation", async () => {
    const dir = tempDir();
    const harness = await startPrepareHarness(dir);
    try {
      const first = await prepareWorker({
        config: harness.config,
        target: "baseline",
        hostPort: harness.port,
        timeoutMs: 5000,
      });
      const unbuildable = parsePlaygroundConfig(
        {
          runtime: { containerCommand: [harness.docker], stateDir: "state" },
          targets: { baseline: { profile: { packages: ["./missing.tgz"] } } },
        },
        join(dir, "playground.config.ts"),
      );

      const reused = await prepareWorker({
        config: unbuildable,
        target: "baseline",
        reuse: true,
        timeoutMs: 5000,
      });

      expect(reused.reused).toBe(true);
      expect(reused.url).toBe(first.url);
    } finally {
      await harness.close();
    }
  }, 20_000);

  it("refuses reuse after the worker was stopped", async () => {
    const dir = tempDir();
    const harness = await startPrepareHarness(dir);
    try {
      const first = await prepareWorker({
        config: harness.config,
        target: "baseline",
        hostPort: harness.port,
        timeoutMs: 5000,
      });
      expect((await stopWorker(harness.config, "baseline", null)).status).toBe("stopped");

      const error = await prepareWorker({
        config: harness.config,
        target: "baseline",
        reuse: true,
        timeoutMs: 5000,
      }).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(UsageError);
      expect((error as UsageError).code).toBe("USAGE");
      expect((error as UsageError).message).toBe(
        "worker baseline exists (stopped); use --reset to rebuild",
      );
      expect(readWorkerState(first.paths)?.status).toBe("stopped");
    } finally {
      await harness.close();
    }
  }, 20_000);

  it("refuses reuse when the container is not running although the state says running", async () => {
    const dir = tempDir();
    const harness = await startPrepareHarness(dir);
    const stoppedDocker = writeExecutable(
      join(dir, "fake-docker-stopped"),
      fakeDockerScript().replace(
        'if (args[0] === "inspect") { console.log("true"); process.exit(0); }',
        'if (args[0] === "inspect") { console.log("false"); process.exit(0); }',
      ),
    );
    try {
      const first = await prepareWorker({
        config: harness.config,
        target: "baseline",
        hostPort: harness.port,
        timeoutMs: 5000,
      });
      expect(readWorkerState(first.paths)?.status).toBe("running");

      const error = await prepareWorker({
        config: harness.configWith(stoppedDocker),
        target: "baseline",
        reuse: true,
        timeoutMs: 5000,
      }).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(UsageError);
      expect((error as UsageError).code).toBe("USAGE");
      expect((error as UsageError).message).toContain("not running");
      expect((error as UsageError).message).toContain("--reset");
      expect(readWorkerState(first.paths)?.status).toBe("running");
    } finally {
      await harness.close();
    }
  }, 20_000);

  it("refuses reuse when the recorded URL stops answering", async () => {
    const dir = tempDir();
    const fakeDocker = writeExecutable(join(dir, "fake-docker"), fakeDockerScript());
    const fakeDsh = writeFakeDsh(dir, join(dir, "dsh-calls.log"));
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: [fakeDocker], stateDir: "state" }, targets: { baseline: {} } },
      join(dir, "playground.config.ts"),
    );
    const server = await startHttpServer("127.0.0.1");
    const previousDsh = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      const first = await prepareWorker({
        config,
        target: "baseline",
        hostPort: server.port,
        timeoutMs: 5000,
      });
      await server.close();

      const error = await prepareWorker({
        config,
        target: "baseline",
        reuse: true,
        timeoutMs: 500,
      }).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(UsageError);
      expect((error as UsageError).code).toBe("USAGE");
      expect((error as UsageError).message).toContain(first.url);
      expect((error as UsageError).message).toContain("--reset");
    } finally {
      if (previousDsh === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = previousDsh;
      await server.close();
    }
  }, 20_000);

  it("starts a fresh worker with reused false when no worker exists yet", async () => {
    const dir = tempDir();
    const harness = await startPrepareHarness(dir);
    try {
      const result = await prepareWorker({
        config: harness.config,
        target: "baseline",
        reuse: true,
        hostPort: harness.port,
        timeoutMs: 5000,
      });

      expect(result.reused).toBe(false);
      expect(result.warnings).toEqual([]);
      expect(readWorkerState(result.paths)?.status).toBe("running");
    } finally {
      await harness.close();
    }
  }, 20_000);

  it("keeps refusing a worker directory without a state file even with reuse", async () => {
    const dir = tempDir();
    const harness = await startPrepareHarness(dir);
    try {
      mkdirSync(join(harness.config.runtime.stateDir, "workers", "baseline"), { recursive: true });

      const error = await prepareWorker({
        config: harness.config,
        target: "baseline",
        reuse: true,
        timeoutMs: 5000,
      }).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(UsageError);
      expect((error as UsageError).message).toBe(
        "worker baseline already exists; use --reset to rebuild",
      );
    } finally {
      await harness.close();
    }
  }, 20_000);

  it("lets --reset win over reuse: archives, rebuilds and warns before startup warnings", async () => {
    const dir = tempDir();
    const logsScript =
      `if (args[0] === "logs") { ` +
      `if (args.includes("--timestamps")) { ` +
      `process.stdout.write("2026-12-29T10:00:05.000Z dsh web: http://172.17.0.5:8080/?token=abc\\n"); ` +
      `process.stderr.write("2026-12-29T10:00:04.000Z dsh: warning: 1 entry did not activate\\n2026-12-29T10:00:04.500Z broken (pkg-broken): failed to import: ModuleNotFoundError\\n"); ` +
      `} process.exit(0); }`;
    const dockerScript = fakeDockerScript().replace(
      /if \(args\[0\] === "logs"\)[^\n]+\n/,
      `${logsScript}\n`,
    );
    const harness = await startPrepareHarness(dir, { dockerScript });
    try {
      const first = await prepareWorker({
        config: harness.config,
        target: "baseline",
        hostPort: harness.port,
        timeoutMs: 5000,
      });
      writeFileSync(join(first.paths.home, "sessions.json"), "old session");

      const reset = await prepareWorker({
        config: harness.config,
        target: "baseline",
        hostPort: harness.port,
        timeoutMs: 5000,
        reuse: true,
        reset: true,
      });

      expect(reset.reused).toBe(false);
      expect(reset.warnings).toEqual([
        "--reset takes precedence over --reuse",
        "dsh: warning: 1 entry did not activate",
        "broken (pkg-broken): failed to import: ModuleNotFoundError",
      ]);
      expect(reset.archiveDir).toBeDefined();
      expect(readFileSync(join(reset.archiveDir ?? "", "home", "sessions.json"), "utf8")).toBe(
        "old session",
      );
      expect(existsSync(join(reset.paths.home, "sessions.json"))).toBe(false);
      expect(reset.state.status).toBe("running");
    } finally {
      await harness.close();
    }
  }, 20_000);

  it("rejects reuse with a scenario before touching state, locks or containers", async () => {
    const dir = tempDir();
    const harness = await startPrepareHarness(dir);
    try {
      const scenario = parseScenario(
        { id: "s1", steps: [{ text: "look" }], rubric: "works" },
        join(dir, "scenario.ts"),
      );

      const error = await prepareWorker({
        config: harness.config,
        target: "baseline",
        scenario,
        reuse: true,
        timeoutMs: 5000,
      }).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(UsageError);
      expect((error as UsageError).code).toBe("USAGE");
      expect((error as UsageError).message).toContain("--reuse only applies");
      expect((error as UsageError).message).toContain("--scenario");
      expect((error as UsageError).message).toContain("--reset");
      expect(existsSync(harness.config.runtime.stateDir)).toBe(false);
      expect(harness.calls()).toEqual([]);

      const reset = await prepareWorker({
        config: harness.config,
        target: "baseline",
        scenario,
        reuse: true,
        reset: true,
        hostPort: harness.port,
        timeoutMs: 5000,
      });

      expect(reset.reused).toBe(false);
      expect(reset.scenarioFile).toBe(join(dir, "scenario.ts"));
      expect(reset.warnings).toEqual(["--reset takes precedence over --reuse"]);
    } finally {
      await harness.close();
    }
  }, 20_000);
});

describe("cleanWorkers", () => {
  function writeWorker(
    stateDir: string,
    slug: string,
    status: "preparing" | "running" | "stopped" | "failed",
    configFile: string,
  ): string {
    const paths = workerPaths(stateDir, slug);
    mkdirSync(paths.root, { recursive: true });
    writeFileSync(
      paths.stateFile,
      `${JSON.stringify(
        {
          slug,
          configFile,
          target: slug,
          scenario: null,
          status,
          containerName: `dsh-playground-${slug}`,
          createdAt: "2026-12-30T09:00:00.000Z",
          updatedAt: "2026-12-30T09:00:00.000Z",
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    return paths.root;
  }

  function setup() {
    const dir = tempDir();
    const stateDir = join(dir, "state");
    const configFile = join(dir, "playground.config.ts");
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: ["docker"], stateDir: "state" }, targets: { baseline: {} } },
      configFile,
    );
    const running = writeWorker(stateDir, "running", "running", configFile);
    const preparing = writeWorker(stateDir, "preparing", "preparing", configFile);
    const stopped = writeWorker(stateDir, "old", "stopped", configFile);
    const failed = writeWorker(stateDir, "broken", "failed", configFile);
    const corrupt = workerPaths(stateDir, "corrupt");
    mkdirSync(corrupt.root, { recursive: true });
    writeFileSync(corrupt.stateFile, "{ broken json", "utf8");
    mkdirSync(join(stateDir, "archive", "baseline", "2026-12-30T09-30-00-123Z"), {
      recursive: true,
    });
    mkdirSync(join(stateDir, "archive", "old", "2026-12-30T09-30-00-123Z"), { recursive: true });
    for (const slug of ["running", "preparing", "old", "broken", "corrupt"]) {
      mkdirSync(join(stateDir, ".locks"), { recursive: true });
      writeFileSync(join(stateDir, ".locks", `${slug}.lock`), "", "utf8");
    }
    return { stateDir, config, running, preparing, stopped, failed, corrupt: corrupt.root };
  }

  it("removes stopped and failed worker directories, keeps everything else and the lock files", () => {
    const { stateDir, config, running, preparing, stopped, failed, corrupt } = setup();

    const removed = cleanWorkers(config, { archived: false, stopped: true });

    expect(removed).toEqual([failed, stopped].sort((a, b) => a.localeCompare(b)));
    expect(existsSync(running)).toBe(true);
    expect(existsSync(preparing)).toBe(true);
    expect(existsSync(corrupt)).toBe(true);
    expect(existsSync(stopped)).toBe(false);
    expect(existsSync(failed)).toBe(false);
    expect(existsSync(join(stateDir, "archive", "baseline"))).toBe(true);
    for (const slug of ["running", "preparing", "old", "broken", "corrupt"]) {
      expect(existsSync(join(stateDir, ".locks", `${slug}.lock`))).toBe(true);
    }
  });

  it("removes every archive bucket and leaves worker directories alone", () => {
    const { stateDir, config, running, stopped } = setup();

    const removed = cleanWorkers(config, { archived: true, stopped: false });

    expect(removed).toEqual(
      [join(stateDir, "archive", "baseline"), join(stateDir, "archive", "old")].sort((a, b) =>
        a.localeCompare(b),
      ),
    );
    expect(listArchiveEntries(join(stateDir, "archive"))).toEqual([]);
    expect(existsSync(running)).toBe(true);
    expect(existsSync(stopped)).toBe(true);
  });

  it("refuses to remove a stopped worker whose lock is held and keeps its directory", () => {
    const { config, stopped } = setup();
    const paths = workerPaths(config.runtime.stateDir, "old");
    const release = acquireLock(paths);
    try {
      expect(() => cleanWorkers(config, { archived: false, stopped: true })).toThrow(UsageError);
      expect(existsSync(stopped)).toBe(true);
    } finally {
      release();
    }
  });
});

function listArchiveEntries(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir);
}
