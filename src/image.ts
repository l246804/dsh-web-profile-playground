import { fileURLToPath } from "node:url";

import { runCommand } from "./container.ts";
import { EnvironmentError } from "./errors.ts";
import { CLI_BIN_NAME } from "./package-meta.ts";

export const IMAGE_REPOSITORY = CLI_BIN_NAME;

/** Docker's architecture names, kept aligned with process.arch for local builds. */
export function hostArch(): "amd64" | "arm64" {
  if (process.arch === "x64") return "amd64";
  if (process.arch === "arm64") return "arm64";
  throw new Error(`unsupported host architecture: ${process.arch}`);
}

export function imageTag(version: string, arch = hostArch()): string {
  return `${IMAGE_REPOSITORY}:${version}-${arch}`;
}

/** The `dsh` executable used for host lookups and version pinning. */
export function dshBin(): string {
  return process.env.DSH_BIN ?? "dsh";
}

/** The dsh version the worker image must match. The host's dsh is the source of truth. */
export function dshVersion(command = dshBin()): string {
  const result = runCommand([command, "--version"], 15_000);
  if (result.status !== 0 || result.stdout.trim() === "") {
    throw new EnvironmentError(
      `cannot read the dsh version with ${command}: ${result.stderr || result.stdout}`,
    );
  }
  return result.stdout.trim().split(/\r?\n/)[0] ?? "";
}

export function dockerContext(): string {
  return fileURLToPath(new URL("../docker", import.meta.url));
}

export function imageExists(containerCommand: string[], tag: string): boolean {
  return runCommand([...containerCommand, "image", "inspect", tag], 15_000).status === 0;
}

export function imageVersion(containerCommand: string[], tag: string): string | null {
  const result = runCommand(
    [...containerCommand, "run", "--rm", "--entrypoint", "dsh", tag, "--version"],
    30_000,
  );
  if (result.status !== 0) return null;
  return result.stdout.trim().split(/\r?\n/)[0] ?? null;
}

export function imagePnpmVersion(containerCommand: string[], tag: string): string | null {
  const result = runCommand(
    [...containerCommand, "run", "--rm", "--entrypoint", "pnpm", tag, "--version"],
    30_000,
  );
  if (result.status !== 0) return null;
  const version = result.stdout.trim().split(/\r?\n/)[0] ?? "";
  return version === "" ? null : version;
}

export function imageProblems(containerCommand: string[], version = dshVersion()): string[] {
  const tag = imageTag(version);
  if (!imageExists(containerCommand, tag)) {
    return [`playground image ${tag} is missing; run dsh-playground image build`];
  }
  const actual = imageVersion(containerCommand, tag);
  if (actual !== version) {
    return [
      `playground image ${tag} runs dsh ${actual ?? "unknown"}, host runs ${version}; run dsh-playground image build`,
    ];
  }
  if (imagePnpmVersion(containerCommand, tag) === null) {
    return [`playground image ${tag} has no usable pnpm; run dsh-playground image build`];
  }
  return [];
}

export function buildImage(containerCommand: string[], version = dshVersion()): string {
  const tag = imageTag(version);
  const result = runCommand(
    [
      ...containerCommand,
      "build",
      "--build-arg",
      `DSH_VERSION=${version}`,
      "-t",
      tag,
      dockerContext(),
    ],
    600_000,
  );
  if (result.status !== 0) {
    throw new EnvironmentError(
      `image build failed with status ${result.status}: ${result.stderr || result.stdout}`,
    );
  }
  return tag;
}

export function currentImageTag(): string {
  return imageTag(dshVersion());
}
