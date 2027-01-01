#!/usr/bin/env node
import { Command, CommanderError } from "commander";

import { loadPlaygroundConfig, type ResolvedPlaygroundConfig } from "./config.ts";
import { DEFAULT_CONTAINER_COMMAND, runCommand } from "./container.ts";
import { PlaygroundError, UsageError } from "./errors.ts";
import {
  buildImage,
  DEFAULT_IMAGE_BUILD_TIMEOUT_SECONDS,
  dshVersion,
  imageProblems,
} from "./image.ts";
import {
  CLI_BIN_NAME,
  NODE_ENGINE_RANGE,
  PACKAGE_DESCRIPTION,
  PACKAGE_VERSION,
  satisfiesNodeEngine,
} from "./package-meta.ts";
import { cleanWorkers, prepareWorker, stopWorker, validateTargetSeed } from "./prepare.ts";
import { loadScenarioById, loadScenarios } from "./scenario.ts";
import { skillFilePath } from "./skill.ts";
import {
  listWorkerSlugs,
  listWorkerStates,
  readWorkerState,
  workerPaths,
  type WorkerState,
} from "./worker.ts";

type Check = { name: string; ok: boolean; detail: string };
type Options = Record<string, string | boolean | undefined>;

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

function reportFailure(commandLabel: string, error: unknown, json: boolean): void {
  const isKnown = error instanceof PlaygroundError;
  const code = isKnown ? error.code : "INTERNAL";
  const exitCode = isKnown ? error.exitCode : 1;
  const message = error instanceof Error ? error.message : String(error);
  if (json) {
    printJson({
      ok: false,
      command: commandLabel,
      error: { code, message },
      ...(isKnown && error.data !== undefined ? { data: error.data } : {}),
    });
  } else {
    console.error(`${commandLabel}: ${message}`);
  }
  if (!isKnown && error instanceof Error && error.stack) {
    console.error(error.stack);
  }
  process.exitCode = exitCode;
}

function runSafely(commandLabel: string, fn: (opts: Options) => Promise<void>) {
  return async (opts: Options): Promise<void> => {
    try {
      await fn(opts);
    } catch (error) {
      reportFailure(commandLabel, error, opts.json === true);
    }
  };
}

function configureCommand(cmd: Command): Command {
  return cmd.exitOverride().configureOutput({
    writeOut: (text) => process.stdout.write(text),
    writeErr: (text) => process.stderr.write(text),
  });
}

function withCommonOptions(cmd: Command): Command {
  return cmd
    .option("--config <path>", "Path to playground.config.*")
    .option("--json", "Print one JSON line on stdout");
}

