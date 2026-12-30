# 03 Plugin sandbox

<p>English · <a href="./README.zh.md">中文</a></p>

This example packs your own plugin into a tarball and preinstalls it into a target through `profile.packages`. It also shows how to install a plugin from the running Web page.

Common prerequisites, the `dsh-playground` command alternative, and the full workflow for browser operations and evidence collection are in the [Examples overview](../README.md) and the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md).

## Files

- `plugin/`: a minimal real DSH bundle plugin. Its `package.json` declares `dsh.manifestVersion` and `dsh.bundle.patch`. `cordis.patch.yml` uses `insert` to add a `dsh-playground-hello` row. `index.js` is a minimal Cordis plugin.
- `scripts/pack-plugin.mjs`: uses `pnpm pack` (or the command named by `PLAYGROUND_PACK_COMMAND`, such as `npm`) to pack `plugin/` into `vendor/dsh-playground-hello-0.1.0.tgz`, with `--pack-destination` writing to `vendor/`.
- `playground.config.ts`: the `baseline: {}` target and `withPlugin`, which preinstalls the tarball above through `profile.packages`.
- `scenarios/plugin-installed.ts`: sets `targets: ["withPlugin"]`. It checks that the plugin manager page lists `dsh-playground-hello` as installed and enabled.

## Pack first, then prepare

`profile.packages` accepts only `.tgz` files that already exist. Pack in this directory first, then prepare and verify by the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md):

```sh
node scripts/pack-plugin.mjs
dsh-playground prepare --target withPlugin --scenario plugin-installed --json
# Stop after verification:
dsh-playground stop --target withPlugin --scenario plugin-installed
```

To compare with the `baseline` target without the plugin, use `prepare --target baseline` as a manual preview. The `plugin-installed` scenario allows only the `withPlugin` target.

`vendor/*.tgz` and `.dsh-playground/` are ignored by this directory's `.gitignore`.

## Install a plugin from the running page

The image installs `pnpm` with `npm install -g` and `git` with `apt-get`. The container's `DSH_HOME`, home directory and `/dsh/tmp` are writable mounts, so installing a local package in the Web plugin manager page on a running worker needs no restart:

1. Start an empty worker: `dsh-playground prepare --target baseline --json`. Note `data.url` and `data.dshHome`.
2. Copy `vendor/dsh-playground-hello-0.1.0.tgz` into the host `data.dshHome` directory. It corresponds to `$DSH_HOME` in the container.
3. Open the plugin manager page at `data.url`, choose to install from a local package, and enter the container path `$DSH_HOME/dsh-playground-hello-0.1.0.tgz`.
4. Uninstall from the same page.

You can also mount one directory read-only with `mounts`, for example `{ source: "./vendor", target: "/dsh/plugins" }`, and then enter `/dsh/plugins/dsh-playground-hello-0.1.0.tgz` on the page. Do not put the package in the container's `/tmp`: it is a tmpfs and is lost when the container restarts. Note that `prepare --reset` archives the whole old worker directory, and the new worker's `dshHome` is created again, so you need to copy the file again.
