# Examples

<p>English · <a href="./README.zh.md">中文</a></p>

Four example projects live here, one per use case. Each subdirectory is a standalone project with its own `playground.config.ts`.

| Example | What it shows | Needs a model API key | Needs a packed plugin tarball | Entry README |
| --- | --- | --- | --- | --- |
| [01-manual-preview](./01-manual-preview/README.md) | Manual preview without a scenario; the `clean` and `seeded` targets | No (only a model session needs one) | No | [01 README](./01-manual-preview/README.md) |
| [02-scenario-basics](./02-scenario-basics/README.md) | Two plain scenarios: `steps`, `rubric`, workspace seed, screenshot markers and a settings-page check | Yes (to run a model session) | No | [02 README](./02-scenario-basics/README.md) |
| [03-plugin-sandbox](./03-plugin-sandbox/README.md) | A preinstalled plugin tarball (`withPlugin`) compared with an empty `baseline`; installing a plugin on a running page | Depends on the test steps | Yes (to preinstall the plugin) | [03 README](./03-plugin-sandbox/README.md) |
| [04-custom-profile](./04-custom-profile/README.md) | A custom agent preset, a custom tool plugin, a read-only team skill mount, `dshHome` and `profileHome` files, and a plugin-side summary script | Yes | Yes | [04 README](./04-custom-profile/README.md) |

## Common prerequisites and command entry points

All examples share the prerequisites and conventions below. The subdirectory READMEs do not repeat them.

- Read the bundled [verification skill](../skills/dsh-web-profile-playground/SKILL.md) first, or run `dsh-playground skill` in any directory and read the printed path. Every verification step follows that skill: how to run `doctor` and `prepare`, how to open a browser and run a scenario, how to collect evidence, and when to run `stop`.
- The host has:
  - Node satisfying the package's `engines.node`: `^24.22.3 || >=26.13.1`. Run `doctor` to check.
  - A `dsh` command: `dsh --version` prints a version, or set `DSH_BIN` to the `dsh` path.
  - A Docker-compatible CLI: `docker` by default. Set `runtime.containerCommand` in `playground.config.ts` to use another command.
- Build the worker image once before the first run: `dsh-playground image build`. This also works without a config file.
- Install the verification skill into your project's `.agents/skills/` by running `npx skills sync --copy -y` in the project root (syncs from the npm dependency), or `npx skills add l246804/dsh-web-profile-playground --skill dsh-web-profile-playground -a universal -y` (installs from GitHub). Always omit `-g`, and pass `-a universal` to `skills add` so it does not create directories for dozens of unrelated agents. You can also run `dsh-playground skill` and read the printed path directly with your read tool. Do not copy the skill out of `node_modules` by hand. See [Verification skill](../README.md#how-verification-works) in the root README.

### Calling the CLI

The commands below use `dsh-playground` as the command name. In your own project, install the package as a dev dependency in the project that holds `playground.config.ts`:

```sh
pnpm add -D dsh-web-profile-playground
# or: npm install -D dsh-web-profile-playground
```

Do not install it globally: neither `npm install -g dsh-web-profile-playground` nor `pnpm add -g dsh-web-profile-playground` can satisfy the bare import in `playground.config.ts`. Never run bare `npx dsh-playground`: npx downloads a different package with that name from npm, not this CLI.

From the project root, or from any example config directory below it, run:

```sh
pnpm exec dsh-playground <subcommand> ...
npm exec -- dsh-playground <subcommand> ...
```

Both pnpm and npm walk up parent directories to find the project's `node_modules/.bin`.

To run these examples in this source repository, where the package is not installed as a dependency, run `vp install && vp run build` at the repository root first. Then, in an example directory, write the command as `node ../../dist/cli.mjs <subcommand> ...`. The package self-reference resolves to the repository `dist/`.

From the repository root, pass `--config` after the subcommand:

```sh
dsh-playground list --config examples/01-manual-preview/playground.config.ts
node dist/cli.mjs list --config examples/01-manual-preview/playground.config.ts
```

Commander attaches the `--config` option to the subcommand, so `dsh-playground --config <path> list` fails with `unknown option '--config'`. Every relative path in a config resolves against the directory of its `playground.config.ts`, not the current working directory: `stateDir` (default `.dsh-playground`), `profile.packages`, asset sources, mount `source`, the `scenarios` glob and `.env`. The full flag table is in the root README's [CLI contract](../README.md#cli-contract).

### Environment variables the example configs read

The core CLI does not read `PLAYGROUND_CONTAINER_COMMAND`. Its config field is `runtime.containerCommand`, an array such as `["docker"]`.

`PLAYGROUND_CONTAINER_COMMAND` is a convenience variable that the example configs read themselves, split on whitespace. For example, `PLAYGROUND_CONTAINER_COMMAND=podman` sets the container command to `podman`:

```ts
(process.env.PLAYGROUND_CONTAINER_COMMAND ?? "docker").split(/\s+/).filter(Boolean)
```

It takes effect only when you use these example configs. `01-manual-preview` reads it in `env.ts`; the other three read it in `playground.config.ts`. `PLAYGROUND_NETWORK_MODE` is read only by `04-custom-profile/playground.config.ts`, and `PLAYGROUND_PACK_COMMAND` only by the `scripts/pack-*.mjs` helpers in 03 and 04. `PLAYGROUND_MODEL_PROVIDER`, `PLAYGROUND_MODEL_ID` and `PLAYGROUND_MODEL_EFFORT` are read only by `04-custom-profile/model-config.ts`.

### Paths and state directory

`stateDir` defaults to `.dsh-playground/` next to the config file, and the root `.gitignore` ignores it. `--reset` archives the old worker to `.dsh-playground/archive/<key>-<timestamp>-<pid>/`.
