# 03 Plugin sandbox

<p>English · <a href="./README.zh.md">中文</a></p>

A plugin sandbox example that preinstalls a packed plugin tarball and also installs plugins from a running Web page.

Shared prerequisites and CLI entry points are in the [Examples overview](../README.md). Run scenarios with the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md), or run `node ../../dist/cli.mjs skill` to print its path.

## What it shows

`playground.config.ts` defines two targets. `withPlugin` preinstalls the packed `dsh-playground-hello` tarball via `profile.packages`; `baseline` starts empty for this example's manual install and comparison demo and is not required config. The `plugin-installed` scenario runs only on `withPlugin` and checks that the plugin manager lists the plugin as installed and enabled.

## Files and configuration

- `plugin/`: a minimal DSH bundle plugin. `package.json` declares `dsh.manifestVersion` and `dsh.bundle.patch`, `cordis.patch.yml` uses `insert` to add a `dsh-playground-hello` row, and `index.js` is a minimal Cordis plugin that logs load and unload.
- `scripts/pack-plugin.mjs`: packs `plugin/` into `vendor/` with `pnpm pack` or the command named by `PLAYGROUND_PACK_COMMAND`. The script's expected tarball filename, the version in `plugin/package.json` and the `packages` path in `playground.config.ts` all name the same file `vendor/dsh-playground-hello-0.1.0.tgz`; bump the version in all three places together.
- `playground.config.ts`: defines `baseline` and `withPlugin`; `withPlugin` preinstalls `./vendor/dsh-playground-hello-0.1.0.tgz`.
- `scenarios/plugin-installed.ts`: id `plugin-installed`; targets `withPlugin`; checks the plugin manager lists `dsh-playground-hello` as installed and enabled, then asks a session whether the plugin is loaded.

## Run and verify

Run from this directory after the shared build in the [overview](../README.md).

1. Pack the plugin. `profile.packages` needs the tarball on disk first:

   ```sh
   node scripts/pack-plugin.mjs
   ```

   Done when the script prints `pack-plugin: wrote .../vendor/dsh-playground-hello-0.1.0.tgz` and exits 0.

2. Start the scenario:

   ```sh
   node ../../dist/cli.mjs prepare --target withPlugin --scenario plugin-installed
   ```

   Done when `prepare` prints `worker <slug>: <url>` and exits 0, with `slug` equal to `withPlugin--plugin-installed`.

3. Drive and verify the scenario with the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md).
   Done when every `rubric` item has a verdict and an evidence pointer.

4. Stop the worker:

   ```sh
   node ../../dist/cli.mjs stop --target withPlugin --scenario plugin-installed
   ```

   Done when `stop` exits 0 and prints `stopped <slug> (target <target>, scenario <scenario>)`.

To preview the same config without the plugin, start `baseline` without `--scenario` with `node ../../dist/cli.mjs prepare --target baseline` and stop it with `node ../../dist/cli.mjs stop --target baseline`.

Generated `vendor/*.tgz` files and `.dsh-playground/` are listed in this directory's `.gitignore`.

## Install a plugin from a running page

The worker image includes `pnpm` and `git`, and the container mounts `$DSH_HOME`, the OS home directory and `/dsh/tmp` read-write, so installing a local tarball in the Web plugin manager needs no container restart.

1. Start the `baseline` target without `--scenario` and read the worker URL and `dshHome` host path from the `prepare` output.
   Done when the output includes the `worker <slug>: <url>` line and the `dshHome <path>` line.
2. Copy the packed tarball from `vendor/` into that host `dshHome` directory. Inside the container it appears under `$DSH_HOME`.
   Done when the tarball exists in `dshHome`.
3. Open the plugin manager page at the worker URL, choose to install from a local package, and enter the tarball path under `$DSH_HOME`.
   Done when the plugin manager lists `dsh-playground-hello` as installed and enabled.
4. Uninstall the plugin on the same page to compare before and after.
   Done when the plugin manager no longer lists it.

You can also mount `vendor/` read-only at a new top-level `/dsh` directory with `mounts` and install from the mount path. Keep packages under `$DSH_HOME` or a mount: `/tmp` is a 512 MB tmpfs that container restarts wipe. `--reset` recreates `dshHome` from scratch, so copy a hand-placed tarball again after a reset.
