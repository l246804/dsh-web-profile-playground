#!/usr/bin/env node
import { existsSync, readdirSync } from "node:fs";
import { parseArgs } from "node:util";

import { loadPlaygroundConfig, type ResolvedPlaygroundConfig } from "./config.ts";
import { DEFAULT_CONTAINER_COMMAND, runCommand } from "./container.ts";
import { PlaygroundError, UsageError } from "./errors.ts";
import { buildImage, dshVersion, imageProblems } from "./image.ts";
import {
  CLI_BIN_NAME,
  NODE_ENGINE_RANGE,
  PACKAGE_DESCRIPTION,
  PACKAGE_VERSION,
  satisfiesNodeEngine,
} from "./package-meta.ts";
import { prepareWorker, stopWorker } from "./prepare.ts";
import { loadScenarioById, loadScenarios } from "./scenario.ts";
import { skillFilePath } from "./skill.ts";
import { listWorkerStates, workerKey, workerPaths } from "./worker.ts";

type OptionDef = { type: "string" | "boolean"; required?: boolean; description: string };

interface CommandSpec {
  name: string;
  summary: string;
  options: Record<string, OptionDef>;
  run(values: Record<string, string | boolean | undefined>): Promise<void>;
}

type Check = { name: string; ok: boolean; detail: string };
type CliValues = Record<string, string | boolean | undefined>;

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function reportFailure(command: string, error: unknown, json: boolean): void {
  const code = error instanceof PlaygroundError ? error.code : "ENVIRONMENT";
  const exitCode = error instanceof PlaygroundError ? error.exitCode : 2;
  const message = errorMessage(error);
  if (json) {
    printJson({ ok: false, command, error: { code, message } });
  } else {
    console.error(`${command}: ${message}`);
  }
  process.exitCode = exitCode;
}

function usageText(spec?: CommandSpec): string {
  const header = `${PACKAGE_DESCRIPTION}\n\n${CLI_BIN_NAME} v${PACKAGE_VERSION}`;
  if (!spec) {
    return [
      header,
      "",
      `Usage: ${CLI_BIN_NAME} <command> [options]`,
      "",
      "Commands:",
      ...COMMANDS.map((cmd) => `  ${cmd.name.padEnd(14)} ${cmd.summary}`),
      "",
      `Run "${CLI_BIN_NAME} <command> --help" for command options.`,
      "All commands accept --json for a single JSON line on stdout.",
    ].join("\n");
  }
  const optionLines = Object.entries(spec.options).map(([name, def]) => {
    const flag = def.type === "string" ? `--${name} <value>` : `--${name}`;
    const req = def.required ? " (required)" : "";
    return `  ${flag.padEnd(24)} ${def.description}${req}`;
  });
  return [
    `${CLI_BIN_NAME} ${spec.name} - ${spec.summary}`,
    "",
    `Usage: ${CLI_BIN_NAME} ${spec.name}${Object.keys(spec.options).length > 0 ? " [options]" : ""}`,
    "",
    "Options:",
    ...optionLines,
    "  --help                   Print this help",
  ].join("\n");
}

function readConfig(values: CliValues): Promise<ResolvedPlaygroundConfig>;
function readConfig(
  values: CliValues,
  options: { optional: true },
): Promise<ResolvedPlaygroundConfig | null>;
async function readConfig(
  values: CliValues,
  options?: { optional: true },
): Promise<ResolvedPlaygroundConfig | null> {
  const configFile = typeof values.config === "string" ? values.config : undefined;
  const base = {
    cwd: process.cwd(),
    ...(configFile !== undefined ? { configFile } : {}),
  };
  return options?.optional
    ? loadPlaygroundConfig({ ...base, optional: true })
    : loadPlaygroundConfig(base);
}

