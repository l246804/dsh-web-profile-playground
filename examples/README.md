# Examples

<p>English · <a href="./README.zh.md">中文</a></p>

Four runnable projects live here. Each directory has a self-contained `playground.config.ts`; its README lists the files and run steps.

| Example | What it shows | Model key | Packed plugin |
| --- | --- | --- | --- |
| [01 Manual preview](./01-manual-preview/README.md) | Scenario-less preview with `clean` and `seeded` targets | Conversations only | No |
| [02 Scenario basics](./02-scenario-basics/README.md) | Two scenarios with `steps`, `rubric`, workspace seeds, screenshots and Settings checks | Yes | No |
| [03 Plugin sandbox](./03-plugin-sandbox/README.md) | `profile.packages` preinstall and installation from a running page | Depends on steps | Preinstall only |
| [04 Custom profile](./04-custom-profile/README.md) | Custom preset, tool plugin, read-only skill mount, profile files and report script | Yes | Yes |

## Shared prerequisites

The root [README](../README.md) owns the [CLI contract](../README.md#cli-contract) and [configuration reference](../README.md#configuration).

- **Host:** Node in `engines.node`, `dsh` on `PATH` or `DSH_BIN`, and a Docker-compatible CLI. See [Requirements](../README.md#quick-start).
- **Build:** from the repository root, run `vp install && vp run build`, then `node dist/cli.mjs image build`. Run `image build` again after upgrading host `dsh`.
- **Workers:** give each worker its own browser session and automation capability; follow the [verification skill](../skills/dsh-web-profile-playground/SKILL.md) to prepare, drive, collect evidence and stop it.

### CLI in this repository

The repository is not its own dependency. From an example directory, run:

```sh
node ../../dist/cli.mjs <subcommand> ...
```

From the root, put `--config` after the subcommand:

```sh
node dist/cli.mjs list --config examples/01-manual-preview/playground.config.ts
```

In another project, install `dsh-web-profile-playground` as a dev dependency and run `pnpm exec dsh-wpp <subcommand> ...`.

### Verification skill

Before a scenario run, invoke `dsh-web-profile-playground`, or run `node ../../dist/cli.mjs skill` in an example directory. From the root use `node dist/cli.mjs skill`; from another project use `pnpm exec dsh-wpp skill`. The [verification skill](../skills/dsh-web-profile-playground/SKILL.md) covers worker setup, page actions, evidence and `rubric` verdicts.

### Credentials and `.env`

`01-manual-preview`, `02-scenario-basics` and `04-custom-profile` include `.env.example`. Copy it to `.env` and set `DEEPSEEK_API_KEY`, or export the variable. The CLI loads `.env` beside the config before evaluating it. Each example README says whether its targets pass the key conditionally or require it before `prepare`; the core CLI reads none of the variables below.

- `PLAYGROUND_CONTAINER_COMMAND`: whitespace-split `runtime.containerCommand`, default `docker`; read by `01-manual-preview/env.ts` and the configs of examples 02–04.
- `PLAYGROUND_NETWORK_MODE`: `host` enables host networking in example 04.
- `PLAYGROUND_PACK_COMMAND`: pack command for examples 03 and 04, default `pnpm`.
- `PLAYGROUND_MODEL_PROVIDER`, `PLAYGROUND_MODEL_ID`, `PLAYGROUND_MODEL_EFFORT`: custom route settings in example 04; the provider variable enables the custom row.

### Paths and archives

Config-relative paths include `stateDir`, `scenarios`, `profile.packages`, asset sources and `mounts.source`. Workers live at `stateDir/workers/<slug>/`; `--reset` moves the old directory to `stateDir/archive/<slug>/<timestamp>/` before rebuilding. Each example `.gitignore` covers `.dsh-playground/` and generated `.env`, `vendor/`, `prepare.json` and `report.json` files.
