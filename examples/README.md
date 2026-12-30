# Examples

<p>English · <a href="./README.zh.md">中文</a></p>

Four runnable example projects live here, one per use case. Each subdirectory is self-contained with its own `playground.config.ts`.

| Example | What it shows | Needs a model API key | Needs a packed plugin tarball |
| --- | --- | --- | --- |
| [01 Manual preview](./01-manual-preview/README.md) | Manual preview without a scenario using `clean` and `seeded` targets | Only for model conversations | No |
| [02 Scenario basics](./02-scenario-basics/README.md) | Two scenarios covering `steps`, `rubric`, workspace seed, screenshot markers and a settings check | Yes | No |
| [03 Plugin sandbox](./03-plugin-sandbox/README.md) | Preinstalling a plugin tarball (`withPlugin`) versus `baseline`, and installing a plugin in a running page | Depends on the steps | Yes for preinstall |
| [04 Custom profile](./04-custom-profile/README.md) | Custom agent preset, custom tool plugin, read-only team skill mount, profile files and a plugin-side summary script | Yes | Yes |

## Common prerequisites

How to use the verification skill, install it into `.agents/skills/`, invoke the CLI (`dsh-wpp` once the package is installed in a project, `node dist/cli.mjs` in this repository), and handle target or scenario confirmation is documented in the root [README](../README.md) and the [verification skill](../skills/dsh-web-profile-playground/SKILL.md). This page only covers conventions specific to running the examples in this source repository.

- Host requirements match the root README: Node satisfying `engines.node`, `dsh` on `PATH` (or `DSH_BIN` set), and a Docker-compatible CLI. From the repository root, run `vp install && vp run build` once to build `dist/`, then `node dist/cli.mjs image build` to build the worker image before running examples.
- Give each example run its own browser session and follow the verification skill to prepare, drive, collect evidence and stop workers.

### Calling the CLI in this repository

This source repository does not list itself as a dependency, so run `vp install && vp run build` at the repository root first, then invoke the built CLI with `node`. Inside an example directory:

```sh
node ../../dist/cli.mjs <subcommand> ...
```

From the repository root, point `--config` at the example's config file (pass `--config` after the subcommand):

```sh
node dist/cli.mjs list --config examples/01-manual-preview/playground.config.ts
```

If you installed `dsh-web-profile-playground` as a dev dependency in your own project, use your package runner such as `pnpm exec dsh-wpp` instead. Follow the root README's rule to install locally as a devDependency rather than globally.

### Environment variables the example configs read

The core CLI does not read `PLAYGROUND_CONTAINER_COMMAND` or the other `PLAYGROUND_*` variables below. They are read only by these example projects' own config and helper scripts:

- `PLAYGROUND_CONTAINER_COMMAND`: splits on whitespace to set `runtime.containerCommand` (defaults to `docker`). Read in `01-manual-preview/env.ts` and the other examples' `playground.config.ts`.
- `PLAYGROUND_NETWORK_MODE`: switches `04-custom-profile` to `"host"` networking when set to `host`.
- `PLAYGROUND_PACK_COMMAND`: selects the pack command in `03` and `04` (`scripts/pack-plugin.mjs` and `scripts/pack-toolkit.mjs`).
- `PLAYGROUND_MODEL_PROVIDER`, `PLAYGROUND_MODEL_ID`, `PLAYGROUND_MODEL_EFFORT`: select a custom model route in `04-custom-profile/model-config.ts`.

### Relative paths

Paths written inside an example's config resolve relative to that config's directory (`stateDir`, `scenarios` globs, `profile.packages`, asset sources and `mounts.source`). `--reset` archives old worker directories under `stateDir/archive/`, and files inside `.dsh-playground/` are git-ignored in these example directories.
