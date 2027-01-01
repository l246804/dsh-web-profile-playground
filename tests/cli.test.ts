import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vite-plus/test";

const CLI_PATH = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "dsh-playground-cli-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface CliResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

function runCli(cwd: string, env: NodeJS.ProcessEnv, args: string[]): Promise<CliResult> {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("close", (code) => resolvePromise({ status: code, stdout, stderr }));
  });
}

function oneJson(stdout: string): Record<string, unknown> {
  const lines = stdout.trimEnd().split("\n");
  expect(lines).toHaveLength(1);
  return JSON.parse(lines[0] ?? "") as Record<string, unknown>;
}

function writeExecutable(file: string, content: string): void {
  writeFileSync(file, content, { mode: 0o755 });
}

function writeFakeBinaries(dir: string): string {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  writeExecutable(
    join(bin, "docker"),
    `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("Docker version 99.0.0"); process.exit(0); }
if (args[0] === "image" && args[1] === "inspect") process.exit(0);
if (args[0] === "build") {
  require("node:fs").appendFileSync(${JSON.stringify(join(bin, "docker-build-invocations"))}, args.join(" ") + "\\n");
  console.error("fake docker build: step 1");
  console.log("fake docker build: step 2");
  const sleep = Number(process.env.FAKE_DOCKER_BUILD_SLEEP_SECONDS || "0");
  if (sleep > 0) setTimeout(() => { console.error("fake docker build: step 3"); process.exit(0); }, sleep * 1000);
  else process.exit(0);
}
if (args[0] === "run") {
  const at = args.indexOf("--entrypoint");
  const ep = at >= 0 ? args[at + 1] : undefined;
  if (ep === "pnpm" || ep === "dsh") { console.log(ep === "pnpm" ? "10.28.0" : "0.4.0"); process.exit(0); }
  if (ep === "sh") {
    const cmdIdx = args.indexOf("-c");
    let script = args[cmdIdx + 1];
    let home = "";
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-v" && args[i + 1].endsWith(":/dsh/dsh-home:rw")) home = args[i + 1].split(":")[0];
    }
    if (!home) { console.error("missing home mount"); process.exit(3); }
    try {
      script = script.replaceAll("dsh plugin", ${JSON.stringify(join(bin, "dsh"))} + " plugin");
      require("node:child_process").execSync(script, {
        shell: "/bin/sh",
        env: { ...process.env, DSH_HOME: home },
        stdio: "pipe",
      });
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
// A sleeping build stays alive until its timer fires; every other command exits here.
if (args[0] !== "build") process.exit(0);
`,
  );
  writeExecutable(
    join(bin, "dsh"),
    `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("0.4.0"); process.exit(0); }
if (args[0] === "plugin" && args.includes("install")) {
  const target = path.join(process.env.DSH_HOME, "profiles", "web");
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, "cordis.patch.yml"), "# template\\n[]\\n");
}
process.exit(0);
`,
  );
  return bin;
}

