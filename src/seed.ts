import { posix } from "node:path";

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

const FORBIDDEN_FILES: Record<SeedRoot, readonly string[]> = {
  workspace: [],
  home: [],
  dshHome: ["cordis.patch.yml"],
  profileHome: ["cordis.patch.yml", "package.json"],
};

/**
 * Canonical relative POSIX path for a destination inside a seed root.
 * Rejects absolute paths, root itself, and paths that escape upward.
 */
export function normalizeSeedPath(value: string): string {
  const normalized = posix.normalize(value.replaceAll("\\", "/"));
  if (
    normalized === "" ||
    normalized === "." ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    posix.isAbsolute(normalized)
  ) {
    throw new ConfigError(
      `seed path escapes its root or is not a valid relative file path: ${value}`,
    );
  }
  return normalized;
}

function isInsideOrEqual(parent: string, child: string): boolean {
  return child === parent || child.startsWith(`${parent}/`);
}

export type NormalizedFileSeed = {
  files: Record<string, string>;
  assets: Record<string, SeedAsset>;
};

/** Validate and normalize one root's `{ files, assets }` map into canonical keys. */
export function normalizeFileSeed(root: SeedRoot, seed: FileSeed | undefined): NormalizedFileSeed {
  const entries: Array<{ key: string; kind: "file" | "asset"; value: string | SeedAsset }> = [];
  for (const [key, content] of Object.entries(seed?.files ?? {})) {
    entries.push({ key: normalizeSeedPath(key), kind: "file", value: content });
  }
  for (const [key, asset] of Object.entries(seed?.assets ?? {})) {
    entries.push({ key: normalizeSeedPath(key), kind: "asset", value: asset });
  }

  const forbidden = FORBIDDEN_FILES[root];
  for (const item of entries) {
    if (forbidden.includes(item.key)) {
      throw new ConfigError(
        item.key === "cordis.patch.yml"
          ? `${root} writes "${item.key}" directly; use profile.patch to configure patch rows instead`
          : `${root} writes "${item.key}" directly; use profile.packages to install profile packages instead`,
      );
    }
  }

  for (let i = 0; i < entries.length; i += 1) {
    const current = entries[i];
    if (current === undefined) continue;
    for (let j = i + 1; j < entries.length; j += 1) {
      const other = entries[j];
      if (other === undefined) continue;
      if (isInsideOrEqual(current.key, other.key) || isInsideOrEqual(other.key, current.key)) {
        throw new ConfigError(
          `seed conflict within ${root}: "${current.key}" and "${other.key}" overlap as a file and a directory`,
        );
      }
    }
  }

  const files = Object.fromEntries(
    entries.filter((item) => item.kind === "file").map((item) => [item.key, item.value]),
  ) as Record<string, string>;
  const assets = Object.fromEntries(
    entries.filter((item) => item.kind === "asset").map((item) => [item.key, item.value]),
  ) as Record<string, SeedAsset>;
  return { files, assets };
}

/** Schema factory binding FileSeed validation to its enclosing root. */
function FileSeedForRoot(root: SeedRoot) {
  return z
    .strictObject({
      files: z.record(z.string(), z.string()).optional(),
      assets: z.record(z.string(), SeedAssetSchema).optional(),
    })
    .superRefine((value, ctx) => {
      try {
        normalizeFileSeed(root, value);
      } catch (error) {
        ctx.addIssue({
          code: "custom",
          message: error instanceof Error ? error.message : String(error),
        });
      }
    });
}

/** Four optional root-specific file seed schemas keyed by SeedRoot. */
export const RootFileSeedSchemas = {
  workspace: FileSeedForRoot("workspace").optional(),
  dshHome: FileSeedForRoot("dshHome").optional(),
  home: FileSeedForRoot("home").optional(),
  profileHome: FileSeedForRoot("profileHome").optional(),
};

