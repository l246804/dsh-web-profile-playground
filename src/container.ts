import { execa } from "execa";

/** The port DSH binds inside the container; bridge mode publishes it on the host. */
export const CONTAINER_PORT = 8080;

/** The DSH profile managed by this playground. */
export const WORKER_PROFILE_NAME = "web";

/** Default container CLI used by doctor and image build when no config file is present. */
export const DEFAULT_CONTAINER_COMMAND: readonly string[] = ["docker"];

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

export const NETWORK_MODES = ["bridge", "host"] as const;
export type NetworkMode = (typeof NETWORK_MODES)[number];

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
  /** Host address the bridge publishes to; a non-loopback publicHost binds only that interface. */
  publishHost: string;
  hostPort: number;
  containerPort: number;
  /** Extra arguments after the image name, handed to `dsh web` by the entrypoint's `"$@"`. */
  webArgs?: string[];
}

/** The built-in host directories of one worker, always mounted at CONTAINER_LAYOUT paths. */
interface ContainerPaths {
  /** Host directory mounted at CONTAINER_LAYOUT.home (OS HOME). */
  home: string;
  /** Host directory mounted at CONTAINER_LAYOUT.dshHome (DSH_HOME). */
  dshHome: string;
  documents: string;
  tmp: string;
  runtime: string;
}

interface ContainerSpecInput {
  /** Worker slug; the container name is derived from it so leftovers stay identifiable. */
  slug: string;
  image: string;
  paths: ContainerPaths;
  networkMode: NetworkMode;
  hostPort: number;
  /** Host address to publish to in bridge mode; defaults to the loopback interface. */
  publishHost?: string;
  /** Address `dsh web` binds inside the container in host mode; loopback by default. */
  bindHost?: string;
  /** Arguments passed after the image name, e.g. `--public-url` and `--trusted-host`. */
  webArgs?: string[];
  /** Extra read-only mounts, e.g. a native resource tree seeded by `mounts`. */
  extraMounts?: ContainerMount[];
  /** Extra environment variables; core variables always win over these. */
  extraEnv?: Record<string, string>;
}

/** The container name of a worker. One derivation, used by the spec and by the worker state. */
export function containerName(slug: string): string {
  return `dsh-playground-${slug}`;
}

/** Whether a host string names the local loopback interface. */
export function isLoopbackHost(host: string): boolean {
  return host === "localhost" || host === "::1" || /^127(?:\.\d{1,3}){3}$/.test(host);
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
    // Bridge containers keep the entrypoint default so they listen on eth0, which the
    // published host port forwards to. Host networking binds the requested address, or
    // loopback so the default public URL stays reachable.
    ...(networkMode === "host" ? { DSH_HOST: input.bindHost ?? "127.0.0.1" } : {}),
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
    name: containerName(input.slug),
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
    publishHost: input.publishHost ?? "127.0.0.1",
    hostPort,
    containerPort,
    webArgs: input.webArgs ?? [],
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
    args.push(
      "--publish",
      `${spec.publishHost}:${String(spec.hostPort)}:${String(spec.containerPort)}`,
    );
  }
  if (spec.networkMode === "host") args.push("--network", "host");
  else args.push("--add-host", "host.docker.internal:host-gateway");
  for (const [key, value] of Object.entries(spec.env)) {
    args.push("--env", `${key}=${value}`);
  }
  args.push(spec.image);
  args.push(...(spec.webArgs ?? []));
  return args;
}

export interface CommandResult {
  ok: boolean;
  status: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/** Streaming hooks for runCommand. `onOutput` receives stdout and stderr chunks as they arrive. */
export interface RunCommandOptions {
  onOutput?: (chunk: string) => void;
}

const MAX_BUFFER = 32 * 1024 * 1024;

/**
 * Run a container CLI and report its result. Timeouts kill with SIGKILL so a child
 * that traps SIGTERM and exits 0 never looks like a successful run. With `onOutput`,
 * chunks stream to the caller while the full output stays buffered in the result.
 */
export async function runCommand(
  argv: readonly string[],
  timeoutMs = 30_000,
  options: RunCommandOptions = {},
): Promise<CommandResult> {
  const [command, ...args] = argv;
  if (command === undefined) throw new Error("runCommand needs a command to run");
  const subprocess = execa(command, args, {
    timeout: timeoutMs,
    killSignal: "SIGKILL",
    reject: false,
    maxBuffer: MAX_BUFFER,
    stdin: "ignore",
  });
  const { onOutput } = options;
  if (onOutput !== undefined) {
    for (const stream of [subprocess.stdout, subprocess.stderr]) {
      if (stream === null) continue;
      stream.setEncoding("utf8");
      stream.on("data", onOutput);
    }
  }
  const result = await subprocess;
  const timedOut = result.timedOut === true || result.isTerminated === true;
  const stderrParts: string[] = [];
  if (result.stderr) stderrParts.push(result.stderr);
  if (timedOut) stderrParts.push(`command timed out after ${timeoutMs}ms`);
  if (!timedOut && result.failed && !result.stderr) {
    const fallback =
      result.shortMessage || result.message || `command exited with status ${result.exitCode ?? 1}`;
    stderrParts.push(fallback);
  }
  const status = timedOut ? 1 : (result.exitCode ?? 1);
  return {
    ok: status === 0 && !timedOut,
    status,
    stdout: result.stdout ?? "",
    stderr: stderrParts.join("\n"),
    timedOut,
  };
}
