# 01 Manual preview

<p>English · <a href="./README.zh.md">中文</a></p>

A manual preview with no scenario. It compares a bare baseline environment with a seeded environment.

Common prerequisites, how to replace the CLI command (`node ../../dist/cli.mjs` or `dsh-playground`), and the verification workflow are in the [Examples overview](../README.md) and the bundled [verification skill](../../skills/dsh-web-profile-playground/SKILL.md).

## Files

- `playground.config.ts`: the `defineConfig` entry (`scenarios: []`).
- `targets.ts`: the `clean` and `seeded` targets.
- `env.ts`: loads this directory's `.env`, `apiKeyEnv` and `containerCommand` (reads `PLAYGROUND_CONTAINER_COMMAND`).

## The two targets

| Target | Contents |
| --- | --- |
| `clean` | Empty seed; only the core isolation baseline |
| `seeded` | `workspace.files` (`README.md`, `notes/todo.md`), `workspace.assets` (copies `./fixtures/hello.txt` to `fixtures/hello.txt`), `dshHome.files` (writes `$DSH_HOME/AGENTS.md`), `home.files` (writes `.profile` in the container OS home directory), `profile.patch`, `env` |

The `seeded` target's `profile.patch` does two things:

- Sets `locale` to `{ preference: "zh" }` (Chinese UI).
- Sets the `permission` `defaultPreset` to `unattended` (`sandbox: "workspace-write"`, `approval: "never"`).

To try another default model, uncomment the `agent-default-model` row as the comment in `targets.ts` shows.

## Run the example

Run these commands in this directory. Or, as the [Examples overview](../README.md) explains, replace `dsh-playground` with `node ../../dist/cli.mjs`:

```sh
dsh-playground doctor
dsh-playground prepare --target clean
dsh-playground prepare --target seeded
```

Without `--json`, `prepare` prints `key`, `url`, the host paths of the worker directories and the `skill` path (`SKILL.md`). To read these fields programmatically, or to hand the worker to a verifying agent, add `--json` and follow the workflow in `SKILL.md`.

## Pass DEEPSEEK_API_KEY

`seeded` passes `${DEEPSEEK_API_KEY}` into the container through `env` only when the host has `DEEPSEEK_API_KEY`, either as an environment variable or in `.env` after you copy `.env.example` to `.env` and fill it in. Without a key, `env` is an empty object. The page still opens, but a session has no model credentials. Do not put startup variables such as `DSH_HOME` in `.env`.

## Stop and reset

```sh
dsh-playground stop --target clean
dsh-playground stop --target seeded
```

`stop` stops the container and leaves the files in `.dsh-playground/`. `prepare --target seeded --reset` stops the old container, moves the old worker directory to `.dsh-playground/archive/<key>-<timestamp>-<pid>/` (the `--json` result carries `archiveDir`), and then rebuilds the worker.
