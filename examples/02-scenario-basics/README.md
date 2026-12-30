# 02 Scenario basics

<p>English · <a href="./README.zh.md">中文</a></p>

Two natural-language scenarios that run without a plugin under test.

Shared prerequisites and CLI entry points are in the [Examples overview](../README.md). Run scenarios with the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md), or run `node ../../dist/cli.mjs skill` to print its path.

## What it shows

`workspace-note` seeds the default workspace and checks what a new session reads from it. `settings-page` checks the default model and default permission preset shown in Settings against the `unattended` target's `profile.patch`. Both scenarios run only on the `unattended` target.

## Files and configuration

- `playground.config.ts`: loads this directory's `.env`, builds `runtime.containerCommand` from `PLAYGROUND_CONTAINER_COMMAND`, and registers `targets` and the `./scenarios/*.ts` glob.
- `targets.ts`: `baseline` (empty) and `unattended`. `baseline` serves only manual looks at an empty environment and is not required for scenario runs. `unattended` declares `env` `${DEEPSEEK_API_KEY}` and applies `modelPatch` plus `unattendedApprovalPatch`.
- `patches.ts`: `modelPatch` sets `agent-default-model` to `deepseek-official` / `deepseek-flash` with `reasoningEffort: "low"`. `unattendedApprovalPatch` sets `approval` `policy: "never"` and the `permission` default preset `unattended` (`sandbox: "workspace-write"`, `approval: "never"`). The file ends with a commented `llm-pi-ai` gateway row.
- `scenarios/workspace-note.ts`: id `workspace-note`; seeds `README.md`, `notes/todo.md` and `fixtures/sample.txt`, with `screenshot: "after"` on the first two steps, then asks a new session to list and read those files.
- `scenarios/settings-page.ts`: id `settings-page`; checks the Settings page model route and default permission preset.
- `fixtures/sample.txt`: the file copied by `workspace.assets`.

## Run and verify

Run from this directory after the shared build in the [overview](../README.md).

1. Set model credentials. Copy `.env.example` to `.env` and fill `DEEPSEEK_API_KEY`, or export `DEEPSEEK_API_KEY` in the shell. `unattended` always declares `${DEEPSEEK_API_KEY}` in `env`, so `prepare` needs the host value set first.

2. Start the scenario:

   ```sh
   node ../../dist/cli.mjs prepare --target unattended --scenario workspace-note
   ```

   Done when `prepare` prints `worker <slug>: <url>` and exits 0, with `slug` equal to `unattended--workspace-note`.

3. Drive the page and judge the scenario with the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md).
   Done when every `rubric` item has a verdict and an evidence pointer.

4. Stop the worker:

   ```sh
   node ../../dist/cli.mjs stop --target unattended --scenario workspace-note
   ```

   Done when `stop` exits 0 and prints `stopped <slug> (target <target>, scenario <scenario>)`.

To run the settings check, use `settings-page` as the `--scenario` value in the same commands.

## Model credentials

To pass the key through `$DSH_HOME/.env` instead of container `env`, add a `.env` entry to `dshHome.files` and drop the `env` row from `unattended`. DSH reads `$DSH_HOME/.env` as a credential fallback.

## Custom gateway baseURL

For `bridge` network mode and how containers reach a host gateway, see [Containers and network](../../README.md#containers-and-runtimes) in the root README. `patches.ts` ends with a commented `llm-pi-ai` row you can copy. In `bridge` mode its `baseURL` is `http://host.docker.internal:<port>/v1`; in `host` mode `http://127.0.0.1:<port>/v1` works as the comment notes.
