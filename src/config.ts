import { dirname, extname, resolve } from "node:path";

import { loadConfig, loadDotenv } from "c12";
import { z } from "zod";

import { NETWORK_MODES, type NetworkMode } from "./container.ts";
import { ConfigError } from "./errors.ts";
import { SeedFields } from "./seed.ts";

export type { NetworkMode };

const NetworkModeSchema = z.enum(NETWORK_MODES);

/** The only config and scenario file extensions the playground loads: script modules. */
export const SCRIPT_EXTENSIONS = [".js", ".mjs", ".cjs", ".ts", ".mts", ".cts"] as const;

function isScriptExtension(extension: string): boolean {
  return (SCRIPT_EXTENSIONS as readonly string[]).includes(extension.toLowerCase());
}

/** A public host is a bare hostname or IPv4 address usable inside `http://<host>:<port>/`. */
function isPublicHost(value: string): boolean {
  if (/[/\\:?#@\s]/.test(value)) return false;
  try {
    const url = new URL(`http://${value}:8080/`);
    return (
      url.hostname === value.toLowerCase() &&
      url.port === "8080" &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}

function assertScriptConfigFile(configFile: string): void {
  const extension = extname(configFile);
  if (isScriptExtension(extension)) return;
  throw new ConfigError(
    `config file ${configFile} is not supported: playground config must be a script module, expected one of ${SCRIPT_EXTENSIONS.join(", ")} (got "${extension || "no extension"}")`,
  );
}

/** A target is nothing but a named seed; the scenario seed merges on top of it. */
export const TargetSchema = z.strictObject(SeedFields.shape);
export type Target = z.infer<typeof TargetSchema>;

const RuntimeConfigSchema = z.strictObject({
  containerCommand: z.array(z.string().min(1)).min(1),
  stateDir: z.string().min(1).default(".dsh-playground"),
  networkMode: NetworkModeSchema.default("bridge"),
  publicHost: z.string().min(1).default("127.0.0.1").refine(isPublicHost, {
    message:
      "publicHost must be a bare hostname or IPv4 address without scheme, port, path or spaces",
  }),
});

const PlaygroundConfigSchema = z.strictObject({
  runtime: RuntimeConfigSchema,
  targets: z.record(z.string().min(1), TargetSchema),
  scenarios: z.array(z.string().min(1)).default([]),
});

export type PlaygroundConfig = z.input<typeof PlaygroundConfigSchema>;

export type ResolvedPlaygroundConfig = z.output<typeof PlaygroundConfigSchema> & {
  configFile: string;
  configDir: string;
};

/**
 * Identity helper that types a `playground.config.ts` export as `PlaygroundConfig`.
 * The parameter context gives editor autocomplete, excess-key checks, and literal enums.
 */
export function defineConfig(config: PlaygroundConfig): PlaygroundConfig {
  return config;
}

interface LoadPlaygroundConfigOptions {
  cwd?: string;
  configFile?: string;
  /** When true and no config file exists (and configFile was not explicitly passed), return null. */
  optional?: boolean;
}

function issuePath(issue: z.ZodError["issues"][number]): string {
  const parts = issue.path.map(String);
  if (issue.code === "unrecognized_keys") parts.push(...issue.keys);
  return parts.length > 0 ? parts.join(".") : "(root)";
}

function formatIssues(error: z.ZodError, configFile: string): string {
  const issues = error.issues
    .map((issue) => `  - ${issuePath(issue)}: ${issue.message}`)
    .join("\n");
  return `Invalid playground config at ${configFile}:\n${issues}`;
}

export function parsePlaygroundConfig(raw: unknown, configFile: string): ResolvedPlaygroundConfig {
  const absoluteConfigFile = resolve(configFile);
  const parsed = PlaygroundConfigSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConfigError(formatIssues(parsed.error, absoluteConfigFile));
  }
  const configDir = dirname(absoluteConfigFile);
  return {
    ...parsed.data,
    runtime: {
      ...parsed.data.runtime,
      stateDir: resolve(configDir, parsed.data.runtime.stateDir),
    },
    configFile: absoluteConfigFile,
    configDir,
  };
}

export function loadPlaygroundConfig(
  options?: LoadPlaygroundConfigOptions & { optional?: false },
): Promise<ResolvedPlaygroundConfig>;
export function loadPlaygroundConfig(
  options: LoadPlaygroundConfigOptions & { optional: true },
): Promise<ResolvedPlaygroundConfig | null>;
export async function loadPlaygroundConfig(
  options: LoadPlaygroundConfigOptions = {},
): Promise<ResolvedPlaygroundConfig | null> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const explicitFile = options.configFile !== undefined;
  try {
    if (options.configFile !== undefined && extname(options.configFile) !== "") {
      assertScriptConfigFile(options.configFile);
    }
    const candidateDir =
      explicitFile && options.configFile !== undefined
        ? dirname(resolve(cwd, options.configFile))
        : cwd;
    const fromDotenv = await loadDotenv({ cwd: candidateDir, fileName: ".env" });
    for (const [key, value] of Object.entries(fromDotenv)) {
      if (process.env[key] === undefined && value !== undefined) process.env[key] = value;
    }
    const loaded = await loadConfig({
      name: "playground",
      cwd,
      ...(explicitFile ? { configFile: options.configFile } : {}),
      rcFile: false,
      packageJson: false,
      dotenv: true,
      envName: false,
      extend: false,
      configFileRequired: explicitFile,
      jitiOptions: { extensions: [...SCRIPT_EXTENSIONS] },
    });
    const configFile = loaded._configFile ?? (explicitFile ? loaded.configFile : undefined);
    if (configFile === undefined) {
      if (options.optional && !explicitFile) return null;
      throw new ConfigError(`No playground config found from ${cwd}`);
    }
    assertScriptConfigFile(configFile);
    return parsePlaygroundConfig(loaded.config, configFile);
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Failed to load playground config from ${cwd}: ${reason}`, {
      cause: error,
    });
  }
}
