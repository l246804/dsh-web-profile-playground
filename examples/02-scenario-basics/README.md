# 02 Scenario basics

<p>English · <a href="./README.zh.md">中文</a></p>

Two natural-language scenarios that need no plugin under test. Shared prerequisites and entry points are in the [Examples overview](../README.md); use the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md) or `node ../../dist/cli.mjs skill`.

## What it shows

`workspace-note` seeds the default workspace and checks what a new session reads. `settings-page` checks the Settings model and permission preset against the `unattended` target's `profile.patch`. Both run only on `unattended`.

## Files and configuration

- `playground.config.ts`: loads `.env`, builds `runtime.containerCommand` from `PLAYGROUND_CONTAINER_COMMAND`, and matches `./scenarios/*.ts`.
- `targets.ts`: `baseline` is empty and manual-only; `unattended` declares `${DEEPSEEK_API_KEY}` and applies `modelPatch` plus `unattendedApprovalPatch`.
- `patches.ts`: `modelPatch` selects `deepseek-official` / `deepseek-flash` with `reasoningEffort: "low"`; `unattendedApprovalPatch` sets `approval.policy: "never"` and the `unattended` permission preset (`sandbox: "workspace-write"`, `approval: "never"`). A commented `llm-pi-ai` row is at the end.
- `scenarios/workspace-note.ts`: seeds `README.md`, `notes/todo.md` and `fixtures/sample.txt`, marks the first two steps `screenshot: "after"`, then asks a session to list and read them.
- `scenarios/settings-page.ts`: checks the Settings model route and default permission preset.
- `fixtures/sample.txt`: copied by `workspace.assets`.

## Run and verify

Run from this directory after the shared build. Set `DEEPSEEK_API_KEY` by copying `.env.example` to `.env` or exporting it; `unattended` always references it, so `prepare` fails until the host variable exists.

```sh
node ../../dist/cli.mjs prepare --target unattended --scenario workspace-note
# prepare prints worker <slug>: <url>; slug is unattended--workspace-note.
node ../../dist/cli.mjs stop --target unattended --scenario workspace-note
# stop prints stopped <slug> (target <target>, scenario <scenario>).
```

Drive and judge the scenario with the verification skill. Run `settings-page` in place of `workspace-note` for the Settings check.

## Model credentials

To use `$DSH_HOME/.env` instead of container `env`, add `.env` to `dshHome.files` and remove the `unattended` `env` row. DSH reads it as a credential fallback.

## Custom gateway `baseURL`

See [Containers and network](../../README.md#containers-and-runtimes) for `bridge` networking. Copy the commented `llm-pi-ai` row from `patches.ts`: use `http://host.docker.internal:<port>/v1` in `bridge` and `http://127.0.0.1:<port>/v1` in `host` mode.
