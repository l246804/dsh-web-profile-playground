import { z } from "zod";

import { CONTAINER_LAYOUT } from "./container.ts";
import { ConfigError } from "./errors.ts";

const PatchOverrideSchema = z
  .looseObject({
    id: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    disabled: z.boolean().optional(),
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
    readonly: z.boolean().optional(),
  }),
]);
export type SeedAsset = z.infer<typeof SeedAssetSchema>;

export const FileSeedSchema = z.strictObject({
  files: z.record(z.string(), z.string()).optional(),
  assets: z.record(z.string(), SeedAssetSchema).optional(),
});
export type FileSeed = z.infer<typeof FileSeedSchema>;

/** The four seed roots that take `{ files, assets }`. */
export type SeedRoot = "workspace" | "dshHome" | "home" | "profileHome";

export const ProfileSeedSchema = z.strictObject({
  packages: z.array(z.string().min(1)).optional(),
  patch: z.array(PatchRowSchema).optional(),
});

const RESERVED_MOUNT_TARGETS = new Set<string>([
  CONTAINER_LAYOUT.documents,
  CONTAINER_LAYOUT.dshHome,
  CONTAINER_LAYOUT.home,
  CONTAINER_LAYOUT.tmp,
  CONTAINER_LAYOUT.runtime,
]);

/** A custom mount may only open a new top-level directory under /dsh. */
export function mountTargetProblem(target: string): string | null {
  if (!/^\/dsh\/[^/]+$/.test(target)) {
    return 'mount target must be a top-level directory under /dsh (for example "/dsh/team-skills")';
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
  workspace: FileSeedSchema.optional(),
  dshHome: FileSeedSchema.optional(),
  home: FileSeedSchema.optional(),
  profileHome: FileSeedSchema.optional(),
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
  { id: "workspace-controller", config: { documentsDirectory: CONTAINER_LAYOUT.documents } },
];

export type NormalizedFileSeed = {
  files: Record<string, string>;
  assets: Record<string, SeedAsset>;
};

export interface MergedSeed {
  profile: { packages: string[]; patch: PatchRow[] };
  workspace: NormalizedFileSeed;
  dshHome: NormalizedFileSeed;
  home: NormalizedFileSeed;
  profileHome: NormalizedFileSeed;
  env: Record<string, string>;
  mounts: SeedMount[];
}

export interface PreparedPatchLayers {
  /** Home layer (`$DSH_HOME/cordis.patch.yml`, i.e. dshHome/cordis.patch.yml). */
  dshHome: PatchRow[];
  /** Profile layer (`$DSH_HOME/profiles/web/cordis.patch.yml`, i.e. profileHome). */
  profile: PatchRow[];
}

export function patchRowId(row: { id?: string }): string | undefined {
  return row.id;
}

function mergeRootFiles(
  root: SeedRoot,
  target: FileSeed | undefined,
  scenario: FileSeed | undefined,
): NormalizedFileSeed {
  const files: Record<string, string> = {};
  const assets: Record<string, SeedAsset> = {};

  const claim = (key: string, fromScenario: boolean): void => {
    if (Object.hasOwn(files, key) || Object.hasOwn(assets, key)) {
      throw new ConfigError(
        fromScenario
          ? `seed conflict: ${root} path "${key}" is declared by both the target and the scenario`
          : `seed conflict within ${root}: "${key}" is declared twice`,
      );
    }
  };

  for (const [key, content] of Object.entries(target?.files ?? {})) {
    claim(key, false);
    files[key] = content;
  }
  for (const [key, asset] of Object.entries(target?.assets ?? {})) {
    claim(key, false);
    assets[key] = asset;
  }
  for (const [key, content] of Object.entries(scenario?.files ?? {})) {
    claim(key, true);
    files[key] = content;
  }
  for (const [key, asset] of Object.entries(scenario?.assets ?? {})) {
    claim(key, true);
    assets[key] = asset;
  }
  return { files, assets };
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

  return {
    profile: { packages, patch: userPatch },
    workspace: mergeRootFiles("workspace", target?.workspace, scenario?.workspace),
    dshHome: mergeRootFiles("dshHome", target?.dshHome, scenario?.dshHome),
    home: mergeRootFiles("home", target?.home, scenario?.home),
    profileHome: mergeRootFiles("profileHome", target?.profileHome, scenario?.profileHome),
    env: mergeEnv(target?.env, scenario?.env),
    mounts: mergeMounts(target?.mounts, scenario?.mounts),
  };
}

/**
 * Split user patch rows into the two file layers DSH reads. User rows go to the profile
 * patch so the Settings page sees them; isolation rows go to $DSH_HOME/cordis.patch.yml
 * except when a user row overrides the same id.
 */
export function patchLayersFor(userPatch: readonly PatchRow[]): PreparedPatchLayers {
  const overridden = new Set(userPatch.map(patchRowId).filter((id) => id !== undefined));
  return {
    dshHome: CORE_PATCH.filter((row) => !overridden.has(patchRowId(row) ?? "")),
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