function writeWorkerState(
  stateDir: string,
  slug: string,
  status: string,
  configFile: string,
): string {
  const root = join(stateDir, "workers", slug);
  mkdirSync(root, { recursive: true });
  writeFileSync(
    join(root, "state.json"),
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
  return root;
}

describe("cli --json contract end to end", () => {
  it("runs doctor, list, prepare, reset, scenario workers and stop with one-line JSON and exit codes", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default {
  runtime: { containerCommand: ["docker"], stateDir: "state" },
  targets: { baseline: {} },
  scenarios: ["scenarios/*.mjs"],
};\n`,
    );
    mkdirSync(join(dir, "scenarios"), { recursive: true });
    writeFileSync(
      join(dir, "scenarios", "demo.mjs"),
      `export default { id: "demo", steps: [{ text: "open" }], rubric: "works" };\n`,
    );

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
    };

    const doctor = await runCli(dir, env, ["doctor", "--json"]);
    expect(doctor.status).toBe(0);
    const doctorJson = oneJson(doctor.stdout);
    expect(doctorJson.ok).toBe(true);
    expect(doctorJson.command).toBe("doctor");
    const doctorData = doctorJson.data as {
      checks: Array<{ name: string; ok: boolean; detail: string }>;
    };
    expect(doctorData.checks.every((check) => check.ok)).toBe(true);
    expect(doctorData.checks.some((check) => check.name === "config" && check.ok)).toBe(true);
    expect(doctorData).not.toHaveProperty("skillPath");

    const list = await runCli(dir, env, ["list", "--json"]);
    expect(list.status).toBe(0);
    const listJson = oneJson(list.stdout);
    expect(listJson.ok).toBe(true);
    const listData = listJson.data as {
      scenarios: Array<{ id: string }>;
      workers: unknown[];
    };
    expect(listData.scenarios.map((scenario) => scenario.id)).toEqual(["demo"]);
    expect(listData.workers).toEqual([]);
    expect(listData).not.toHaveProperty("skillPath");

    const server = createServer((_request, response) => {
      response.statusCode = 303;
      response.setHeader("location", "/");
      response.end();
    });
    await new Promise<void>((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    try {
      const prepare = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        String(port),
        "--json",
      ]);
      expect(prepare.status).toBe(0);
      const prepareJson = oneJson(prepare.stdout);
      expect(prepareJson.ok).toBe(true);
      const data = prepareJson.data as {
        slug: string;
        target: string;
        scenario: string | null;
        url: string;
        reused: boolean;
        warnings: string[];
        home: string;
        dshHome: string;
        profileHome: string;
        workspace: string;
        documents: string;
        stateFile: string;
        scenarioFile: string | null;
        archiveDir?: string;
      };
      expect(data.slug).toBe("baseline");
      expect(data.target).toBe("baseline");
      expect(data.scenario).toBeNull();
      expect(data.reused).toBe(false);
      expect(data.warnings).toEqual([]);
      expect(data).not.toHaveProperty("key");
      expect(data.url).toBe(`http://127.0.0.1:${port}/?token=abc`);
      expect(data.stateFile).toBe(join(dir, "state", "workers", "baseline", "state.json"));
      expect(existsSync(data.home)).toBe(true);
      expect(existsSync(data.dshHome)).toBe(true);
      expect(existsSync(data.workspace)).toBe(true);
      expect(existsSync(data.documents)).toBe(true);
      expect(existsSync(data.stateFile)).toBe(true);
      expect(existsSync(join(dir, "state", ".locks", "baseline.lock"))).toBe(true);
      expect(existsSync(join(dir, "state", "baseline"))).toBe(false);
      expect(data.scenarioFile).toBeNull();
      expect(data).not.toHaveProperty("skillPath");
      expect(data.archiveDir).toBeUndefined();

      const listed = await runCli(dir, env, ["list", "--json"]);
      expect(listed.status).toBe(0);
      const listedWorkers = (
        oneJson(listed.stdout).data as {
          workers: Array<{
            slug: string;
            target: string;
            paths: { slug: string; lockFile: string };
          }>;
        }
      ).workers;
      expect(listedWorkers.map((worker) => worker.slug)).toEqual(["baseline"]);
      expect(listedWorkers[0]?.paths.slug).toBe("baseline");
      expect(listedWorkers[0]?.paths.lockFile).toBe(join(dir, "state", ".locks", "baseline.lock"));

      const listedText = await runCli(dir, env, ["list"]);
      expect(listedText.status).toBe(0);
      expect(listedText.stdout).toContain("worker baseline\tbaseline\t-\trunning\t");

      const repeat = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        String(port),
        "--json",
      ]);
      expect(repeat.status).toBe(1);
      const repeatJson = oneJson(repeat.stdout);
      expect(repeatJson.ok).toBe(false);
      expect(repeatJson.command).toBe("prepare");
      expect((repeatJson.error as { code: string }).code).toBe("USAGE");

      const reuse = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        String(port),
        "--reuse",
        "--json",
      ]);
      expect(reuse.status).toBe(0);
      const reuseJson = oneJson(reuse.stdout);
      expect(reuseJson.ok).toBe(true);
      const reuseData = reuseJson.data as {
        url: string;
        reused: boolean;
        warnings: string[];
        home: string;
      };
      expect(reuseData.reused).toBe(true);
      expect(reuseData.url).toBe(data.url);
      expect(reuseData.home).toBe(data.home);
      expect(reuseData.warnings).toEqual([]);

      writeFileSync(join(data.home, "sessions.json"), "old session");
      const reset = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        String(port),
        "--reset",
        "--json",
      ]);
      expect(reset.status).toBe(0);
      const resetData = (oneJson(reset.stdout).data ?? {}) as { archiveDir?: string; home: string };
      expect(resetData.archiveDir).toBeDefined();
      expect(
        resetData.archiveDir?.startsWith(join(dir, "state", "archive", "baseline") + "/"),
      ).toBe(true);
      expect(readFileSync(join(resetData.archiveDir ?? "", "home", "sessions.json"), "utf8")).toBe(
        "old session",
      );
      const archivedState = JSON.parse(
        readFileSync(join(resetData.archiveDir ?? "", "state.json"), "utf8"),
      ) as { status: string; archivedAt?: string };
      expect(archivedState.status).toBe("stopped");
      expect(archivedState.archivedAt).toBeDefined();
      expect(existsSync(join(resetData.home, "sessions.json"))).toBe(false);

      const scenarioPrepare = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--scenario",
        "demo",
        "--port",
        String(port),
        "--json",
      ]);
      expect(scenarioPrepare.status).toBe(0);
      const scenarioData = (oneJson(scenarioPrepare.stdout).data ?? {}) as {
        slug: string;
        scenario: string | null;
        scenarioFile: string | null;
      };
      expect(scenarioData.slug).toBe("baseline--demo");
      expect(scenarioData.scenario).toBe("demo");
      expect(scenarioData.scenarioFile?.endsWith("scenarios/demo.mjs")).toBe(true);

      const stop = await runCli(dir, env, ["stop", "--target", "baseline", "--json"]);
      expect(stop.status).toBe(0);
      const stopJson = oneJson(stop.stdout);
      expect(stopJson.ok).toBe(true);
      const stopped = (stopJson.data as { stopped: Array<{ slug: string; status: string }> })
        .stopped;
      expect(stopped.map((state) => state.slug)).toEqual(["baseline"]);
      expect(stopped[0]?.status).toBe("stopped");
      const scenarioState = JSON.parse(
        readFileSync(join(dir, "state", "workers", "baseline--demo", "state.json"), "utf8"),
      ) as { status: string };
      expect(scenarioState.status).toBe("running");

      const stopAgain = await runCli(dir, env, ["stop", "--target", "baseline", "--json"]);
      expect(stopAgain.status).toBe(0);

      const stopScenario = await runCli(dir, env, [
        "stop",
        "--target",
        "baseline",
        "--scenario",
        "demo",
        "--json",
      ]);
      expect(stopScenario.status).toBe(0);
      const scenarioStopped = (
        oneJson(stopScenario.stdout).data as {
          stopped: Array<{ slug: string; status: string }>;
        }
      ).stopped;
      expect(scenarioStopped.map((state) => state.slug)).toEqual(["baseline--demo"]);
      expect(scenarioStopped[0]?.status).toBe("stopped");

      const stopUnknown = await runCli(dir, env, ["stop", "--target", "not-a-target", "--json"]);
      expect(stopUnknown.status).toBe(1);
      expect(oneJson(stopUnknown.stdout).error).toMatchObject({ code: "USAGE" });
      expect(String((oneJson(stopUnknown.stdout).error as { message: string }).message)).toContain(
        "baseline",
      );

      const badPort = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        "0",
        "--json",
      ]);
      expect(badPort.status).toBe(1);
      expect((oneJson(badPort.stdout).error as { code: string }).code).toBe("USAGE");
    } finally {
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }

    writeFileSync(
      join(dir, "bad.config.mjs"),
      `export default { runtime: { containerCommand: ["dsh-playground-missing-command"] }, targets: {} };\n`,
    );
    const badDoctor = await runCli(dir, env, [
      "doctor",
      "--json",
      "--config",
      join(dir, "bad.config.mjs"),
    ]);
    expect(badDoctor.status).toBe(2);
    const badJson = oneJson(badDoctor.stdout);
    expect(badJson.ok).toBe(false);
    expect(badJson.command).toBe("doctor");
    expect((badJson.error as { code: string }).code).toBe("ENVIRONMENT");
    expect(Array.isArray((badJson.data as { checks: unknown[] }).checks)).toBe(true);
    expect((badJson.data as Record<string, unknown>).skillPath).toBeUndefined();
  }, 45_000);

  it("reuses a healthy manual worker with --reuse and reports a warning when --reset wins", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default {
  runtime: { containerCommand: ["docker"], stateDir: "state" },
  targets: { baseline: {} },
  scenarios: ["scenarios/*.mjs"],
};\n`,
    );
    mkdirSync(join(dir, "scenarios"), { recursive: true });
    writeFileSync(
      join(dir, "scenarios", "demo.mjs"),
      `export default { id: "demo", steps: [{ text: "open" }], rubric: "works" };\n`,
    );
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
    };
    const server = createServer((_request, response) => {
      response.statusCode = 200;
      response.end("ok");
    });
    await new Promise<void>((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    try {
      const first = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        String(port),
        "--json",
      ]);
      expect(first.status).toBe(0);
      const firstData = oneJson(first.stdout).data as { url: string; reused: boolean };
      expect(firstData.reused).toBe(false);

      const reused = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--reuse",
        "--json",
      ]);
      expect(reused.status).toBe(0);
      const reusedData = oneJson(reused.stdout).data as {
        url: string;
        reused: boolean;
        warnings: string[];
      };
      expect(reusedData.reused).toBe(true);
      expect(reusedData.url).toBe(firstData.url);
      expect(reusedData.warnings).toEqual([]);

      const plainRepeat = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        String(port),
        "--json",
      ]);
      expect(plainRepeat.status).toBe(1);
      expect((oneJson(plainRepeat.stdout).error as { code: string }).code).toBe("USAGE");

      const scenarioReuse = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--scenario",
        "demo",
        "--reuse",
        "--json",
      ]);
      expect(scenarioReuse.status).toBe(1);
      const scenarioError = oneJson(scenarioReuse.stdout).error as {
        code: string;
        message: string;
      };
      expect(scenarioError.code).toBe("USAGE");
      expect(scenarioError.message).toContain("--reuse only applies");
      expect(scenarioError.message).toContain("--scenario");
      expect(existsSync(join(dir, "state", "workers", "baseline--demo"))).toBe(false);

      const resetReuse = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        String(port),
        "--reuse",
        "--reset",
        "--json",
      ]);
      expect(resetReuse.status).toBe(0);
      const resetData = oneJson(resetReuse.stdout).data as {
        reused: boolean;
        warnings: string[];
        archiveDir?: string;
      };
      expect(resetData.reused).toBe(false);
      expect(resetData.warnings).toEqual(["--reset takes precedence over --reuse"]);
      expect(resetData.archiveDir).toBeDefined();

      const resetReuseText = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        String(port),
        "--reuse",
        "--reset",
      ]);
      expect(resetReuseText.status).toBe(0);
      expect(resetReuseText.stdout.trimEnd().split("\n")).toContain(
        "warning --reset takes precedence over --reuse",
      );
    } finally {
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  }, 45_000);

  it("prints skill paths via the skill subcommand without config or containers", async () => {
    const dir = tempDir();
    const env = {
      ...process.env,
      PATH: `${join(dir, "no-such-bin")}:${process.env.PATH ?? ""}`,
    };

    const plain = await runCli(dir, env, ["skill"]);
    expect(plain.status).toBe(0);
    const enPath = plain.stdout.trim();
    expect(enPath.endsWith("skills/dsh-web-profile-playground/SKILL.md")).toBe(true);
    expect(existsSync(enPath)).toBe(true);
    expect(plain.stderr).toBe("");

    const zhPlain = await runCli(dir, env, ["skill", "--zh"]);
    expect(zhPlain.status).toBe(0);
    const zhPath = zhPlain.stdout.trim();
    expect(zhPath.endsWith("skills/dsh-web-profile-playground/SKILL.zh.md")).toBe(true);
    expect(existsSync(zhPath)).toBe(true);

    const jsonRes = await runCli(dir, env, ["skill", "--json"]);
    expect(jsonRes.status).toBe(0);
    const parsed = oneJson(jsonRes.stdout);
    expect(parsed.ok).toBe(true);
    expect(parsed.command).toBe("skill");
    expect((parsed.data as { path: string }).path).toBe(enPath);

    const zhJson = await runCli(dir, env, ["skill", "--zh", "--json"]);
    expect((oneJson(zhJson.stdout).data as { path: string }).path).toBe(zhPath);

    const badFlag = await runCli(dir, env, ["skill", "--json", "--target", "dev"]);
    expect(badFlag.status).toBe(1);
    expect(oneJson(badFlag.stdout).error).toMatchObject({ code: "USAGE" });
  }, 15_000);

  it("prints readable text lines for prepare and stop without --json", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default { runtime: { containerCommand: ["docker"], stateDir: "state" }, targets: { baseline: {} } };\n`,
    );
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` };
    const server = createServer((_request, response) => {
      response.statusCode = 200;
      response.end("ok");
    });
    await new Promise<void>((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    try {
      const prepare = await runCli(dir, env, [
        "prepare",
        "--target",
        "baseline",
        "--port",
        String(port),
      ]);
      expect(prepare.status).toBe(0);
      const lines = prepare.stdout.trimEnd().split("\n");
      expect(lines[0]).toBe(`worker baseline: http://127.0.0.1:${port}/?token=abc`);
      expect(lines[1]).toBe("  target baseline  scenario -");
      expect(lines[2]).toBe(
        `  workspace ${join(dir, "state", "workers", "baseline", "documents", "deepseek-harness", "default-workspace")}`,
      );

      const stop = await runCli(dir, env, ["stop", "--target", "baseline"]);
      expect(stop.status).toBe(0);
      expect(stop.stdout).toBe("stopped baseline (target baseline, scenario -)\n");
    } finally {
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  }, 20_000);

  it("returns one USAGE JSON line on stdout for argument errors even with --json", async () => {
    const dir = tempDir();
    const env = { ...process.env };

    for (const args of [
      ["prepare", "--json"],
      ["frobnicate", "--json"],
      ["list", "--json", "--jsoon"],
      ["prepare", "--json", "--target"],
      ["list", "--json", "extra-positional"],
      ["image", "--json"],
      ["image", "unknown-sub", "--json"],
    ]) {
      const result = await runCli(dir, env, args);
      expect(result.status).toBe(1);
      const parsed = oneJson(result.stdout);
      expect(parsed.ok).toBe(false);
      expect((parsed.error as { code: string }).code).toBe("USAGE");
    }
  }, 30_000);

  it("prints help to stdout with exit 0 and without breaking --json when explicitly asked", async () => {
    const dir = tempDir();
    const result = await runCli(dir, process.env, ["list", "--help"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Usage: dsh-web-profile-playground list");
    const rootHelp = await runCli(dir, process.env, ["--help"]);
    expect(rootHelp.status).toBe(0);
    expect(rootHelp.stdout).toContain("prepare");
    expect(rootHelp.stdout).toContain("clean");
  }, 15_000);

  it("exits 1 with plain help on stderr and no internal error line when run without a subcommand", async () => {
    const dir = tempDir();
    const rootBare = await runCli(dir, process.env, []);
    expect(rootBare.status).toBe(1);
    expect(rootBare.stdout).toBe("");
    expect(rootBare.stderr).toContain("Usage: dsh-web-profile-playground");
    expect(rootBare.stderr).not.toContain("(outputHelp)");
    expect(rootBare.stderr).not.toContain("dsh-web-profile-playground: ");

    const imageBare = await runCli(dir, process.env, ["image"]);
    expect(imageBare.status).toBe(1);
    expect(imageBare.stdout).toBe("");
    expect(imageBare.stderr).toContain("Usage: dsh-web-profile-playground image");
    expect(imageBare.stderr).not.toContain("(outputHelp)");
  }, 15_000);

  it("runs doctor without a playground.config file and maps missing config on list to CONFIG JSON", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` };

    const doctor = await runCli(dir, env, ["doctor", "--json"]);
    expect(doctor.status).toBe(0);
    const doctorData = oneJson(doctor.stdout).data as { checks: Array<{ name: string }> };
    expect(doctorData.checks.every((check) => check.name !== "config")).toBe(true);

    const list = await runCli(dir, env, ["list", "--json"]);
    expect(list.status).toBe(1);
    const listJson = oneJson(list.stdout);
    expect(listJson.ok).toBe(false);
    expect((listJson.error as { code: string }).code).toBe("CONFIG");
  }, 30_000);

  it("reports corrupt state.json as CONFIG in one line for list", async () => {
    const dir = tempDir();
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default { runtime: { containerCommand: ["docker"], stateDir: "state" }, targets: { baseline: {} } };\n`,
    );
    mkdirSync(join(dir, "state", "workers", "abc123"), { recursive: true });
    writeFileSync(join(dir, "state", "workers", "abc123", "state.json"), "{ broken json", "utf8");

    const list = await runCli(dir, process.env, ["list", "--json"]);
    expect(list.status).toBe(1);
    const parsed = oneJson(list.stdout);
    expect(parsed.ok).toBe(false);
    expect((parsed.error as { code: string }).code).toBe("CONFIG");
  }, 15_000);

  it("stop --all stops remaining workers even when one state file is corrupt and reports CONFIG with data", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` };
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default { runtime: { containerCommand: ["docker"], stateDir: "state" }, targets: { baseline: {} } };\n`,
    );
    const configFile = join(dir, "playground.config.mjs");
    const stateDir = join(dir, "state");
    mkdirSync(join(stateDir, "workers", "aaaa-corrupt"), { recursive: true });
    writeFileSync(join(stateDir, "workers", "aaaa-corrupt", "state.json"), "{ broken json", "utf8");
    const goodDir = writeWorkerState(stateDir, "bbbb-good", "preparing", configFile);

    const res = await runCli(dir, env, ["stop", "--all", "--json"]);
    expect(res.status).toBe(1);
    const parsed = oneJson(res.stdout);
    expect((parsed.error as { code: string }).code).toBe("CONFIG");
    const stopped = (parsed.data as { stopped: Array<{ slug: string; status: string }> }).stopped;
    expect(stopped.map((state) => state.slug)).toEqual(["bbbb-good"]);
    expect(stopped[0]?.status).toBe("stopped");
    const other = JSON.parse(readFileSync(join(goodDir, "state.json"), "utf8")) as {
      status: string;
    };
    expect(other.status).toBe("stopped");
  }, 15_000);

  it("cleans stopped and archived workers and requires exactly one clean flag", async () => {
    const dir = tempDir();
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default { runtime: { containerCommand: ["docker"], stateDir: "state" }, targets: { baseline: {} } };\n`,
    );
    const configFile = join(dir, "playground.config.mjs");
    const stateDir = join(dir, "state");
    const running = writeWorkerState(stateDir, "live", "running", configFile);
    const preparing = writeWorkerState(stateDir, "prep", "preparing", configFile);
    const stopped = writeWorkerState(stateDir, "old", "stopped", configFile);
    const failed = writeWorkerState(stateDir, "broken", "failed", configFile);
    mkdirSync(join(stateDir, ".locks"), { recursive: true });
    for (const slug of ["live", "prep", "old", "broken"]) {
      writeFileSync(join(stateDir, ".locks", `${slug}.lock`), "", "utf8");
    }
    mkdirSync(join(stateDir, "archive", "baseline", "2026-12-30T09-30-00-123Z"), {
      recursive: true,
    });

    for (const args of [
      ["clean", "--json"],
      ["clean", "--archived", "--stopped", "--json"],
    ]) {
      const result = await runCli(dir, process.env, args);
      expect(result.status).toBe(1);
      expect((oneJson(result.stdout).error as { code: string }).code).toBe("USAGE");
    }

    const cleanStopped = await runCli(dir, process.env, ["clean", "--stopped", "--json"]);
    expect(cleanStopped.status).toBe(0);
    const cleanStoppedJson = oneJson(cleanStopped.stdout);
    expect(cleanStoppedJson.ok).toBe(true);
    expect(cleanStoppedJson.command).toBe("clean");
    expect((cleanStoppedJson.data as { removed: string[] }).removed).toEqual([failed, stopped]);
    expect(existsSync(running)).toBe(true);
    expect(existsSync(preparing)).toBe(true);
    expect(existsSync(stopped)).toBe(false);
    expect(existsSync(failed)).toBe(false);
    expect(existsSync(join(stateDir, ".locks", "old.lock"))).toBe(true);
    expect(existsSync(join(stateDir, "archive", "baseline"))).toBe(true);

    const cleanArchivedText = await runCli(dir, process.env, ["clean", "--archived"]);
    expect(cleanArchivedText.status).toBe(0);
    expect(cleanArchivedText.stdout).toBe(`removed ${join(stateDir, "archive", "baseline")}\n`);
    expect(existsSync(join(stateDir, "archive", "baseline"))).toBe(false);
    expect(existsSync(running)).toBe(true);
  }, 20_000);

  it("fails doctor with CONFIG exit 1 when only the config check fails and ENVIRONMENT exit 2 otherwise", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` };
    const emptyBin = join(dir, "empty-bin");
    mkdirSync(emptyBin, { recursive: true });
    const envBroken = { ...process.env, PATH: emptyBin };
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default {
  runtime: { containerCommand: ["docker"], stateDir: "state" },
  targets: {
    baseline: { profile: { packages: ["./missing.tgz"] } },
    missingEnv: { env: { TOKEN: "\${THIS_VAR_IS_NOT_SET_ANYWHERE_98765}" } },
  },
};\n`,
    );

    const broken = await runCli(dir, env, ["doctor", "--json"]);
    expect(broken.status).toBe(1);
    const brokenJson = oneJson(broken.stdout);
    expect(brokenJson.ok).toBe(false);
    expect((brokenJson.error as { code: string }).code).toBe("CONFIG");
    const checks = (
      brokenJson.data as { checks: Array<{ name: string; ok: boolean; detail: string }> }
    ).checks;
    const configCheck = checks.find((check) => check.name === "config");
    expect(configCheck?.ok).toBe(false);
    expect(checks.filter((check) => !check.ok).map((check) => check.name)).toEqual(["config"]);

    const environment = await runCli(dir, envBroken, ["doctor", "--json"]);
    expect(environment.status).toBe(2);
    const environmentJson = oneJson(environment.stdout);
    expect((environmentJson.error as { code: string }).code).toBe("ENVIRONMENT");
    expect(
      (environmentJson.data as { checks: Array<{ name: string; ok: boolean }> }).checks.some(
        (check) => check.name === "config" && !check.ok,
      ),
    ).toBe(true);
  }, 30_000);

  it("passes the config doctor check when every seed reference resolves", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` };
    writeFileSync(join(dir, "plugin.tgz"), "fake tarball");
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default {
  runtime: { containerCommand: ["docker"], stateDir: "state", publicHost: "192.168.9.100" },
  targets: { baseline: { profile: { packages: ["./plugin.tgz"] } } },
};\n`,
    );

    const doctor = await runCli(dir, env, ["doctor", "--json"]);
    expect(doctor.status).toBe(0);
    const parsed = oneJson(doctor.stdout);
    expect(parsed.ok).toBe(true);
    const checks = (parsed.data as { checks: Array<{ name: string; ok: boolean; detail: string }> })
      .checks;
    expect(checks.find((check) => check.name === "config")?.detail).toBe("ok");
  }, 30_000);
});

describe("image build", () => {
  it("streams build progress to stderr and keeps stdout to one JSON line", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` };

    const result = await runCli(dir, env, ["image", "build", "--json"]);

    expect(result.status).toBe(0);
    const parsed = oneJson(result.stdout);
    expect(parsed.ok).toBe(true);
    expect(parsed.command).toBe("image build");
    expect((parsed.data as { image: string }).image).toContain(":0.4.0-");
    expect(result.stderr).toContain("fake docker build: step 1");
    expect(result.stderr).toContain("fake docker build: step 2");
    expect(readFileSync(join(bin, "docker-build-invocations"), "utf8")).toContain(
      "build --build-arg DSH_VERSION=0.4.0",
    );
  }, 20_000);

  it("exits 2 with ENVIRONMENT and the timeout prefix when the build outlives --timeout", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      FAKE_DOCKER_BUILD_SLEEP_SECONDS: "5",
    };

    const start = Date.now();
    const result = await runCli(dir, env, ["image", "build", "--timeout", "1", "--json"]);

    expect(result.status).toBe(2);
    expect(Date.now() - start).toBeLessThan(4500);
    const parsed = oneJson(result.stdout);
    expect(parsed.ok).toBe(false);
    expect(parsed.command).toBe("image build");
    const error = parsed.error as { code: string; message: string };
    expect(error.code).toBe("ENVIRONMENT");
    expect(error.message.startsWith("image build timed out after 1s")).toBe(true);
    expect(result.stderr).toContain("fake docker build: step 1");
  }, 30_000);

  it("rejects --timeout values outside 1..86400 with USAGE without running the build", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` };

    for (const value of ["0", "abc", "86401"]) {
      const result = await runCli(dir, env, ["image", "build", "--timeout", value, "--json"]);
      expect(result.status).toBe(1);
      const parsed = oneJson(result.stdout);
      expect(parsed.ok).toBe(false);
      const error = parsed.error as { code: string; message: string };
      expect(error.code).toBe("USAGE");
      expect(error.message).toBe(`--timeout must be an integer between 1 and 86400: ${value}`);
    }
    expect(existsSync(join(bin, "docker-build-invocations"))).toBe(false);
  }, 30_000);
});
