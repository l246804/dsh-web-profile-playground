import { readFileSync } from "node:fs";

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
  return {
    name: raw.name,
    version: raw.version,
    description: typeof raw.description === "string" ? raw.description : "",
    bin: raw.bin && typeof raw.bin === "object" ? raw.bin : {},
    engines: raw.engines && typeof raw.engines === "object" ? raw.engines : {},
  };
}

const meta = readPackageMeta();

/** npm package name from package.json. */
export const PACKAGE_NAME = meta.name;
/** Package version from package.json, used by CLI `--version`. */
export const PACKAGE_VERSION = meta.version;
/** Package description from package.json. */
export const PACKAGE_DESCRIPTION = meta.description;
/** Primary CLI binary name declared in package.json `bin`. */
export const CLI_BIN_NAME = Object.keys(meta.bin)[0] ?? "dsh-playground";
/** Minimum Node version string declared in package.json `engines.node` (for example "24.22.3"). */
export const MIN_NODE_VERSION = (meta.engines.node ?? ">=24.0.0").replace(/^[>=~^v]+/, "");

/** Compare a dotted version against a minimum version, returning true when at least the minimum. */
export function versionAtLeast(current: string, minimum: string): boolean {
  const parse = (value: string): number[] =>
    value.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(current);
  const b = parse(minimum);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left > right;
  }
  return true;
}
