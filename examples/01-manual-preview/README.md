# 01 Manual preview

<p>English · <a href="./README.zh.md">中文</a></p>

A manual preview with no scenario. It compares a bare baseline environment with a seeded environment.

Shared prerequisites, how to invoke the CLI in this repository, and the verification workflow are covered in the [Examples overview](../README.md) and the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md).

## Files

- `playground.config.ts`: `defineConfig` entry with `scenarios: []`.
- `targets.ts`: the `clean` and `seeded` targets.
- `env.ts`: loads this directory's `.env`, `apiKeyEnv` and `containerCommand` (reads `PLAYGROUND_CONTAINER_COMMAND`).

## The two targets

| Target | Contents |
| --- | --- |
| `clean` | Empty seed; only the core isolation baseline |
| `seeded` | Seeded workspace text and asset files, `$DSH_HOME/AGENTS.md`, `.profile` in the container OS home, `profile.patch` and `env` |

The `seeded` target's `profile.patch` does two things:

- Sets `locale` to `{ preference: "zh" }` for a Chinese UI.
- Sets the `permission` `defaultPreset` to `unattended` (`sandbox: "workspace-write"`, `approval: "never"`).

To try another default model, uncomment the `agent-default-model` row as the comment in `targets.ts` shows.

## Run the example

Start either target without `--scenario` from this directory using the CLI entry point described in the [Examples overview](../README.md):

```sh
dsh-playground prepare --target clean
dsh-playground prepare --target seeded
```

Open the worker URL in a browser and explore either page. Stop with `dsh-playground stop --target <name>` when done. To rebuild a target cleanly while keeping the previous files archived, pass `--reset` to `prepare` and follow the stop/reset rules in the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md).

## Pass DEEPSEEK_API_KEY

`seeded` passes `${DEEPSEEK_API_KEY}` into the container through `env` only when the host has `DEEPSEEK_API_KEY`, either as an environment variable or in `.env` after you copy `.env.example` to `.env` and fill it in. Without a key, `env` is an empty object. The page still opens, but a session has no model credentials. Do not put startup variables such as `DSH_HOME` in `.env`.
