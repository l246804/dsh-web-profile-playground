import { dirname, resolve } from "node:path";

import { loadConfig } from "c12";
import { z } from "zod";

import { ConfigError } from "./errors.ts";
import { SeedFields } from "./seed.ts";

export { ConfigError, PlaygroundError, UsageError } from "./errors.ts";

export const NetworkModeSchema = z.enum(["bridge", "host"]);
export type NetworkMode = z.infer<typeof NetworkModeSchema>;

/** A target is nothing but a named seed; the scenario seed merges on top of it. */
export const TargetSchema = z.strictObject(SeedFields.shape);
export type Target = z.infer<typeof TargetSchema>;

export const RuntimeConfigSchema = z.strictObject({
  containerCommand: z.array(z.string().min(1)).min(1),
  stateDir: z.string().min(1).default(".dsh-playground"),
  networkMode: NetworkModeSchema.default("bridge"),
});
export type RuntimeConfig = z.infer<typeof RuntimeConfigSchema>;

export const PlaygroundConfigSchema = z.strictObject({
  runtime: RuntimeConfigSchema,
  targets: z.record(z.string(), TargetSchema),
  scenarios: z.array(z.string()).default([]),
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

export interface LoadPlaygroundConfigOptions {
  cwd?: string;
  configFile?: string;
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

export async function loadPlaygroundConfig(
  options: LoadPlaygroundConfigOptions = {},
): Promise<ResolvedPlaygroundConfig> {
  const cwd = resolve(options.cwd ?? process.cwd());
  try {
    const loaded = await loadConfig({
      name: "playground",
      cwd,
      configFile: options.configFile,
      rcFile: false,
      packageJson: false,
      dotenv: true,
      envName: false,
      configFileRequired: true,
    });
    const configFile = loaded._configFile ?? loaded.configFile;
    if (configFile === undefined) {
      throw new ConfigError(`No playground config found from ${cwd}`);
    }
    return parsePlaygroundConfig(loaded.config, configFile);
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Failed to load playground config from ${cwd}: ${reason}`, {
      cause: error,
    });
  }
}