/** Static config checks for doctor: every scenario loads and every seed reference resolves. */
async function checkConfig(config: ResolvedPlaygroundConfig): Promise<Check> {
  try {
    const scenarios = await loadScenarios(config);
    for (const target of Object.keys(config.targets)) {
      validateTargetSeed(config, target, null);
    }
    for (const scenario of scenarios) {
      for (const target of scenario.targets ?? Object.keys(config.targets)) {
        validateTargetSeed(config, target, scenario);
      }
    }
    return { name: "config", ok: true, detail: "ok" };
  } catch (error) {
    return {
      name: "config",
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

function buildProgram(): Command {
  const program = configureCommand(
    new Command(CLI_BIN_NAME).description(PACKAGE_DESCRIPTION).version(PACKAGE_VERSION),
  );

  program.addCommand(
    withCommonOptions(
      configureCommand(new Command("doctor").description("Check the playground environment")),
    ).action(
      runSafely("doctor", async (opts) => {
        const json = opts.json === true;
        const config = await readConfig(opts, { optional: true });
        const checks: Check[] = [checkNodeVersion()];
        const command =
          config !== null ? config.runtime.containerCommand : [...DEFAULT_CONTAINER_COMMAND];

        const commandResult = await runCommand([...command, "--version"], 15_000);
        checks.push({
          name: "containerCommand",
          ok: commandResult.ok,
          detail: commandResult.ok
            ? (commandResult.stdout.trim().split(/\r?\n/)[0] ?? "")
            : commandResult.stderr.trim() || "command not found",
        });

        let version: string | null = null;
        try {
          version = await dshVersion();
          checks.push({ name: "dsh", ok: true, detail: version });
        } catch (error) {
          checks.push({
            name: "dsh",
            ok: false,
            detail: error instanceof Error ? error.message : String(error),
          });
        }
        if (version !== null && commandResult.ok) {
          const problems = await imageProblems(command, version);
          checks.push({
            name: "image",
            ok: problems.length === 0,
            detail: problems.join("; ") || "ready",
          });
        }
        if (config !== null) checks.push(await checkConfig(config));

        const ok = checks.every((check) => check.ok);
        const failedChecks = checks.filter((check) => !check.ok);
        const failedNames = failedChecks.map((check) => check.name);
        const configOnly = failedChecks.every((check) => check.name === "config");
        if (json) {
          if (ok) {
            printJson({ ok: true, command: "doctor", data: { checks } });
          } else {
            printJson({
              ok: false,
              command: "doctor",
              error: {
                code: configOnly ? "CONFIG" : "ENVIRONMENT",
                message: `doctor checks failed: ${failedNames.join(", ")}`,
              },
              data: { checks },
            });
          }
        } else {
          for (const check of checks) {
            console.log(`${check.ok ? "ok" : "FAIL"} ${check.name}: ${check.detail}`);
          }
        }
        if (!ok) process.exitCode = configOnly ? 1 : 2;
      }),
    ),
  );

  program.addCommand(
    configureCommand(
      new Command("skill")
        .description("Print the bundled verification skill file path")
        .option("--zh", "Print the Chinese translation (SKILL.zh.md) instead")
        .option("--json", "Print one JSON line on stdout"),
    ).action(
      runSafely("skill", async (opts) => {
        const path = skillFilePath(opts.zh === true ? "zh" : "en");
        if (opts.json === true) printJson({ ok: true, command: "skill", data: { path } });
        else console.log(path);
      }),
    ),
  );

  const imageCmd = configureCommand(new Command("image").description("Worker image commands"));
  imageCmd.addCommand(
    withCommonOptions(
      configureCommand(
        new Command("build")
          .description("Build the worker image")
          .option(
            "--timeout <seconds>",
            `Build time limit in seconds (default: ${DEFAULT_IMAGE_BUILD_TIMEOUT_SECONDS})`,
          ),
      ),
    ).action(
      runSafely("image build", async (opts) => {
        const timeoutSeconds = parseIntegerOption(
          "--timeout",
          typeof opts.timeout === "string" ? opts.timeout : undefined,
          1,
          86400,
        );
        const config = await readConfig(opts, { optional: true });
        const command =
          config !== null ? config.runtime.containerCommand : [...DEFAULT_CONTAINER_COMMAND];
        const tag = await buildImage(command, {
          ...(timeoutSeconds === undefined ? {} : { timeoutSeconds }),
          onOutput: (chunk) => process.stderr.write(chunk),
        });
        if (opts.json === true)
          printJson({ ok: true, command: "image build", data: { image: tag } });
        else console.log(tag);
      }),
    ),
  );
  program.addCommand(imageCmd);

  program.addCommand(
    withCommonOptions(
      configureCommand(new Command("list").description("List scenarios and workers")),
    ).action(
      runSafely("list", async (opts) => {
        const config = await readConfig(opts);
        const scenarios = await loadScenarios(config);
        const states = listWorkerStates(config.runtime.stateDir);
        if (opts.json === true) {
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
                paths: workerPaths(config.runtime.stateDir, state.slug),
              })),
            },
          });
        } else {
          for (const scenario of scenarios)
            console.log(`scenario ${scenario.id}\t${scenario.file}`);
          for (const state of states) {
            console.log(
              `worker ${state.slug}\t${state.target}\t${state.scenario ?? "-"}\t${state.status}\t${state.url ?? ""}`,
            );
          }
        }
      }),
    ),
  );

  program.addCommand(
    withCommonOptions(
      configureCommand(
        new Command("prepare")
          .description("Create one isolated DSH web profile worker")
          .requiredOption("--target <name>", "Target name")
          .option("--scenario <id>", "Scenario id; omit for manual preview")
          .option("--reset", "Rebuild an existing worker and archive its evidence")
          .option("--reuse", "Reuse a healthy running manual worker and print its URL again")
          .option("--port <port>", "Host port for the worker (default: a free port)"),
      ),
    ).action(
      runSafely("prepare", async (opts) => {
        const config = await readConfig(opts);
        const target = opts.target as string;
        const scenarioId = typeof opts.scenario === "string" ? opts.scenario : undefined;
        const hostPort = parseIntegerOption(
          "--port",
          typeof opts.port === "string" ? opts.port : undefined,
          1,
          65535,
        );
        const scenario = scenarioId ? await loadScenarioById(config, scenarioId) : null;
        const result = await prepareWorker({
          config,
          target,
          scenario,
          reset: opts.reset === true,
          reuse: opts.reuse === true,
          ...(hostPort === undefined ? {} : { hostPort }),
        });
        const data = {
          slug: result.state.slug,
          target: result.state.target,
          scenario: result.state.scenario,
          url: result.url,
          reused: result.reused,
          home: result.paths.home,
          dshHome: result.paths.dshHome,
          profileHome: result.paths.profileHome,
          workspace: result.paths.workspace,
          documents: result.paths.documents,
          stateFile: result.paths.stateFile,
          scenarioFile: result.scenarioFile,
          warnings: result.warnings,
          ...(result.archiveDir === undefined ? {} : { archiveDir: result.archiveDir }),
        };
        if (opts.json === true) printJson({ ok: true, command: "prepare", data });
        else {
          console.log(`worker ${data.slug}: ${data.url}`);
          console.log(`  target ${data.target}  scenario ${data.scenario ?? "-"}`);
          console.log(`  workspace ${data.workspace}`);
          console.log(`  dshHome ${data.dshHome}`);
          console.log(`  home ${data.home}`);
          console.log(`  profileHome ${data.profileHome}`);
          if (data.archiveDir !== undefined) console.log(`  archived ${data.archiveDir}`);
          for (const warning of data.warnings) console.log(`warning ${warning}`);
        }
      }),
    ),
  );

  program.addCommand(
    withCommonOptions(
      configureCommand(
        new Command("stop")
          .description("Stop a worker and keep its files")
          .option("--target <name>", "Target name")
          .option("--scenario <id>", "Scenario id; omit for manual preview")
          .option("--all", "Stop every worker"),
      ),
    ).action(
      runSafely("stop", async (opts) => {
        const config = await readConfig(opts);
        const stopped: WorkerState[] = [];
        if (opts.all === true) {
          if (opts.target !== undefined) {
            throw new UsageError("pass either --target or --all, not both");
          }
          const dir = config.runtime.stateDir;
          let firstFailure: unknown = null;
          for (const slug of listWorkerSlugs(dir)) {
            let state: WorkerState | null;
            try {
              state = readWorkerState(workerPaths(dir, slug));
            } catch (error) {
              firstFailure ??= error;
              continue;
            }
            if (state === null) continue;
            try {
              stopped.push(await stopWorker(config, state.target, state.scenario));
            } catch (error) {
              firstFailure ??= error;
            }
          }
          if (firstFailure !== null) {
            if (firstFailure instanceof PlaygroundError) {
              throw new PlaygroundError(
                firstFailure.message,
                firstFailure.code,
                firstFailure.exitCode,
                {
                  cause: firstFailure,
                  data: { stopped },
                },
              );
            }
            throw firstFailure;
          }
        } else {
          const target = typeof opts.target === "string" ? opts.target : undefined;
          if (target === undefined || target === "") throw new UsageError("pass --target or --all");
          if (!Object.hasOwn(config.targets, target)) {
            throw new UsageError(
              `unknown target "${target}"; targets: ${Object.keys(config.targets).join(", ")}`,
            );
          }
          const scenarioId = typeof opts.scenario === "string" ? opts.scenario : null;
          stopped.push(await stopWorker(config, target, scenarioId));
        }
        if (opts.json === true) printJson({ ok: true, command: "stop", data: { stopped } });
        else {
          for (const state of stopped) {
            console.log(
              `stopped ${state.slug} (target ${state.target}, scenario ${state.scenario ?? "-"})`,
            );
          }
        }
      }),
    ),
  );

  program.addCommand(
    withCommonOptions(
      configureCommand(
        new Command("clean")
          .description("Remove archived or stopped worker directories")
          .option("--archived", "Remove every archived worker directory")
          .option("--stopped", "Remove stopped and failed worker directories"),
      ),
    ).action(
      runSafely("clean", async (opts) => {
        const archived = opts.archived === true;
        const stopped = opts.stopped === true;
        if (archived === stopped)
          throw new UsageError("pass either --archived or --stopped for clean");
        const config = await readConfig(opts);
        const removed = cleanWorkers(config, { archived, stopped });
        if (opts.json === true) printJson({ ok: true, command: "clean", data: { removed } });
        else for (const path of removed) console.log(`removed ${path}`);
      }),
    ),
  );

  return program;
}

