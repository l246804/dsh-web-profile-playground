# 03 Plugin sandbox

<p>English · <a href="./README.zh.md">中文</a></p>

This example packs your own plugin into a tarball and preinstalls it into a target through `profile.packages`. It also shows how to install a plugin from the running Web page.

Shared prerequisites, CLI entry points and the workflow for browser operations and evidence collection are in the [Examples overview](../README.md) and the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md).

## Files

- `plugin/`: a minimal DSH bundle plugin. Its `package.json` declares `dsh.manifestVersion` and `dsh.bundle.patch`. `cordis.patch.yml` uses `insert` to add a `dsh-playground-hello` row. `index.js` is a minimal Cordis plugin.
- `scripts/pack-plugin.mjs`: packs `plugin/` into `vendor/` using `pnpm pack` or the command named by `PLAYGROUND_PACK_COMMAND`. The produced tarball name matches the plugin package name and version in `plugin/package.json` and is referenced by `playground.config.ts`.
- `playground.config.ts`: defines `baseline` (empty) and `withPlugin`, which preinstalls the tarball produced by `pack-plugin.mjs` through `profile.packages`.
- `scenarios/plugin-installed.ts`: restricts `targets` to `withPlugin` and checks that the plugin manager page lists `dsh-playground-hello` as installed and enabled.

## Pack first, then prepare

`profile.packages` requires plugin tarballs that already exist. Pack the plugin in this directory first, then follow the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md) to prepare and verify the `plugin-installed` scenario on `withPlugin`, using the CLI entry point described in the [Examples overview](../README.md):

```sh
node scripts/pack-plugin.mjs
dsh-playground prepare --target withPlugin --scenario plugin-installed
```

To compare with the `baseline` target without the plugin, run `prepare --target baseline` without `--scenario` as a manual preview. Stop workers with `stop` when finished. Generated `vendor/*.tgz` files and `.dsh-playground/` are listed in this directory's `.gitignore`.

## Install a plugin from the running page

The worker image includes `pnpm` and `git`, and the container's `$DSH_HOME`, home directory and `/dsh/tmp` are writable mounts, so installing a local tarball in the Web plugin manager page on a running worker needs no restart:

1. Start the `baseline` target without `--scenario` and get its URL and `dshHome` host path from the CLI output.
2. Copy the packed plugin `.tgz` from `vendor/` into that host `dshHome` directory. Inside the container it appears under `$DSH_HOME`.
3. Open the plugin manager page at the worker URL, choose to install from a local package, and enter the tarball's path under `$DSH_HOME` in the container.
4. Uninstall it again on the same page to compare before and after.

You can also mount `vendor/` read-only into a fresh top-level directory with `mounts` and install from that mount path instead. Avoid putting packages in the container's `/tmp`, which is an in-memory filesystem and does not survive container restarts. Note that rebuilding a worker with `--reset` recreates its `dshHome` from scratch, so any package you copied manually into the old directory must be copied again into the new one.
