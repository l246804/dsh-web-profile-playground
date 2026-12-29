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
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { parsePlaygroundConfig } from "../src/config.ts";
import { ConfigError } from "../src/errors.ts";
import {
  archiveWorkerDir,
  extractStartupWarnings,
  findDshUrl,
  normalizeDshUrl,
  prepareWorker,
  seedProfile,
  seedWorkspace,
  stopWorker,
  waitForHttpReady,
} from "../src/prepare.ts";
import { parseScenario } from "../src/scenario.ts";
import { mergeSeeds } from "../src/seed.ts";
import { readWorkerState, startWorker, workerPaths } from "../src/worker.ts";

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
    startWorker(paths, { target: "baseline", scenarioId: "s1" });

    seedWorkspace(config, mergeSeeds(config.targets.baseline, scenario), paths);

    expect(readFileSync(join(paths.workspace, "notes/a.txt"), "utf8")).toBe("hello");
    expect(readFileSync(join(paths.workspace, "asset.txt"), "utf8")).toBe("from disk");
    expect(readFileSync(join(paths.dshHome, "dsh-asset/note.txt"), "utf8")).toBe("home text");
    expect(readFileSync(join(paths.home, ".bashrc"), "utf8")).toBe("export TEST_HOME=1\n");
  });

  it("seeds target workspace and home files even without a scenario", () => {
    const dir = tempDir();
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: ["docker"] },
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
    const paths = workerPaths(config.runtime.stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: null });

    const logFile = join(dir, "dsh-calls.log");
    const fakeDocker = writeFakeDocker(dir);
    const fakeDsh = writeFakeDsh(dir, logFile);
    const dockerConfig = parsePlaygroundConfig(
      {
        runtime: { containerCommand: [fakeDocker], stateDir: config.runtime.stateDir },
        targets: config.targets,
      },
      join(dir, "playground.config.ts"),
    );
    const dockerPaths = workerPaths(config.runtime.stateDir, "def456");
    startWorker(dockerPaths, { target: "baseline", scenarioId: null });
    const previous = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      seedProfile(dockerConfig, mergeSeeds(dockerConfig.targets.baseline), dockerPaths);
    } finally {
      if (previous === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = previous;
    }

    expect(readFileSync(join(dockerPaths.profileHome, "notes.txt"), "utf8")).toBe("profile note");

    seedWorkspace(config, mergeSeeds(config.targets.baseline), paths);

    expect(readFileSync(join(paths.workspace, "target.md"), "utf8")).toBe("from target");
    expect(readFileSync(join(paths.dshHome, ".env"), "utf8")).toBe("DEEPSEEK_API_KEY=secret");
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
    startWorker(paths, { target: "baseline", scenarioId: null });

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
    startWorker(paths, { target: "baseline", scenarioId: null });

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

describe("seedProfile", () => {
  it("installs tarballs and writes the profile and home patch layers", () => {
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
    const paths = workerPaths(config.runtime.stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: null });
    const previous = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      seedProfile(config, mergeSeeds(config.targets.baseline), paths);
    } finally {
      if (previous === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = previous;
    }

    const homePatch = JSON.parse(readFileSync(join(paths.dshHome, "cordis.patch.yml"), "utf8"));
    expect(homePatch.map((row: { id: string }) => row.id)).toEqual(["hmr", "client-hmr"]);

    const profilePatch = JSON.parse(
      readFileSync(join(paths.profileHome, "cordis.patch.yml"), "utf8"),
    );
    expect(profilePatch).toEqual([
      { id: "workspace-controller", config: { documentsDirectory: "/custom" } },
      { id: "agent-default-model", config: { model: "x" } },
    ]);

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

  it("keeps every isolation row in the home layer when the user does not override it", () => {
    const dir = tempDir();
    const logFile = join(dir, "dsh-calls.log");
    const fakeDsh = writeFakeDsh(dir, logFile);
    const fakeDocker = writeFakeDocker(dir);
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: [fakeDocker] }, targets: { baseline: {} } },
      join(dir, "playground.config.ts"),
    );
    const paths = workerPaths(config.runtime.stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: null });
    const previous = process.env.DSH_BIN;
    process.env.DSH_BIN = fakeDsh;
    try {
      seedProfile(config, mergeSeeds(config.targets.baseline), paths);
    } finally {
      if (previous === undefined) delete process.env.DSH_BIN;
      else process.env.DSH_BIN = previous;
    }

    const homePatch = JSON.parse(readFileSync(join(paths.dshHome, "cordis.patch.yml"), "utf8"));
    expect(homePatch.map((row: { id: string }) => row.id)).toEqual([
      "hmr",
      "client-hmr",
      "workspace-controller",
    ]);
  });
});

describe("archiveWorkerDir", () => {
  it("moves the old worker directory under archive and keeps its evidence", () => {
    const stateDir = tempDir();
    const paths = workerPaths(stateDir, "abc123");
    startWorker(paths, { target: "baseline", scenarioId: null });
    writeFileSync(join(paths.home, "evidence.txt"), "old evidence");

    const archived = archiveWorkerDir(stateDir, "abc123", paths);

    expect(archived).not.toBeNull();
    expect(archived).toContain(join(stateDir, "archive"));
    expect(readFileSync(join(archived ?? "", "home", "evidence.txt"), "utf8")).toBe("old evidence");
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
    startWorker(paths, { target: "baseline", scenarioId: null });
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

      const stopped = stopWorker(config, reset.state.key);
      expect(stopped.status).toBe("stopped");
      expect(stopWorker(config, reset.state.key).status).toBe("stopped");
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
});
