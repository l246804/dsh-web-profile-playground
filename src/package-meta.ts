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
/** Node engine range from package.json `engines.node` (for example "^24.22.3 || >=26.13.1"). */
export const NODE_ENGINE_RANGE = meta.engines.node ?? "^24.22.3 || >=26.13.1";

function compareVersions(left: string, right: string): number {
  const a = left.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const b = right.split(".").map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * True when a Node version satisfies an `||`-separated engine range. A branch is a
 * space-separated list of `^x.y.z` (same major, at least x.y.z) and `>=x.y.z` clauses.
 */
export function satisfiesNodeEngine(version: string, range = NODE_ENGINE_RANGE): boolean {
  return range.split("||").some((branch) =>
    branch
      .trim()
      .split(/\s+/)
      .every((clause) => {
        if (clause.startsWith("^")) {
          const minimum = clause.slice(1);
          return (
            version.split(".")[0] === minimum.split(".")[0] &&
            compareVersions(version, minimum) >= 0
          );
        }
        if (clause.startsWith(">=")) return compareVersions(version, clause.slice(2)) >= 0;
        return false;
      }),
  );
}
