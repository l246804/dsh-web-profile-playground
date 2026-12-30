# Examples

<p>English · <a href="./README.zh.md">中文</a></p>

Four runnable example projects live here, one per use case. Each subdirectory is a self-contained config with its own `playground.config.ts`. Open an example's README for what it shows, its files and its own run steps.

| Example | What it shows | Needs a model API key | Needs a packed plugin tarball |
| --- | --- | --- | --- |
| [01 Manual preview](./01-manual-preview/README.md) | Manual preview without a scenario using `clean` and `seeded` targets | Only for model conversations | No |
| [02 Scenario basics](./02-scenario-basics/README.md) | Two scenarios covering `steps`, `rubric`, workspace seed, screenshot markers and a Settings check | Yes | No |
| [03 Plugin sandbox](./03-plugin-sandbox/README.md) | Preinstalling a plugin tarball with `profile.packages` against `baseline`, and installing a plugin in a running page | Depends on the steps | Yes for preinstall |
| [04 Custom profile](./04-custom-profile/README.md) | Custom agent preset, custom tool plugin, read-only team skill mount, profile files and a plugin-side summary script | Yes | Yes |

## Shared prerequisites

This page covers what every example shares. The root [README](../README.md) owns the [CLI contract](../README.md#cli-contract) and the [configuration reference](../README.md#configuration).

- **Host**: Node satisfying `engines.node`, `dsh` on `PATH` (or `DSH_BIN` set), and a Docker-compatible CLI. See [Requirements](../README.md#quick-start) in the root README.
- **Build once from the repository root**: run `vp install && vp run build` to build `dist/`, then `node dist/cli.mjs image build` to build the worker image. Run `image build` again after upgrading host `dsh`.
- **Workers**: give each worker its own browser session and browser automation capability, and follow the verification skill below to prepare, drive, collect evidence and stop workers.

### Calling the CLI in this repository

The repository does not list itself as a dependency, so run the built CLI with `node`. Inside an example directory:

```sh
node ../../dist/cli.mjs <subcommand> ...
```

From the repository root, pass the example's config with `--config` after the subcommand:

```sh
node dist/cli.mjs list --config examples/01-manual-preview/playground.config.ts
```

In another project, add `dsh-web-profile-playground` as a devDependency and run `pnpm exec dsh-wpp <subcommand> ...`.

### Verification skill

Before running or verifying a scenario, invoke the `dsh-web-profile-playground` skill, or run `node ../../dist/cli.mjs skill` in an example directory and read the printed file. From the repository root run `node dist/cli.mjs skill`; in another project run `pnpm exec dsh-wpp skill`. The [verification skill](../skills/dsh-web-profile-playground/SKILL.md) is the playbook for starting workers, driving pages, collecting evidence and judging a `rubric`.

### Model credentials and `.env`

`01-manual-preview`, `02-scenario-basics` and `04-custom-profile` each ship a `.env.example`. Copy it to `.env` and fill `DEEPSEEK_API_KEY`, or export `DEEPSEEK_API_KEY` in the shell. The CLI loads a `.env` beside the config before it evaluates the config file.

Each example README states what its targets do with the key: some pass it into a worker only when the host has it, and `02-scenario-basics` requires it before `prepare` succeeds.

### Environment variables the example configs read

The core CLI reads none of these. They are read only by the example configs and scripts named below:

- `PLAYGROUND_CONTAINER_COMMAND`: splits on whitespace to set `runtime.containerCommand` (default `docker`). Read by `01-manual-preview/env.ts` and the `playground.config.ts` of `02-scenario-basics`, `03-plugin-sandbox` and `04-custom-profile`.
- `PLAYGROUND_NETWORK_MODE`: set to `host` to run `04-custom-profile` with host networking.
- `PLAYGROUND_PACK_COMMAND`: pack command for `03-plugin-sandbox/scripts/pack-plugin.mjs` and `04-custom-profile/scripts/pack-toolkit.mjs` (default `pnpm`).
- `PLAYGROUND_MODEL_PROVIDER`, `PLAYGROUND_MODEL_ID`, `PLAYGROUND_MODEL_EFFORT`: select a custom model route in `04-custom-profile/model-config.ts`; `PLAYGROUND_MODEL_PROVIDER` turns the custom row on.

### Relative paths and archives

Paths written inside an example's config resolve relative to that config's directory (`stateDir`, `scenarios` globs, `profile.packages`, asset sources and `mounts.source`). Worker directories live at `stateDir/workers/<slug>/`; `--reset` archives the old worker directory under `stateDir/archive/<slug>/<timestamp>/` before rebuilding. Each example directory's `.gitignore` covers its `.dsh-playground/` state and generated files such as `.env`, `vendor/`, `prepare.json` and `report.json`.
