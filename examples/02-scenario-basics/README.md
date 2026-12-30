# 02 Scenario basics

<p>English · <a href="./README.zh.md">中文</a></p>

Two plain natural-language scenarios that need no extra plugin under test. They show a workspace seed, screenshot markers and a settings-page `profile.patch` check.

Common prerequisites, the CLI command alternative, and the full workflow for opening a browser, running a scenario, collecting evidence and running `stop` are in the [Examples overview](../README.md) and the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md).

## Files

- `playground.config.ts`: loads this directory's `.env` and assembles `runtime.containerCommand` (reads `PLAYGROUND_CONTAINER_COMMAND`), the `targets` and the `scenarios` glob.
- `targets.ts`: the `baseline: {}` and `unattended` targets. `unattended` passes `${DEEPSEEK_API_KEY}` through `env` and uses the patch rows from `patches.ts` to set the model and permissions.
- `patches.ts`:
  - `modelPatch`: sets `agent-default-model` to `deepseek-official` / `deepseek-flash` with `reasoningEffort: "low"`.
  - `unattendedApprovalPatch`: writes `approval` (`policy: "never"`) and `permission` (default preset `unattended`, `sandbox: "workspace-write"`, `approval: "never"`) to `profile.patch`.
  - A commented `llm-pi-ai` gateway example at the end of the file.
- `scenarios/workspace-note.ts`: seeds `workspace.files` and `workspace.assets`, and checks the default workspace file contents and what a new session reads.
- `scenarios/settings-page.ts`: checks that the default model and default permission preset on the Settings page match the `unattended` target's `profile.patch`.
- `fixtures/sample.txt`: the file copied by `workspace.assets`.

## Run the example

First prepare a model key in this directory (recommended: `export DEEPSEEK_API_KEY=...`, or copy `.env.example` to `.env` and fill it in), then:

```sh
dsh-playground list --json
dsh-playground prepare --target unattended --scenario workspace-note --json
# Open the returned data.url, run the scenario by the verification skill, then:
dsh-playground stop --target unattended --scenario workspace-note
```

To run `settings-page`, use `--scenario settings-page` instead.

You can also write the key to `$DSH_HOME/.env`: add `".env": "DEEPSEEK_API_KEY=..."` to the target's `dshHome.files`. DSH reads `$DSH_HOME/.env` as a credential fallback. Do not put `DSH_HOME` in `.env`.

The host directory fields returned by `prepare --json` follow the `data` table in the package [README](../../README.md#cli-contract). To let an agent look up session evidence, use the session query method in the verification skill or read the DSH data directory under `data.dshHome`. Do not look for sessions under `data.home`: that is the container OS home directory.

## Custom gateway baseURL

`runtime.networkMode` defaults to `"bridge"`. In the container, `127.0.0.1` is the container itself. A gateway on a host local port, for example `http://127.0.0.1:8317/v1`, needs `baseURL: "http://host.docker.internal:8317/v1"` in an `llm-pi-ai` row of `profile.patch`. In bridge mode the CLI adds `--add-host host.docker.internal:host-gateway`. Write `127.0.0.1` directly only when `networkMode: "host"`. `patches.ts` ends with a commented `llm-pi-ai` snippet you can copy.
