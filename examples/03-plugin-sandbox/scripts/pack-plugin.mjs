#!/usr/bin/env node
// Pack plugin/ into vendor/dsh-playground-hello-0.1.0.tgz for profile.packages.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const exampleDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pluginDir = join(exampleDir, "plugin");
const vendorDir = join(exampleDir, "vendor");
const tarball = join(vendorDir, "dsh-playground-hello-0.1.0.tgz");
const packCommand = process.env.PLAYGROUND_PACK_COMMAND ?? "pnpm";

mkdirSync(vendorDir, { recursive: true });

const result = spawnSync(packCommand, ["pack", "--pack-destination", vendorDir], {
  cwd: pluginDir,
  encoding: "utf8",
});

if (result.error) {
  console.error(`pack-plugin: cannot run ${packCommand}: ${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  console.error(`pack-plugin: ${packCommand} pack failed with status ${result.status}`);
  process.stderr.write(result.stderr ?? "");
  process.exit(result.status ?? 1);
}
if (!existsSync(tarball)) {
  console.error(`pack-plugin: expected tarball is missing: ${tarball}`);
  process.stderr.write(result.stdout ?? "");
  process.exit(1);
}
console.log(`pack-plugin: wrote ${tarball}`);