function checkNodeVersion(): Check {
  const current = process.versions.node;
  const ok = satisfiesNodeEngine(current);
  return {
    name: "node",
    ok,
    detail: ok ? current : `${current} (requires ${NODE_ENGINE_RANGE})`,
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

const CONFIG_OPT = { type: "string", description: "Path to playground.config.*" } as const;
const JSON_OPT = { type: "boolean", description: "Print one JSON line on stdout" } as const;

const COMMANDS: CommandSpec[] = [
  {
    name: "doctor",
    summary: "Check Node, container CLI, host dsh and the worker image",
    options: { config: CONFIG_OPT, json: JSON_OPT },
    async run(values) {
      const json = values.json === true;
      const config = await readConfig(values, { optional: true });
      const skillPath = skillFilePath();
      const checks: Check[] = [checkNodeVersion()];
      const command =
        config !== null ? config.runtime.containerCommand : [...DEFAULT_CONTAINER_COMMAND];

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
        for (const check of checks) {
          console.log(`${check.ok ? "ok" : "FAIL"} ${check.name}: ${check.detail}`);
        }
        console.log(`skill ${skillPath}`);
      }
      if (!ok) process.exitCode = 2;
    },
  },
  {
    name: "image build",
    summary: "Build the worker image for the host dsh version",
    options: { config: CONFIG_OPT, json: JSON_OPT },
    async run(values) {
      const json = values.json === true;
      const config = await readConfig(values, { optional: true });
      const command =
        config !== null ? config.runtime.containerCommand : [...DEFAULT_CONTAINER_COMMAND];
      const tag = buildImage(command);
      if (json) printJson({ ok: true, command: "image build", data: { image: tag } });
      else console.log(tag);
    },
  },
  {
    name: "list",
    summary: "List scenarios and workers",
    options: { config: CONFIG_OPT, json: JSON_OPT },
    async run(values) {
      const json = values.json === true;
      const config = await readConfig(values);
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
        for (const state of states) {
          console.log(`worker ${state.key}\t${state.status}\t${state.url ?? ""}`);
        }
        console.log(`skill ${skillPath}`);
      }
    },
  },
  {
    name: "prepare",
    summary: "Create one isolated DSH web profile worker",
    options: {
      config: CONFIG_OPT,
      target: { type: "string", required: true, description: "Target name" },
      scenario: { type: "string", description: "Scenario id; omit for manual preview" },
      reset: {
        type: "boolean",
        description: "Rebuild an existing worker and archive its evidence",
      },
      port: { type: "string", description: "Host port for the worker (default: a free port)" },
      json: JSON_OPT,
    },
    async run(values) {
      const json = values.json === true;
      const config = await readConfig(values);
      const target = values.target as string;
      const scenarioId = typeof values.scenario === "string" ? values.scenario : undefined;
      const hostPort = parsePort(typeof values.port === "string" ? values.port : undefined);
      const scenario = scenarioId ? await loadScenarioById(config, scenarioId) : null;
      const result = await prepareWorker({
        config,
        target,
        scenario,
        reset: values.reset === true,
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
    },
  },
  {
    name: "stop",
    summary: "Stop a worker and keep its files",
    options: {
      config: CONFIG_OPT,
      target: { type: "string", description: "Target name" },
      scenario: { type: "string", description: "Scenario id; omit for manual preview" },
      all: { type: "boolean", description: "Stop every worker" },
      json: JSON_OPT,
    },
    async run(values) {
      const json = values.json === true;
      const config = await readConfig(values);
      const stopped: ReturnType<typeof stopWorker>[] = [];
      if (values.all === true) {
        if (values.target !== undefined) {
          throw new UsageError("pass either --target or --all, not both");
        }
        const dir = config.runtime.stateDir;
        const candidates = existsSync(dir)
          ? readdirSync(dir, { withFileTypes: true })
              .filter((entry) => entry.isDirectory() && entry.name !== "archive")
              .map((entry) => entry.name)
              .sort()
          : [];
        let firstFailure: unknown = null;
        for (const key of candidates) {
          try {
            stopped.push(stopWorker(config, key));
          } catch (error) {
            firstFailure ??= error;
          }
        }
        if (firstFailure !== null) throw firstFailure;
      } else {
        const target = typeof values.target === "string" ? values.target : undefined;
        if (target === undefined || target === "") throw new UsageError("pass --target or --all");
        const scenarioId = typeof values.scenario === "string" ? values.scenario : null;
        stopped.push(stopWorker(config, workerKey(config.configFile, target, scenarioId)));
      }
      if (json) printJson({ ok: true, command: "stop", data: { stopped } });
      else for (const state of stopped) console.log(`stopped ${state.key}`);
    },
  },
];

function findCommand(commandName: string): CommandSpec | undefined {
  return COMMANDS.find((cmd) => cmd.name === commandName);
}

function parseCommandArgs(spec: CommandSpec, args: string[]): CliValues {
  let parsed: { values: Record<string, string | boolean | undefined> };
  try {
    parsed = parseArgs({
      args,
      options: {
        ...Object.fromEntries(
          Object.entries(spec.options).map(([key, def]) => [key, { type: def.type }]),
        ),
        help: { type: "boolean", short: "h" },
      },
      strict: true,
      allowPositionals: false,
    });
  } catch (error) {
    throw new UsageError(errorMessage(error));
  }
  if (parsed.values.help === true) {
    console.log(usageText(spec));
    process.exit(0);
  }
  for (const [name, def] of Object.entries(spec.options)) {
    if (def.required && parsed.values[name] === undefined) {
      throw new UsageError(`Missing required argument: --${name}`);
    }
  }
  const values: CliValues = {};
  for (const key of Object.keys(spec.options)) {
    if (parsed.values[key] !== undefined) values[key] = parsed.values[key];
  }
  return values;
}

async function main(rawArgs: string[]): Promise<void> {
  if (rawArgs.length === 1 && (rawArgs[0] === "--version" || rawArgs[0] === "-v")) {
    console.log(PACKAGE_VERSION);
    return;
  }

  let commandLabel = CLI_BIN_NAME;
  try {
    const [head, second, ...rest] = rawArgs;
    if (head === undefined || head.startsWith("-")) {
      if (head === "--help" || head === "-h") {
        console.log(usageText());
        return;
      }
      throw new UsageError(
        head === undefined
          ? "no command specified"
          : `unexpected option ${head}; run ${CLI_BIN_NAME} --help for usage`,
      );
    }

    let spec: CommandSpec | undefined;
    let subArgs: string[];
    if (head === "image") {
      commandLabel = second === "build" ? "image build" : "image";
      if (second === "--help" || second === "-h") {
        console.log(usageText(findCommand("image build")));
        return;
      }
      if (second !== "build") {
        throw new UsageError(
          second === undefined
            ? "missing subcommand for image; expected image build"
            : `unknown command image ${second}; expected image build`,
        );
      }
      spec = findCommand("image build");
      subArgs = rest;
    } else {
      commandLabel = head;
      spec = findCommand(head);
      subArgs = rawArgs.slice(1);
    }

    if (spec === undefined) {
      throw new UsageError(`unknown command ${head}; run ${CLI_BIN_NAME} --help for commands`);
    }
    commandLabel = spec.name;
    const values = parseCommandArgs(spec, subArgs);
    await spec.run(values);
  } catch (error) {
    const wantsJson = rawArgs.includes("--json") || rawArgs.includes("--json=true");
    reportFailure(commandLabel, error, wantsJson);
  }
}

void main(process.argv.slice(2));
