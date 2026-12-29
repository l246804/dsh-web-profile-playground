import { z } from "zod";

import { ConfigError } from "./errors.ts";
import { PatchJsExpression } from "./patch.ts";

const PatchOverrideSchema = z
  .looseObject({
    id: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    disabled: z.union([z.boolean(), z.instanceof(PatchJsExpression)]).optional(),
    insert: z.array(z.record(z.string(), z.unknown())).min(1).optional(),
  })
  .refine((row) => row.id !== undefined || row.insert !== undefined, {
    message: "a patch row needs either an id or a non-empty insert list",
  });

/**
 * One loader patch row: an id-targeted override or an insert list. Cordis treats every
 * key besides id/insert/name as an entry override, so extra override fields pass through
 * while non-objects and empty rows fail at the boundary.
 */
export const PatchRowSchema = PatchOverrideSchema;
export type PatchRow = z.infer<typeof PatchRowSchema>;

export const SeedAssetSchema = z.union([
  z.string().min(1),
  z.strictObject({
    source: z.string().min(1),
    root: z.enum(["workspace", "home"]).optional(),
    readonly: z.boolean().optional(),
  }),
]);
export type SeedAsset = z.infer<typeof SeedAssetSchema>;

export const WorkspaceSeedSchema = z.strictObject({
  files: z.record(z.string(), z.string()).optional(),
  assets: z.record(z.string(), SeedAssetSchema).optional(),
});
export type WorkspaceSeed = z.infer<typeof WorkspaceSeedSchema>;

export const HomeSeedSchema = z.strictObject({
  files: z.record(z.string(), z.string()).optional(),
  assets: z.record(z.string(), SeedAssetSchema).optional(),
});
export type HomeSeed = z.infer<typeof HomeSeedSchema>;

export const ProfileSeedSchema = z.strictObject({
  packages: z.array(z.string().min(1)).optional(),
  patch: z.array(PatchRowSchema).optional(),
});
export type ProfileSeed = z.infer<typeof ProfileSeedSchema>;

const RESERVED_MOUNT_TARGETS = new Set(["/dsh/home", "/dsh/documents", "/dsh/tmp", "/dsh/runtime"]);

/** A custom mount may only open a new top-level directory under /dsh. */
export function mountTargetProblem(target: string): string | null {
  if (!/^\/dsh\/[^/]+$/.test(target)) {
    return 'mount target must be a top-level directory under /dsh (for example "/dsh/native")';
  }
  if (RESERVED_MOUNT_TARGETS.has(target)) {
    return `mount target ${target} collides with a built-in worker mount`;
  }
  return null;
}

export const SeedMountSchema = z.strictObject({
  source: z.string().min(1),
  target: z.string().min(1),
  readonly: z.boolean().optional(),
});
export type SeedMount = z.infer<typeof SeedMountSchema>;

export const SeedMountsSchema = z.array(SeedMountSchema).superRefine((mounts, ctx) => {
  for (const mount of mounts) {
    const problem = mountTargetProblem(mount.target);
    if (problem !== null) {
      ctx.addIssue({ code: "custom", path: ["target"], message: problem });
    }
  }
});

/** The fields a target and a scenario share: everything a worker is seeded with. */
export const SeedFields = z.strictObject({
  profile: ProfileSeedSchema.optional(),
  workspace: WorkspaceSeedSchema.optional(),
  home: HomeSeedSchema.optional(),
  env: z.record(z.string(), z.string()).optional(),
  mounts: SeedMountsSchema.optional(),
});
export type Seed = z.infer<typeof SeedFields>;

/**
 * The isolation baseline every worker needs: live reload must stay off because the
 * worker serves a built artifact, and DSH creates its workspace under /dsh/documents.
 */
export const CORE_PATCH: readonly PatchRow[] = [
  { id: "hmr", disabled: true },
  { id: "client-hmr", disabled: true },
  { id: "workspace-controller", config: { documentsDirectory: "/dsh/documents" } },
];

export interface MergedSeed {
  profile: { packages: string[]; patch: PatchRow[] };
  workspace: { files: Record<string, string>; assets: Record<string, SeedAsset> };
  home: { files: Record<string, string>; assets: Record<string, SeedAsset> };
  env: Record<string, string>;
  mounts: SeedMount[];
}

export interface PreparedPatchLayers {
  home: PatchRow[];
  profile: PatchRow[];
}

export function patchRowId(row: { id?: string }): string | undefined {
  return row.id;
}

type NormalizedAsset = { source: string; root: "workspace" | "home"; readonly?: boolean };

function normalizeAsset(asset: SeedAsset, defaultRoot: "workspace" | "home"): NormalizedAsset {
  if (typeof asset === "string") return { source: asset, root: defaultRoot };
  return { ...asset, root: asset.root ?? defaultRoot };
}

type SeedFileEntry = { kind: "inline" | "asset"; value: string | NormalizedAsset };

