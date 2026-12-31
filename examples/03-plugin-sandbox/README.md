# 03 Plugin sandbox

<p>English · <a href="./README.zh.md">中文</a></p>

Preinstall a packed plugin tarball or install one from a running Web page. Shared prerequisites and entry points are in the [Examples overview](../README.md); use the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md) or `node ../../dist/cli.mjs skill`.

## What it shows

`withPlugin` preinstalls `vendor/dsh-playground-hello-0.1.0.tgz` through `profile.packages`. `baseline` is empty for the manual install and comparison demo. The `plugin-installed` scenario runs only on `withPlugin` and checks that the plugin manager lists the plugin as installed and enabled.

## Files and configuration

- `plugin/`: minimal DSH bundle plugin. `package.json` declares `dsh.manifestVersion` and `dsh.bundle.patch`; `cordis.patch.yml` inserts `dsh-playground-hello`; `index.js` logs load and unload.
- `scripts/pack-plugin.mjs`: runs `pnpm pack` or `PLAYGROUND_PACK_COMMAND`. Its output filename, the package version and the config `packages` path must stay `vendor/dsh-playground-hello-0.1.0.tgz`; change all three together.
- `playground.config.ts`: defines `baseline` and `withPlugin`.
- `scenarios/plugin-installed.ts`: targets `withPlugin`, checks installed and enabled status, then asks a session whether the plugin loaded.

## Run and verify

Run from this directory after the shared build:

```sh
node scripts/pack-plugin.mjs
# prints pack-plugin: wrote .../vendor/dsh-playground-hello-0.1.0.tgz
node ../../dist/cli.mjs prepare --target withPlugin --scenario plugin-installed
# slug is withPlugin--plugin-installed
node ../../dist/cli.mjs stop --target withPlugin --scenario plugin-installed
```

Use the verification skill between `prepare` and `stop`. To preview without the plugin, prepare and stop `baseline` without `--scenario`:

```sh
node ../../dist/cli.mjs prepare --target baseline
node ../../dist/cli.mjs stop --target baseline
```

Generated `vendor/*.tgz` and `.dsh-playground/` are ignored.

## Install from a running page

The image includes `pnpm` and `git`; `$DSH_HOME`, the OS home and `/dsh/tmp` are writable mounts, so a Web plugin install needs no restart.

1. Prepare `baseline` without `--scenario`; record the worker URL and `dshHome` path.
2. Copy the packed tarball from `vendor/` into that host `dshHome`; it appears under `$DSH_HOME` in the container.
3. In the plugin manager, install from a local package using its `$DSH_HOME` path. The page must list `dsh-playground-hello` as installed and enabled.
4. Uninstall it on the same page; the list must no longer contain it.

You may mount `vendor/` read-only at a new top-level `/dsh` path. Keep packages under `$DSH_HOME` or a mount because `/tmp` is a 512 MB tmpfs cleared on restart. `--reset` recreates `dshHome`, so copy hand-placed tarballs again.