/** File and asset map shape for one seed root. */
export interface FileSeed {
  files?: Record<string, string>;
  assets?: Record<string, SeedAsset>;
}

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
  const segment = target.startsWith("/dsh/") ? target.slice("/dsh/".length) : "";
  if (
    segment === "" ||
    segment === "." ||
    segment === ".." ||
    segment.includes("/") ||
    segment.includes("\\") ||
    segment.includes(":") ||
    segment.split("").some((char) => char.charCodeAt(0) < 32)
  ) {
    return 'mount target must be a top-level directory name under /dsh (for example "/dsh/team-skills")';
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
  const seen = new Set<string>();
  for (const mount of mounts) {
    const problem = mountTargetProblem(mount.target);
    if (problem !== null) {
      ctx.addIssue({ code: "custom", path: ["target"], message: problem });
    }
    if (seen.has(mount.target)) {
      ctx.addIssue({
        code: "custom",
        path: ["target"],
        message: `duplicate mount target "${mount.target}"`,
      });
    }
    seen.add(mount.target);
  }
});

function seedShape() {
  return {
    profile: ProfileSeedSchema.optional(),
    workspace: RootFileSeedSchemas.workspace,
    dshHome: RootFileSeedSchemas.dshHome,
    home: RootFileSeedSchemas.home,
    profileHome: RootFileSeedSchemas.profileHome,
    env: z.record(z.string(), z.string()).optional(),
    mounts: SeedMountsSchema.optional(),
  };
}

/** The fields a target and a scenario share: everything a worker is seeded with. */
export const SeedFields = z.strictObject(seedShape());
export type Seed = z.infer<typeof SeedFields>;
/** Zod shape of SeedFields for composing strict schema objects. */
export const SeedSchemaShape = seedShape();

/**
 * The isolation baseline every worker needs: live reload must stay off because the
 * worker serves a built artifact, and DSH creates its workspace under /dsh/documents.
 */
export const CORE_PATCH: readonly PatchRow[] = [
  { id: "hmr", disabled: true },
  { id: "client-hmr", disabled: true },
  { id: "workspace-controller", config: { documentsDirectory: CONTAINER_LAYOUT.documents } },
];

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
  const left = normalizeFileSeed(root, target);
  const right = normalizeFileSeed(root, scenario);
  const files: Record<string, string> = { ...left.files };
  const assets: Record<string, SeedAsset> = { ...left.assets };

  const claim = (key: string): boolean => {
    if (Object.hasOwn(files, key) || Object.hasOwn(assets, key)) {
      throw new ConfigError(
        `seed conflict: ${root} path "${key}" is declared by both the target and the scenario`,
      );
    }
    return true;
  };
  const assertNoOverlap = (key: string): void => {
    for (const existing of [...Object.keys(files), ...Object.keys(assets)]) {
      if (isInsideOrEqual(existing, key) || isInsideOrEqual(key, existing)) {
        throw new ConfigError(
          `seed conflict: ${root} path "${key}" overlaps with "${existing}" declared by target and scenario`,
        );
      }
    }
  };

  for (const [key, content] of Object.entries(right.files)) {
    claim(key);
    assertNoOverlap(key);
    files[key] = content;
  }
  for (const [key, asset] of Object.entries(right.assets)) {
    claim(key);
    assertNoOverlap(key);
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
  const targetKeys = new Set(Object.keys(target ?? {}));
  for (const key of Object.keys(scenario ?? {})) {
    if (targetKeys.has(key)) {
      throw new ConfigError(
        `seed conflict: env key "${key}" is declared by both the target and the scenario`,
      );
    }
  }
  return Object.fromEntries([...Object.entries(target ?? {}), ...Object.entries(scenario ?? {})]);
}

function mergeMounts(
  target: readonly SeedMount[] | undefined,
  scenario: readonly SeedMount[] | undefined,
): SeedMount[] {
  for (const mounts of [target, scenario]) {
    const seen = new Set<string>();
    for (const mount of mounts ?? []) {
      const problem = mountTargetProblem(mount.target);
      if (problem !== null) throw new ConfigError(problem);
      if (seen.has(mount.target)) {
        throw new ConfigError(`seed conflict within mounts: duplicate target "${mount.target}"`);
      }
      seen.add(mount.target);
    }
  }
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
 * scenario may add to it, but the same normalized destination path or env key in both
 * is an error instead of a silent overwrite.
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
  return Object.fromEntries(
    Object.entries(env ?? {}).map(([key, value]) => [
      key,
      value.replace(HOST_ENV_REFERENCE, (_match, name: string) => {
        if (!Object.hasOwn(hostEnv, name) || hostEnv[name] === undefined) {
          throw new ConfigError(`seed env "${key}" references unset host variable "${name}"`);
        }
        return hostEnv[name] as string;
      }),
    ]),
  );
}
