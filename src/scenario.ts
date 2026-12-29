import { globSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { z } from "zod";

import type { ResolvedPlaygroundConfig } from "./config.ts";
import { ScenarioError } from "./errors.ts";
import { SeedFields } from "./seed.ts";

export { ScenarioError };

export const ScenarioStepSchema = z.strictObject({
  text: z.string().min(1),
  screenshot: z.enum(["before", "after", "both"]).optional(),
});
export type ScenarioStep = z.infer<typeof ScenarioStepSchema>;

export const ScenarioSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/, "id must use lowercase letters, digits and hyphens"),
  steps: z.array(ScenarioStepSchema).min(1),
  rubric: z.string().min(1),
  targets: z.array(z.string()).optional(),
  ...SeedFields.shape,
});
export type Scenario = z.infer<typeof ScenarioSchema>;

/** Identity helper that types a scenario file's default export as `Scenario`. */
export function defineScenario(scenario: Scenario): Scenario {
  return scenario;
}

export type LoadedScenario = Scenario & { file: string };

function issuePath(issue: z.ZodError["issues"][number]): string {
  const parts = issue.path.map(String);
  if (issue.code === "unrecognized_keys") parts.push(...issue.keys);
  return parts.length > 0 ? parts.join(".") : "(root)";
}

function formatIssues(error: z.ZodError, file: string): string {
  const issues = error.issues
    .map((issue) => `  - ${issuePath(issue)}: ${issue.message}`)
    .join("\n");
  return `Invalid scenario at ${file}:\n${issues}`;
}

export function parseScenario(raw: unknown, file: string): LoadedScenario {
  const scenarioFile = resolve(file);
  const parsed = ScenarioSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ScenarioError(formatIssues(parsed.error, scenarioFile));
  }
  return { ...parsed.data, file: scenarioFile };
}

type ScenarioConfig = Pick<ResolvedPlaygroundConfig, "configDir" | "scenarios" | "targets">;

async function importScenarioFile(file: string): Promise<unknown> {
  let module: Record<string, unknown>;
  try {
    const cacheKey = `${pathToFileURL(file).href}?t=${statSync(file).mtimeMs}`;
    module = (await import(cacheKey)) as Record<string, unknown>;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ScenarioError(`Failed to import scenario file ${file}: ${reason}`, { cause: error });
  }
  if (module.default === undefined) {
    throw new ScenarioError(`Scenario file ${file} must have a default export`);
  }
  return module.default;
}

function scenarioFiles(config: ScenarioConfig): string[] {
  const files = new Set<string>();
  for (const pattern of config.scenarios) {
    for (const match of globSync(pattern, { cwd: config.configDir })) {
      files.add(resolve(config.configDir, match));
    }
  }
  return [...files].sort();
}

function assertKnownTargets(scenario: LoadedScenario, targets: Record<string, unknown>): void {
  for (const target of scenario.targets ?? []) {
    if (!Object.hasOwn(targets, target)) {
      throw new ScenarioError(
        `Scenario "${scenario.id}" at ${scenario.file} targets unknown target "${target}" (known: ${Object.keys(targets).join(", ") || "none"})`,
      );
    }
  }
}

export async function loadScenarios(
  config: ScenarioConfig,
  options: { ids?: string[] } = {},
): Promise<LoadedScenario[]> {
  if (options.ids !== undefined) {
    const scenarios: LoadedScenario[] = [];
    for (const id of options.ids) scenarios.push(await loadScenarioById(config, id));
    return scenarios;
  }
  const files = scenarioFiles(config);
  const scenarios: LoadedScenario[] = [];
  const ids = new Map<string, string>();
  for (const file of files) {
    const scenario = parseScenario(await importScenarioFile(file), file);
    const seenAt = ids.get(scenario.id);
    if (seenAt !== undefined) {
      throw new ScenarioError(`Duplicate scenario id "${scenario.id}" in ${seenAt} and ${file}`);
    }
    assertKnownTargets(scenario, config.targets);
    ids.set(scenario.id, file);
    scenarios.push(scenario);
  }
  return scenarios;
}

/** Load one scenario by id without importing every scenario file up front. */
export async function loadScenarioById(
  config: ScenarioConfig,
  id: string,
): Promise<LoadedScenario> {
  const files = scenarioFiles(config);
  const stem = (file: string): string => basename(file).replace(/\.[^.]+$/, "");
  const named = files.filter((file) => stem(file) === id);
  if (named.length > 0) {
    const matches: LoadedScenario[] = [];
    for (const file of named) {
      const scenario = parseScenario(await importScenarioFile(file), file);
      if (scenario.id === id) matches.push(scenario);
    }
    if (matches.length > 1) {
      throw new ScenarioError(
        `Duplicate scenario id "${id}" in ${matches[0]?.file ?? "unknown"} and ${matches[1]?.file ?? "unknown"}`,
      );
    }
    if (matches.length === 1) {
      const scenario = matches[0] as LoadedScenario;
      assertKnownTargets(scenario, config.targets);
      return scenario;
    }
  }
  for (const file of files) {
    const scenario = parseScenario(await importScenarioFile(file), file);
    if (scenario.id === id) {
      assertKnownTargets(scenario, config.targets);
      return scenario;
    }
  }
  throw new ScenarioError(
    `unknown scenario "${id}"; scenario files: ${files.map((file) => basename(file)).join(", ") || "none"}`,
  );
}
