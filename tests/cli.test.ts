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
process.exit(0);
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

describe("cli --json contract end to end", () => {
  it("runs doctor, list, prepare, reset and stop with one-line JSON and exit codes", async () => {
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
      checks: Array<{ name: string; ok: boolean }>;
    };
    expect(doctorData.checks.every((check) => check.ok)).toBe(true);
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
        key: string;
        url: string;
        home: string;
        dshHome: string;
        workspace: string;
        documents: string;
        stateFile: string;
        scenarioFile: string | null;
        archiveDir?: string;
      };
      expect(data.url).toBe(`http://127.0.0.1:${port}/?token=abc`);
      expect(existsSync(data.home)).toBe(true);
      expect(existsSync(data.dshHome)).toBe(true);
      expect(existsSync(data.workspace)).toBe(true);
      expect(existsSync(data.documents)).toBe(true);
      expect(existsSync(data.stateFile)).toBe(true);
      expect(data.scenarioFile).toBeNull();
      expect(data).not.toHaveProperty("skillPath");
      expect(data.archiveDir).toBeUndefined();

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
      expect(readFileSync(join(resetData.archiveDir ?? "", "home", "sessions.json"), "utf8")).toBe(
        "old session",
      );
      expect(existsSync(join(resetData.home, "sessions.json"))).toBe(false);

      const stop = await runCli(dir, env, ["stop", "--target", "baseline", "--json"]);
      expect(stop.status).toBe(0);
      const stopJson = oneJson(stop.stdout);
      expect(stopJson.ok).toBe(true);
      const stopped = (stopJson.data as { stopped: Array<{ status: string }> }).stopped;
      expect(stopped[0]?.status).toBe("stopped");
      const stopAgain = await runCli(dir, env, ["stop", "--target", "baseline", "--json"]);
      expect(stopAgain.status).toBe(0);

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
  }, 30_000);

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
    expect(oneJson(doctor.stdout).ok).toBe(true);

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
    mkdirSync(join(dir, "state", "abc123"), { recursive: true });
    writeFileSync(join(dir, "state", "abc123", "state.json"), "{ broken json", "utf8");

    const list = await runCli(dir, process.env, ["list", "--json"]);
    expect(list.status).toBe(1);
    const parsed = oneJson(list.stdout);
    expect(parsed.ok).toBe(false);
    expect((parsed.error as { code: string }).code).toBe("CONFIG");
  }, 15_000);

  it("stop --all stops remaining workers even when one state file is corrupt and reports CONFIG", async () => {
    const dir = tempDir();
    const bin = writeFakeBinaries(dir);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` };
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default { runtime: { containerCommand: ["docker"], stateDir: "state" }, targets: { baseline: {} } };\n`,
    );
    for (const key of ["aaaa11112222", "bbbb33334444"]) {
      mkdirSync(join(dir, "state", key), { recursive: true });
    }
    writeFileSync(join(dir, "state", "aaaa11112222", "state.json"), "{ broken json", "utf8");
    writeFileSync(
      join(dir, "state", "bbbb33334444", "state.json"),
      JSON.stringify({
        version: 1,
        key: "bbbb33334444",
        target: "baseline",
        scenario: null,
        status: "preparing",
        containerName: "dsh-playground-bbbb33334444",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
      "utf8",
    );

    const res = await runCli(dir, env, ["stop", "--all", "--json"]);
    expect(res.status).toBe(1);
    expect((oneJson(res.stdout).error as { code: string }).code).toBe("CONFIG");
    const other = JSON.parse(
      readFileSync(join(dir, "state", "bbbb33334444", "state.json"), "utf8"),
    );
    expect(other.status).toBe("stopped");
  }, 15_000);
});
