# 01 Manual preview

<p>English · <a href="./README.zh.md">中文</a></p>

Manual preview with `clean` and `seeded` targets and paired `prepare`/`stop` commands. Shared prerequisites and CLI entry points are in the [Examples overview](../README.md).

## What it shows

Start either target without `--scenario` and open the returned page. `clean` has only the isolation baseline. `seeded` adds workspace files, DSH home files, an OS-home dotfile, a profile patch and credentials. Declare only the target you need.

## Files and configuration

- `playground.config.ts`: `defineConfig` entry with `scenarios: []`.
- `targets.ts`: `clean` and `seeded` targets.
- `env.ts`: loads this directory's `.env` and exports `apiKeyEnv` plus `containerCommand` from `PLAYGROUND_CONTAINER_COMMAND`.
- `fixtures/hello.txt`: asset copied into the `seeded` workspace.

| Target | Contents |
| --- | --- |
| `clean` | Empty seed (`{}`) and the core isolation baseline |
| `seeded` | Workspace `README.md` and `notes/todo.md`, `fixtures/hello.txt`, `$DSH_HOME/AGENTS.md`, `~/.profile`, `profile.patch` and `env` |

`seeded` sets `locale` to `{ preference: "zh" }` and the `permission` default preset to `unattended` (`sandbox: "workspace-write"`, `approval: "never"`). Uncomment `agent-default-model` in `targets.ts` to try another default model.

## Run and verify

Run these commands from this directory after the shared build. Start and stop with the same `--target`:

```sh
node ../../dist/cli.mjs prepare --target clean
# prepare prints worker <slug>: <url>; clean uses slug clean.
node ../../dist/cli.mjs stop --target clean
# stop prints stopped <slug> (target <target>, scenario -).
```

Open the URL and operate the page. Run `prepare --target clean --reuse` to print the URL again while the worker is running. To rebuild while keeping old files, add `--reset`; the old directory moves to `stateDir/archive/<slug>/<timestamp>/` and `prepare` prints `archived <path>`.

Use `--target seeded` with both commands for the seeded environment; its slug is `seeded`.

### Paired scripts in another project

After copying the example into a project that installs `dsh-web-profile-playground`, add:

```json
{
  "scripts": {
    "playground:prepare": "dsh-wpp prepare --config ./playground.config.ts",
    "playground:open": "dsh-wpp prepare --target clean --reuse --config ./playground.config.ts",
    "playground:stop": "dsh-wpp stop --config ./playground.config.ts"
  }
}
```

Run `pnpm run playground:prepare --target clean` and `pnpm run playground:stop --target clean` in your own project. Run `pnpm run playground:open` repeatedly to print the running `clean` URL, and `pnpm run playground:open --reset` to rebuild it. This repository's example has no `package.json` for these scripts, so use the `node ../../dist/cli.mjs` commands above here.

## Model credentials

Copy `.env.example` to `.env` and set `DEEPSEEK_API_KEY`, or export it. `seeded` passes `${DEEPSEEK_API_KEY}` through `env` only when the host has it. Without the key, `env` is `{}`, the page still opens and sessions have no model credentials.