async function readConfig(
  options: Options,
  opts: { optional: true },
): Promise<ResolvedPlaygroundConfig | null>;
async function readConfig(options: Options): Promise<ResolvedPlaygroundConfig>;
async function readConfig(
  options: Options,
  opts?: { optional: true },
): Promise<ResolvedPlaygroundConfig | null> {
  const configFile = typeof options.config === "string" ? options.config : undefined;
  const base = {
    cwd: process.cwd(),
    ...(configFile !== undefined ? { configFile } : {}),
  };
  return opts?.optional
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

/** Parse a numeric option at the CLI boundary, rejecting anything outside the accepted range. */
function parseIntegerOption(
  flag: string,
  value: string | undefined,
  min: number,
  max: number,
): number | undefined {
  if (value === undefined) return undefined;
  const message = `${flag} must be an integer between ${min} and ${max}: ${value}`;
  if (!/^\d+$/.test(value)) throw new UsageError(message);
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new UsageError(message);
  return parsed;
}

async function main(argv: string[]): Promise<void> {
  try {
    await buildProgram().parseAsync(["node", CLI_BIN_NAME, ...argv]);
  } catch (error) {
    if (error instanceof CommanderError && error.exitCode === 0) return;
    if (error instanceof CommanderError) {
      const knownNames = ["clean", "doctor", "image", "list", "prepare", "skill", "stop"];
      const first = argv.find((arg) => knownNames.includes(arg)) ?? CLI_BIN_NAME;
      const label = first === "image" && argv.includes("build") ? "image build" : first;
      const wantsJson = argv.includes("--json") || argv.includes("--json=true");
      if (error.code === "commander.help") {
        // Missing subcommand: commander already printed its help text to stderr.
        if (wantsJson) {
          printJson({
            ok: false,
            command: label,
            error: {
              code: "USAGE",
              message: "missing subcommand; run with --help to see commands",
            },
          });
        }
        process.exitCode = 1;
        return;
      }
      reportFailure(label, new UsageError(error.message.replace(/^error:\s*/, "")), wantsJson);
      return;
    }
    reportFailure(CLI_BIN_NAME, error, argv.includes("--json") || argv.includes("--json=true"));
  }
}

void main(process.argv.slice(2));
