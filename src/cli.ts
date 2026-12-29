#!/usr/bin/env node
import { defineCommand, runMain } from "citty";

import { loadPlaygroundConfig, type ResolvedPlaygroundConfig } from "./config.ts";
import { runCommand } from "./container.ts";
import { PlaygroundError, UsageError } from "./errors.ts";
import { buildImage, dshVersion, imageProblems } from "./image.ts";
import {
  CLI_BIN_NAME,
  MIN_NODE_VERSION,
  PACKAGE_DESCRIPTION,
  PACKAGE_VERSION,
  versionAtLeast,
} from "./package-meta.ts";
import { prepareWorker, stopWorker } from "./prepare.ts";
import { loadScenarioById, loadScenarios } from "./scenario.ts";
import { skillFilePath } from "./skill.ts";
import { listWorkerStates, workerKey, workerPaths } from "./worker.ts";

interface CommonArgs {
  config?: string;
  json?: boolean;
}

type Check = { name: string; ok: boolean; detail: string };

function asJson(value: unknown): boolean {
  return value === true;
}

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function reportFailure(command: string, error: unknown, json: boolean): void {
  const code = error instanceof PlaygroundError ? error.code : "ERROR";
  const exitCode = error instanceof PlaygroundError ? error.exitCode : 1;
  if (json) {
    printJson({ ok: false, command, error: { code, message: errorMessage(error) } });
  } else {
    console.error(`${command}: ${errorMessage(error)}`);
  }
  process.exitCode = exitCode;
}

async function readConfig(args: CommonArgs): Promise<ResolvedPlaygroundConfig> {
  return loadPlaygroundConfig({
    cwd: process.cwd(),
    ...(typeof args.config === "string" ? { configFile: args.config } : {}),
  });
}

function checkNodeVersion(): Check {
  const current = process.versions.node;
  const ok = versionAtLeast(current, MIN_NODE_VERSION);
  return {
    name: "node",
    ok,
    detail: ok ? current : `${current} (requires >=${MIN_NODE_VERSION})`,
  };
}

function parsePort(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value)) {
    throw new UsageError(`--port must be an integer between 1 and 65535: ${value}`);
  }
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new UsageError(`--port must be an integer between 1 and 65535: ${value}`);
  }
  return port;
}

async function runDoctor(args: CommonArgs): Promise<void> {
  const json = asJson(args.json);
  const skillPath = skillFilePath();
  try {
    const config = await readConfig(args);
    const checks: Check[] = [checkNodeVersion()];

    const command = config.runtime.containerCommand;
    const commandResult = runCommand([...command, "--version"], 15_000);
    checks.push({
      name: "containerCommand",
      ok: commandResult.status === 0,
      detail:
        commandResult.status === 0
          ? (commandResult.stdout.trim().split(/\r?\n/)[0] ?? "")
          : commandResult.stderr.trim() || "command not found",
    });

    let version: string | null = null;
    try {
      version = dshVersion();
      checks.push({ name: "dsh", ok: true, detail: version });
    } catch (error) {
      checks.push({ name: "dsh", ok: false, detail: errorMessage(error) });
    }
    if (version !== null && commandResult.status === 0) {
      const problems = imageProblems(command, version);
      checks.push({
        name: "image",
        ok: problems.length === 0,
        detail: problems.join("; ") || "ready",
      });
    }

    const ok = checks.every((check) => check.ok);
    if (json) {
      if (ok) {
        printJson({ ok: true, command: "doctor", data: { checks, skillPath } });
      } else {
        const failed = checks
          .filter((check) => !check.ok)
          .map((check) => check.name)
          .join(", ");
        printJson({
          ok: false,
          command: "doctor",
          error: { code: "ENVIRONMENT", message: `environment checks failed: ${failed}` },
          data: { checks, skillPath },
        });
      }
    } else {
      for (const check of checks)
        console.log(`${check.ok ? "ok" : "FAIL"} ${check.name}: ${check.detail}`);
      console.log(`skill ${skillPath}`);
    }
    if (!ok) process.exitCode = 2;
  } catch (error) {
    reportFailure("doctor", error, json);
  }
}

const doctor = defineCommand({
  meta: { name: "doctor", description: "Check the playground environment" },
  args: {
    config: { type: "string", description: "Path to playground.config.*" },
    json: { type: "boolean", description: "Print one JSON object" },
  },
  run: ({ args }) => runDoctor(args as CommonArgs),
});

const imageBuild = defineCommand({
  meta: { name: "build", description: "Build the worker image" },
  args: {
    config: { type: "string", description: "Path to playground.config.*" },
    json: { type: "boolean", description: "Print one JSON object" },
  },
  async run({ args }) {
    const json = asJson(args.json);
    try {
      const config = await readConfig(args as CommonArgs);
      const tag = buildImage(config.runtime.containerCommand);
      if (json) printJson({ ok: true, command: "image build", data: { image: tag } });
      else console.log(tag);
    } catch (error) {
      reportFailure("image build", error, json);
    }
  },
});

