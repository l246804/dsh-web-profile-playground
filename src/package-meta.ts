import { readFileSync } from "node:fs";

import { satisfies } from "semver";

interface PackageMeta {
  name: string;
  version: string;
  description: string;
  bin: Record<string, string>;
  engines: Record<string, string>;
}

/** Read package.json beside src/ or dist/ so CLI and library constants share one source. */
function readPackageMeta(): PackageMeta {
  const url = new URL("../package.json", import.meta.url);
  const raw = JSON.parse(readFileSync(url, "utf8")) as Partial<PackageMeta>;
  if (typeof raw.name !== "string" || typeof raw.version !== "string") {
    throw new Error(`invalid package.json metadata at ${url.pathname}`);
  }
  const engines = raw.engines;
  if (
    typeof raw.description !== "string" ||
    raw.description === "" ||
    !raw.bin ||
    typeof raw.bin !== "object" ||
    !engines ||
    typeof engines.node !== "string" ||
    engines.node === ""
  ) {
    throw new Error(
      `package.json at ${url.pathname} must define description, bin and engines.node`,
    );
  }
  return {
    name: raw.name,
    version: raw.version,
    description: raw.description,
    bin: raw.bin,
    engines,
  };
}

const meta = readPackageMeta();

const primaryBin = Object.keys(meta.bin)[0];
if (primaryBin === undefined) {
  throw new Error("package.json bin map must declare at least one command");
}

/** npm package name from package.json. */
export const PACKAGE_NAME = meta.name;
/** Package version from package.json, used by CLI `--version`. */
export const PACKAGE_VERSION = meta.version;
/** Package description from package.json. */
export const PACKAGE_DESCRIPTION = meta.description;
/** Primary CLI binary name declared in package.json `bin`. */
export const CLI_BIN_NAME = primaryBin;
/** Node engine range from package.json `engines.node` (for example "^24.22.3 || >=26.13.1"). */
export const NODE_ENGINE_RANGE = meta.engines.node;

/** True when a Node version satisfies a semver range such as `engines.node`. */
export function satisfiesNodeEngine(version: string, range = NODE_ENGINE_RANGE): boolean {
  return satisfies(version, range);
}
