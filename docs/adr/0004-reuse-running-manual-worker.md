# 0004 Reuse a running manual worker with `prepare --reuse`

<p>English · <a href="./0004-reuse-running-manual-worker.zh.md">中文</a></p>

## Status

Accepted, 2027-01-01. Supersedes part of decision 5 and the existing-worker rule implied by [ADR 0003](./0003-readable-slugs-script-configs-and-public-host.md): manual workers now support an explicit read-only reuse path and `prepare --json` returns an additional `reused` field.

## Context

Manual preview users commonly wrap `prepare --target manual` in a project script such as `playground:open`. Before this change, once that worker existed, every second run failed with `USAGE` and told the caller to add `--reset`. Adding `--reset` archives the old worker directory and rebuilds it, which is the wrong default when the user only wants to reopen the URL of a worker that is still running. Reading the URL from `state.json` or `list` by hand is inconvenient, and the recorded `status: "running"` can be stale after a machine or Docker restart.

Two alternatives were considered for reopening a running manual preview:

1. Change plain `prepare` to silently reuse a healthy worker when one exists. This removes explicit rebuild-vs-reopen intent from the default command and risks surprising callers that expected fresh seeds or an error.
2. Add an opt-in `--reuse` flag that returns a running worker only after live checks, and never rebuilds on its own. Users put `--reuse` into a `playground:open` script and pass `--reset` explicitly when they want a rebuild.

## Decision

1. Add `prepare --reuse` and `PrepareWorkerOptions.reuse`:
   - Without `--reset`, `--reuse` applies only to manual runs without `--scenario`; a scenario run with `--reuse` and no `--reset` fails with `UsageError` before acquiring the worker lock.
   - `prepareWorker` acquires the worker lock, reads `state.json` and checks `configFile` ownership before the reuse branch. `buildRunPlan` and `findFreePort` run after the reuse branch so a healthy running worker can be reopened even when current seed files are temporarily missing.
   - Reuse returns the existing worker only when recorded `status` is `"running"`, the recorded URL has an explicit port, any passed `--port` matches that port, `docker inspect` reports the container running, and the recorded URL answers HTTP within 5 seconds. Any failed check throws `UsageError` telling the caller to use `--reset`. Reuse never stops, starts, re-seeds or writes `state.json`.
   - When no worker state or directory exists, `--reuse` starts a normal worker. A directory without `state.json` is still refused without `--reset`.
2. `--reset` takes precedence over `--reuse`. When both are passed, `prepareWorker` runs the normal reset/archive path and prepends `--reset takes precedence over --reuse` to `warnings`. This lets a script such as `playground:open` carry `--reuse` permanently and be overridden with `--reset` per invocation without a flag-conflict error.
3. `prepare --json` adds `data.reused` (`boolean`, `true` only for a reused worker) to the fields listed in ADR 0003. On the exported library type `PreparedWorker`, `reused` is optional so existing callers that construct the object are not broken. Reused workers do not register the `SIGINT`/`SIGTERM` container-stopping handlers, which run only during start or reset.

## Consequences

- `playground:open` scripts can run repeatedly to print the live manual preview URL, while config, seed, credential or port changes still require an explicit `--reset`.
- Reuse never archives or deletes user files on its own. After `stop` or a host reboot, `prepare --reuse` fails with `USAGE` rather than silently rebuilding.
- Every existing `prepare --json` success now includes `reused`. ADR 0003's `data` list is extended by one field; its slug, `configFile` ownership, disk layout and archive rules are unchanged.