function seedFileEntries(seed: Seed | undefined): Map<string, SeedFileEntry> {
  const entries = new Map<string, SeedFileEntry>();
  const add = (key: string, entry: SeedFileEntry): void => {
    if (entries.has(key)) {
      throw new ConfigError(`seed path conflict: "${key.split("\0")[1]}" is declared twice`);
    }
    entries.set(key, entry);
  };
  for (const [path, content] of Object.entries(seed?.workspace?.files ?? {})) {
    add(`workspace\0${path}`, { kind: "inline", value: content });
  }
  for (const [path, asset] of Object.entries(seed?.workspace?.assets ?? {})) {
    const normalized = normalizeAsset(asset, "workspace");
    add(`${normalized.root}\0${path}`, { kind: "asset", value: normalized });
  }
  for (const [path, content] of Object.entries(seed?.home?.files ?? {})) {
    add(`home\0${path}`, { kind: "inline", value: content });
  }
  for (const [path, asset] of Object.entries(seed?.home?.assets ?? {})) {
    const normalized = normalizeAsset(asset, "home");
    add(`${normalized.root}\0${path}`, { kind: "asset", value: normalized });
  }
  return entries;
}

function mergeUserPatch(target: readonly PatchRow[], scenario: readonly PatchRow[]): PatchRow[] {
  const rows: PatchRow[] = [];
  const byId = new Map<string, number>();
  for (const row of [...target, ...scenario]) {
    const id = patchRowId(row);
    if (id === undefined) {
      rows.push(row);
      continue;
    }
    const at = byId.get(id);
    if (at === undefined) {
      byId.set(id, rows.length);
      rows.push(row);
    } else {
      rows[at] = row;
    }
  }
  return rows;
}

function mergeEnv(
  target: Record<string, string> | undefined,
  scenario: Record<string, string> | undefined,
): Record<string, string> {
  const merged: Record<string, string> = { ...target };
  for (const [key, value] of Object.entries(scenario ?? {})) {
    if (Object.hasOwn(merged, key)) {
      throw new ConfigError(
        `seed conflict: env key "${key}" is declared by both the target and the scenario`,
      );
    }
    merged[key] = value;
  }
  return merged;
}

function mergeMounts(
  target: readonly SeedMount[] | undefined,
  scenario: readonly SeedMount[] | undefined,
): SeedMount[] {
  const merged = [...(target ?? [])];
  for (const mount of scenario ?? []) {
    if (merged.some((entry) => entry.target === mount.target)) {
      throw new ConfigError(
        `seed conflict: mount target "${mount.target}" is declared by both the target and the scenario`,
      );
    }
    merged.push(mount);
  }
  return merged;
}

/**
 * Combine the target seed with the optional scenario seed. Target comes first and a
 * scenario may add to it, but the same destination path or env key in both is an error
 * instead of a silent overwrite.
 */
export function mergeSeeds(target: Seed | undefined, scenario?: Seed): MergedSeed {
  const packages = [
    ...new Set([...(target?.profile?.packages ?? []), ...(scenario?.profile?.packages ?? [])]),
  ];
  const userPatch = mergeUserPatch(target?.profile?.patch ?? [], scenario?.profile?.patch ?? []);

  const entries = seedFileEntries(target);
  for (const [key, entry] of seedFileEntries(scenario)) {
    if (entries.has(key)) {
      throw new ConfigError(
        `seed conflict: "${key.split("\0")[1]}" is declared by both the target and the scenario`,
      );
    }
    entries.set(key, entry);
  }

  const workspace = {
    files: {} as Record<string, string>,
    assets: {} as Record<string, SeedAsset>,
  };
  const home = { files: {} as Record<string, string>, assets: {} as Record<string, SeedAsset> };
  for (const [key, entry] of entries) {
    const [root, path] = key.split("\0") as ["workspace" | "home", string];
    const section = root === "workspace" ? workspace : home;
    if (entry.kind === "inline") section.files[path] = entry.value as string;
    else section.assets[path] = entry.value as NormalizedAsset;
  }

  return {
    profile: { packages, patch: userPatch },
    workspace,
    home,
    env: mergeEnv(target?.env, scenario?.env),
    mounts: mergeMounts(target?.mounts, scenario?.mounts),
  };
}

/**
 * Split user patch rows into the two file layers DSH reads. User rows go to the profile
 * patch so the Settings page sees them; isolation rows go to the home patch except when a
 * user row overrides the same id.
 */
export function patchLayersFor(userPatch: readonly PatchRow[]): PreparedPatchLayers {
  const overridden = new Set(userPatch.map(patchRowId).filter((id) => id !== undefined));
  return {
    home: CORE_PATCH.filter((row) => !overridden.has(patchRowId(row) ?? "")),
    profile: [...userPatch],
  };
}

const HOST_ENV_REFERENCE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** Resolve `"${VAR}"` references in seed env values against the host environment. */
export function resolveSeedEnv(
  env: Record<string, string> | undefined,
  hostEnv: Record<string, string | undefined> = process.env,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  for (const [key, value] of Object.entries(env ?? {})) {
    resolved[key] = value.replace(HOST_ENV_REFERENCE, (_match, name: string) => {
      const found = hostEnv[name];
      if (found === undefined) {
        throw new ConfigError(`seed env "${key}" references unset host variable "${name}"`);
      }
      return found;
    });
  }
  return resolved;
}
