# 02 Scenario basics

<p>English · <a href="./README.zh.md">中文</a></p>

Two plain natural-language scenarios that need no extra plugin under test. They show a workspace seed, screenshot markers and a settings-page `profile.patch` check.

Shared prerequisites, CLI entry points and the workflow for running scenarios and collecting evidence are in the [Examples overview](../README.md) and the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md).

## Files

- `playground.config.ts`: loads this directory's `.env` and assembles `runtime.containerCommand` (reads `PLAYGROUND_CONTAINER_COMMAND`), the `targets` and the `scenarios` globs.
- `targets.ts`: `baseline` (empty) and `unattended`. `unattended` passes `${DEEPSEEK_API_KEY}` through `env` and uses the patch rows from `patches.ts` to set the model and permissions.
- `patches.ts`:
  - `modelPatch`: sets `agent-default-model` to `deepseek-official` / `deepseek-flash` with `reasoningEffort: "low"`.
  - `unattendedApprovalPatch`: sets `approval` to `policy: "never"` and `permission` default preset to `unattended` with `sandbox: "workspace-write"` and `approval: "never"` via `profile.patch`.
  - A commented `llm-pi-ai` gateway example at the end of the file.
- `scenarios/workspace-note.ts`: seeds workspace text and asset files, and checks the default workspace contents and what a new session reads.
- `scenarios/settings-page.ts`: checks that the default model and default permission preset on the Settings page match the `unattended` target's `profile.patch`.
- `fixtures/sample.txt`: the file copied by `workspace.assets`.

## Run the example

Prepare a model key in this directory first with `export DEEPSEEK_API_KEY=...`, or copy `.env.example` to `.env` and fill it in. Then start a scenario from its id in `scenarios/` using the built CLI in this repository:

```sh
node ../../dist/cli.mjs prepare --target unattended --scenario workspace-note
```

In a separate project that depends on this package, use `pnpm exec dsh-playground` in place of `node ../../dist/cli.mjs`. Let the verifying agent drive the page and judge against `rubric` by following the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md), then stop the worker with `stop`. To run `settings-page` instead, pass `--scenario settings-page`.

You can also write the key to `$DSH_HOME/.env` by adding a `.env` entry to the target's `dshHome.files`. DSH reads `$DSH_HOME/.env` as a credential fallback. Do not put `DSH_HOME` in `.env`.

## Custom gateway baseURL

When `runtime.networkMode` is `"bridge"`, the container's `127.0.0.1` refers to the container itself. To reach a gateway listening on a host local port from a container, set `baseURL` in the `llm-pi-ai` row of `profile.patch` to `http://host.docker.internal:<port>/v1`. Write `127.0.0.1` directly when `networkMode` is `"host"`. `patches.ts` ends with a commented `llm-pi-ai` snippet you can copy.