const image = defineCommand({
  meta: { name: "image", description: "Worker image commands" },
  subCommands: { build: imageBuild },
});

const list = defineCommand({
  meta: { name: "list", description: "List scenarios and workers" },
  args: {
    config: { type: "string", description: "Path to playground.config.*" },
    json: { type: "boolean", description: "Print one JSON object" },
  },
  async run({ args }) {
    const json = asJson(args.json);
    try {
      const config = await readConfig(args as CommonArgs);
      const scenarios = await loadScenarios(config);
      const states = listWorkerStates(config.runtime.stateDir);
      const skillPath = skillFilePath();
      if (json) {
        printJson({
          ok: true,
          command: "list",
          data: {
            scenarios: scenarios.map(({ id, file, targets }) => ({
              id,
              file,
              targets: targets ?? null,
            })),
            workers: states.map((state) => ({
              ...state,
              paths: workerPaths(config.runtime.stateDir, state.key),
            })),
            skillPath,
          },
        });
      } else {
        for (const scenario of scenarios) console.log(`scenario ${scenario.id}\t${scenario.file}`);
        for (const state of states)
          console.log(`worker ${state.key}\t${state.status}\t${state.url ?? ""}`);
        console.log(`skill ${skillPath}`);
      }
    } catch (error) {
      reportFailure("list", error, json);
    }
  },
});

const prepare = defineCommand({
  meta: { name: "prepare", description: "Create one isolated DSH web profile worker" },
  args: {
    config: { type: "string", description: "Path to playground.config.*" },
    target: { type: "string", description: "Target name", required: true },
    scenario: { type: "string", description: "Scenario id; omit for manual preview" },
    reset: { type: "boolean", description: "Rebuild an existing worker and archive its evidence" },
    port: { type: "string", description: "Host port for the worker (default: a free port)" },
    json: { type: "boolean", description: "Print one JSON object" },
  },
  async run({ args }) {
    const json = asJson(args.json);
    try {
      const config = await readConfig(args as CommonArgs);
      const hostPort = parsePort(args.port as string | undefined);
      const scenario = args.scenario ? await loadScenarioById(config, args.scenario) : null;
      const result = await prepareWorker({
        config,
        target: args.target,
        scenario,
        reset: args.reset ?? false,
        ...(hostPort === undefined ? {} : { hostPort }),
      });
      const skillPath = skillFilePath();
      const data = {
        key: result.state.key,
        url: result.url,
        home: result.paths.home,
        dshHome: result.paths.dshHome,
        profileHome: result.paths.profileHome,
        workspace: result.paths.workspace,
        documents: result.paths.documents,
        stateFile: result.paths.stateFile,
        scenarioFile: result.scenarioFile,
        skillPath,
        warnings: result.warnings,
        ...(result.archiveDir === undefined ? {} : { archiveDir: result.archiveDir }),
      };
      if (json) printJson({ ok: true, command: "prepare", data });
      else {
        console.log(`worker ${data.key}: ${data.url}`);
        console.log(`  workspace ${data.workspace}`);
        console.log(`  dshHome ${data.dshHome}`);
        console.log(`  home ${data.home}`);
        console.log(`  profileHome ${data.profileHome}`);
        if (data.archiveDir !== undefined) console.log(`  archived ${data.archiveDir}`);
        console.log(`skill ${skillPath}`);
        for (const warning of data.warnings) console.log(`warning ${warning}`);
      }
    } catch (error) {
      reportFailure("prepare", error, json);
    }
  },
});

const stop = defineCommand({
  meta: { name: "stop", description: "Stop a worker and keep its files" },
  args: {
    config: { type: "string", description: "Path to playground.config.*" },
    target: { type: "string", description: "Target name" },
    scenario: { type: "string", description: "Scenario id; omit for manual preview" },
    all: { type: "boolean", description: "Stop every worker" },
    json: { type: "boolean", description: "Print one JSON object" },
  },
  async run({ args }) {
    const json = asJson(args.json);
    try {
      const config = await readConfig(args as CommonArgs);
      let keys: string[];
      if (args.all) {
        keys = listWorkerStates(config.runtime.stateDir).map((state) => state.key);
      } else {
        if (!args.target) throw new UsageError("pass --target or --all");
        keys = [workerKey(config.configFile, args.target, args.scenario ?? null)];
      }
      const stopped = keys.map((key) => stopWorker(config, key));
      if (json) printJson({ ok: true, command: "stop", data: { stopped } });
      else for (const state of stopped) console.log(`stopped ${state.key}`);
    } catch (error) {
      reportFailure("stop", error, json);
    }
  },
});

const main = defineCommand({
  meta: {
    name: CLI_BIN_NAME,
    version: PACKAGE_VERSION,
    description: PACKAGE_DESCRIPTION,
  },
  subCommands: { doctor, image, list, prepare, stop },
});

void runMain(main);
