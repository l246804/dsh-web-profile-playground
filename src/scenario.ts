import { globSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { z } from "zod";

import type { ResolvedPlaygroundConfig } from "./config.ts";

export class ScenarioError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ScenarioError";
  }
}

export const ScenarioStepSchema = z.object({
  text: z.string().min(1),
  screenshot: z.enum(["before", "after", "both"]).optional(),
});
export type ScenarioStep = z.infer<typeof ScenarioStepSchema>;

export const ScenarioAssetSchema = z.union([
  z.string().min(1),
  z.object({
    source: z.string().min(1),
    root: z.enum(["workspace", "home"]).optional(),
  }),
]);
export type ScenarioAsset = z.infer<typeof ScenarioAssetSchema>;

export const ScenarioWorkspaceSchema = z.object({
  files: z.record(z.string(), z.string()).optional(),
  assets: z.record(z.string(), ScenarioAssetSchema).optional(),
});
export type ScenarioWorkspace = z.infer<typeof ScenarioWorkspaceSchema>;

export const ScenarioSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "id must use lowercase letters, digits and hyphens"),
  steps: z.array(ScenarioStepSchema).min(1),
  rubric: z.string().min(1),
  workspace: ScenarioWorkspaceSchema.optional(),
  targets: z.array(z.string()).optional(),
});
export type Scenario = z.infer<typeof ScenarioSchema>;

export type LoadedScenario = Scenario & { file: string };

function formatIssues(error: z.ZodError, file: string): string {
  const issues = error.issues
    .map(
      (issue) => `  - ${issue.path.length > 0 ? issue.path.join(".") : "(root)"}: ${issue.message}`,
    )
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
    module = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ScenarioError(`Failed to import scenario file ${file}: ${reason}`, { cause: error });
  }
  if (module.default === undefined) {
    throw new ScenarioError(`Scenario file ${file} must have a default export`);
  }
  return module.default;
}

export async function loadScenarios(config: ScenarioConfig): Promise<LoadedScenario[]> {
  const files = new Set<string>();
  for (const pattern of config.scenarios) {
    for (const match of globSync(pattern, { cwd: config.configDir })) {
      files.add(resolve(config.configDir, match));
    }
  }

  const scenarios: LoadedScenario[] = [];
  const ids = new Map<string, string>();
  for (const file of [...files].sort()) {
    const scenario = parseScenario(await importScenarioFile(file), file);
    const seenAt = ids.get(scenario.id);
    if (seenAt !== undefined) {
      throw new ScenarioError(`Duplicate scenario id "${scenario.id}" in ${seenAt} and ${file}`);
    }
    for (const target of scenario.targets ?? []) {
      if (!Object.hasOwn(config.targets, target)) {
        throw new ScenarioError(
          `Scenario "${scenario.id}" at ${file} targets unknown target "${target}" (known: ${Object.keys(config.targets).join(", ") || "none"})`,
        );
      }
    }
    ids.set(scenario.id, file);
    scenarios.push(scenario);
  }
  return scenarios;
}
