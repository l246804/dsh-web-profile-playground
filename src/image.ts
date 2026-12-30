import { fileURLToPath } from "node:url";

import { runCommand } from "./container.ts";
import { EnvironmentError } from "./errors.ts";
import { CLI_BIN_NAME } from "./package-meta.ts";

const IMAGE_REPOSITORY = CLI_BIN_NAME;

/** Docker's architecture names, kept aligned with process.arch for local builds. */
function hostArch(): "amd64" | "arm64" {
  if (process.arch === "x64") return "amd64";
  if (process.arch === "arm64") return "arm64";
  throw new Error(`unsupported host architecture: ${process.arch}`);
}

export function imageTag(version: string, arch = hostArch()): string {
  return `${IMAGE_REPOSITORY}:${version}-${arch}`;
}

/** The `dsh` executable used for host lookups and version pinning. */
function dshBin(): string {
  return process.env.DSH_BIN ?? "dsh";
}

/** The dsh version the worker image must match. The host's dsh is the source of truth. */
export async function dshVersion(command = dshBin()): Promise<string> {
  const result = await runCommand([command, "--version"], 15_000);
  if (!result.ok || result.stdout.trim() === "") {
    throw new EnvironmentError(
      `cannot read the dsh version with ${command}: ${result.stderr || result.stdout}`,
    );
  }
  return result.stdout.trim().split(/\r?\n/)[0] ?? "";
}

function dockerContext(): string {
  return fileURLToPath(new URL("../docker", import.meta.url));
}

async function imageExists(containerCommand: string[], tag: string): Promise<boolean> {
  const result = await runCommand([...containerCommand, "image", "inspect", tag], 15_000);
  return result.ok;
}

async function imageVersion(containerCommand: string[], tag: string): Promise<string | null> {
  const result = await runCommand(
    [...containerCommand, "run", "--rm", "--entrypoint", "dsh", tag, "--version"],
    30_000,
  );
  if (!result.ok) return null;
  return result.stdout.trim().split(/\r?\n/)[0] ?? null;
}

async function imagePnpmVersion(containerCommand: string[], tag: string): Promise<string | null> {
  const result = await runCommand(
    [...containerCommand, "run", "--rm", "--entrypoint", "pnpm", tag, "--version"],
    30_000,
  );
  if (!result.ok) return null;
  const version = result.stdout.trim().split(/\r?\n/)[0] ?? "";
  return version === "" ? null : version;
}

export async function imageProblems(containerCommand: string[], version = ""): Promise<string[]> {
  const resolvedVersion = version || (await dshVersion());
  const tag = imageTag(resolvedVersion);
  const buildHint = `run ${CLI_BIN_NAME} image build`;
  if (!(await imageExists(containerCommand, tag))) {
    return [`playground image ${tag} is missing; ${buildHint}`];
  }
  const actual = await imageVersion(containerCommand, tag);
  if (actual !== resolvedVersion) {
    return [
      `playground image ${tag} runs dsh ${actual ?? "unknown"}, host runs ${resolvedVersion}; ${buildHint}`,
    ];
  }
  if ((await imagePnpmVersion(containerCommand, tag)) === null) {
    return [`playground image ${tag} has no usable pnpm; ${buildHint}`];
  }
  return [];
}

export async function buildImage(containerCommand: string[], version = ""): Promise<string> {
  const resolvedVersion = version || (await dshVersion());
  const tag = imageTag(resolvedVersion);
  const result = await runCommand(
    [
      ...containerCommand,
      "build",
      "--build-arg",
      `DSH_VERSION=${resolvedVersion}`,
      "-t",
      tag,
      dockerContext(),
    ],
    600_000,
  );
  if (!result.ok) {
    throw new EnvironmentError(
      `image build failed with status ${result.status}: ${result.stderr || result.stdout}`,
    );
  }
  return tag;
}

export async function currentImageTag(): Promise<string> {
  return imageTag(await dshVersion());
}
