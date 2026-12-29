import { spawnSync } from "node:child_process";

/** The port DSH binds inside the container; bridge mode publishes it on the host. */
export const CONTAINER_PORT = 8080;

/** The DSH profile managed by this playground. */
export const WORKER_PROFILE_NAME = "web";

/** The only paths a worker container ever sees. Host paths never leak in. */
const CONTAINER_DOCUMENTS = "/dsh/documents";
export const CONTAINER_LAYOUT = {
  /** OS user home directory (`HOME`, `os.homedir()`, `~`); default parent of `~/.agents`. */
  home: "/dsh/home",
  /** DSH data home (`DSH_HOME`); holds profiles/, sessions/, home patch and .env. */
  dshHome: "/dsh/dsh-home",
  documents: CONTAINER_DOCUMENTS,
  // DSH creates its first workspace under the configured Documents directory.
  workspace: `${CONTAINER_DOCUMENTS}/deepseek-harness/default-workspace`,
  tmp: "/dsh/tmp",
  runtime: "/dsh/runtime",
} as const;

/** Profile-specific directory inside DSH_HOME (web profile). */
export const CONTAINER_PROFILE_DIR = `${CONTAINER_LAYOUT.dshHome}/profiles/${WORKER_PROFILE_NAME}`;

/** Names of the four seed roots a target or scenario may write into. */
export type SeedRoot = "workspace" | "dshHome" | "home" | "profileHome";

/** Container directory that each seed root writes into. */
export const SEED_ROOT_PATHS: Record<SeedRoot, string> = {
  workspace: CONTAINER_LAYOUT.workspace,
  dshHome: CONTAINER_LAYOUT.dshHome,
  home: CONTAINER_LAYOUT.home,
  profileHome: CONTAINER_PROFILE_DIR,
};

export type NetworkMode = "bridge" | "host";

export interface ContainerMount {
  source: string;
  target: string;
  readonly: boolean;
}

export interface ContainerSpec {
  name: string;
  image: string;
  user: string | null;
  workdir: string;
  mounts: ContainerMount[];
  env: Record<string, string>;
  networkMode: NetworkMode;
  hostPort: number;
  containerPort: number;
}

/** The built-in host directories of one worker, always mounted at CONTAINER_LAYOUT paths. */
export interface ContainerPaths {
  /** Host directory mounted at CONTAINER_LAYOUT.home (OS HOME). */
  home: string;
  /** Host directory mounted at CONTAINER_LAYOUT.dshHome (DSH_HOME). */
  dshHome: string;
  documents: string;
  tmp: string;
  runtime: string;
}

export interface ContainerSpecInput {
  /** Worker key; the container name is derived from it so leftovers stay identifiable. */
  key: string;
  image: string;
  paths: ContainerPaths;
  networkMode: NetworkMode;
  hostPort: number;
  /** Extra read-only mounts, e.g. a native resource tree seeded by `mounts`. */
  extraMounts?: ContainerMount[];
  /** Extra environment variables; core variables always win over these. */
  extraEnv?: Record<string, string>;
}

/** The container name of a worker. One derivation, used by the spec and by the worker state. */
export function containerName(key: string): string {
  return `dsh-playground-${key}`;
}

function containerUser(): string | null {
  if (process.platform !== "linux") return null;
  const uid = process.getuid?.();
  const gid = process.getgid?.();
  if (uid === undefined || gid === undefined) {
    throw new Error("cannot resolve the Linux host uid/gid for the worker container");
  }
  return `${uid}:${gid}`;
}

/**
 * Everything the agent may reach is an explicit mount under /dsh: documents (holding the
 * default workspace), the worker home, the two temp dirs and any explicit extraMounts.
 * The repository, the host home and every other worker's files stay on the host.
 */
export function containerSpec(input: ContainerSpecInput): ContainerSpec {
  const { paths, image, hostPort, networkMode } = input;
  // Host networking shares the host port space, so the container binds the host port.
  const containerPort = networkMode === "host" ? hostPort : CONTAINER_PORT;
  const mounts: ContainerMount[] = [
    { source: paths.documents, target: CONTAINER_LAYOUT.documents, readonly: false },
    { source: paths.dshHome, target: CONTAINER_LAYOUT.dshHome, readonly: false },
    { source: paths.home, target: CONTAINER_LAYOUT.home, readonly: false },
    { source: paths.tmp, target: CONTAINER_LAYOUT.tmp, readonly: false },
    { source: paths.runtime, target: CONTAINER_LAYOUT.runtime, readonly: false },
    ...(input.extraMounts ?? []),
  ];
  const coreEnv: Record<string, string> = {
    DSH_HOME: CONTAINER_LAYOUT.dshHome,
    HOME: CONTAINER_LAYOUT.home,
    XDG_RUNTIME_DIR: CONTAINER_LAYOUT.runtime,
    TMPDIR: CONTAINER_LAYOUT.tmp,
    DSH_PORT: String(containerPort),
    ...(networkMode === "host" ? { DSH_HOST: "127.0.0.1" } : {}),
  };
  const coreEnvNames = new Set([
    "DSH_HOME",
    "HOME",
    "XDG_RUNTIME_DIR",
    "TMPDIR",
    "DSH_PORT",
    "DSH_HOST",
  ]);
  const extraEnv = Object.fromEntries(
    Object.entries(input.extraEnv ?? {}).filter(([key]) => !coreEnvNames.has(key)),
  );
  return {
    name: containerName(input.key),
    image,
    // Docker Desktop maps bind-mount ownership itself; Linux uses the host uid/gid.
    user: containerUser(),
    workdir: CONTAINER_LAYOUT.workspace,
    mounts,
    env: {
      ...extraEnv,
      ...coreEnv,
    },
    networkMode,
    hostPort,
    containerPort,
  };
}

/** Pure translation from a spec to a Docker-compatible run argv, kept separate for tests. */
export function dockerRunArgs(spec: ContainerSpec): string[] {
  const args = [
    "run",
    "--detach",
    "--name",
    spec.name,
    "--read-only",
    "--init",
    "--tmpfs",
    "/tmp:rw,size=512m",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--workdir",
    spec.workdir,
  ];
  if (spec.user !== null) args.push("--user", spec.user);
  for (const mount of spec.mounts) {
    args.push("-v", `${mount.source}:${mount.target}:${mount.readonly ? "ro" : "rw"}`);
  }
  if (spec.networkMode === "bridge") {
    args.push("--publish", `127.0.0.1:${String(spec.hostPort)}:${String(spec.containerPort)}`);
  }
  if (spec.networkMode === "host") args.push("--network", "host");
  else args.push("--add-host", "host.docker.internal:host-gateway");
  for (const [key, value] of Object.entries(spec.env)) {
    args.push("--env", `${key}=${value}`);
  }
  args.push(spec.image);
  return args;
}

export interface CommandResult {
  status: number;
  stdout: string;
  stderr: string;
}

/**
 * Run a container CLI and report what happened. The argv starts with the binary, so a
 * configured command like ["nerdctl", "--namespace", "dsh-playground"] composes directly.
 */
export function runCommand(argv: readonly string[], timeoutMs = 30_000): CommandResult {
  const [command, ...args] = argv;
  if (command === undefined) throw new Error("runCommand needs a command to run");
  const result = spawnSync(command, args, { encoding: "utf8", timeout: timeoutMs });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? result.error?.message ?? "",
  };
}
