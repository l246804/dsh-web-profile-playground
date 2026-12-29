#!/usr/bin/env node
// Build the host-side inputs this example needs from a local dsh-pstack checkout:
//   vendor/dsh-pstack.tgz  for the withPlugin target profile.packages
//   native/pstack/         copied by the native target mounts
// Set DSH_PSTACK_ROOT, or rely on the default ../../../dsh-pstack.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const exampleDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pstackRoot = resolve(
  process.env.DSH_PSTACK_ROOT ?? join(exampleDir, "..", "..", "..", "dsh-pstack"),
);

function fail(message) {
  console.error(`prepare-pstack: ${message}`);
  process.exit(1);
}

if (!existsSync(join(pstackRoot, "package.json"))) {
  fail(`no dsh-pstack checkout at ${pstackRoot}; set DSH_PSTACK_ROOT`);
}

let pkg;
try {
  pkg = JSON.parse(readFileSync(join(pstackRoot, "package.json"), "utf8"));
} catch (error) {
  fail(`cannot read ${join(pstackRoot, "package.json")}: ${error.message}`);
}
if (pkg.name !== "dsh-pstack") fail(`expected dsh-pstack at ${pstackRoot}, found ${pkg.name}`);

const vendorDir = join(exampleDir, "vendor");
mkdirSync(vendorDir, { recursive: true });

const result = spawnSync("pnpm", ["pack", "--pack-destination", vendorDir], {
  cwd: pstackRoot,
  encoding: "utf8",
});
if (result.error) fail(`cannot run pnpm: ${result.error.message}`);
if (result.status !== 0) {
  fail(`pnpm pack failed with status ${result.status}\n${result.stderr ?? ""}`);
}

const candidates = readdirSync(vendorDir).filter(
  (name) => name.startsWith("dsh-pstack-") && name.endsWith(".tgz"),
);
const produced = candidates.find((name) => name !== "dsh-pstack.tgz");
if (produced === undefined) {
  fail(`pnpm pack did not write a dsh-pstack tarball into ${vendorDir}`);
}
const tarball = join(vendorDir, "dsh-pstack.tgz");
renameSync(join(vendorDir, produced), tarball);

const nativeSource = join(pstackRoot, "native", "pstack");
if (!existsSync(nativeSource)) fail(`native tree is missing: ${nativeSource}`);
const nativeDestination = join(exampleDir, "native", "pstack");
rmSync(nativeDestination, { recursive: true, force: true });
mkdirSync(dirname(nativeDestination), { recursive: true });
cpSync(nativeSource, nativeDestination, { recursive: true });

console.log(`prepare-pstack: wrote ${tarball}`);
console.log(`prepare-pstack: copied ${nativeSource} to ${nativeDestination}`);
