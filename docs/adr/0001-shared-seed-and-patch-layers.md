# 0001 Shared seed and patch layers

<p>English · <a href="./0001-shared-seed-and-patch-layers.zh.md">中文</a></p>

## Status

Accepted, 2026-12-29, with two implementation refinements recorded below (root names and archive naming finalized in ADR 0002 and `src/`). The hash key and archive path format in decision 3 were superseded by [ADR 0003](./0003-readable-slugs-script-configs-and-public-host.md).

## Context

The generic core replaced the dsh-pstack playground's `variant`, environment matrix and special-purpose helpers (`writePstackSettings`, `writeRoleFile`, `mountNativeTree`, `writeHomePatch`). Without one shared data shape, every kind of worker input needed a target field and a separate scenario field, and each new seed kind added its own merge code.

Two DSH behaviors shaped the design. First, the Settings page reads the profile layer (`$DSH_HOME/profiles/web/cordis.patch.yml`) rather than the home layer, so a model route change must reach both Settings and the session. Second, the isolation baseline (disable `hmr` and `client-hmr`, set `workspace-controller.documentsDirectory`) has to apply to every worker.

Earlier `prepare --reset` runs deleted the worker directory, which destroyed session files and logs a verifying agent might still be reading.

## Decision

1. `Target` and `Scenario` share one optional `Seed` shape (later extended to the four roots in ADR 0002: `profile`, `workspace`, `dshHome`, `home`, `profileHome`, `env`, `mounts`). A target is a `Seed`. A scenario is `{ id, steps, rubric, targets? }` plus the same seed fields. The target seed applies first and the scenario seed merges on top. `packages` concatenate and deduplicate; in `patch`, a scenario row with a matching `id` replaces the target row in place and id-less rows append. Declaring the same `files`, `assets` or `env` key on both sides is an error.
2. User `profile.patch` rows go to the profile layer (`$DSH_HOME/profiles/web/cordis.patch.yml`), which the Settings page reads. The isolation baseline goes to the home layer (`$DSH_HOME/cordis.patch.yml`). A user row with the same `id` wins and removes that baseline row from the home layer.
3. `prepare --reset` stops the container and moves the old worker directory to `<stateDir>/archive/<key>-<timestamp>-<pid>/` before rebuilding. `<key>` hashes the config file path, target and scenario id, using an empty scenario id (`""`) for manual previews so a scenario named `preview` never collides with a manual preview on the same target. `stop` leaves files in place and the CLI never deletes worker evidence.

## Consequences

- One schema, one validation path and one `mergeSeeds` cover every seed kind. Targets need no special blocks for model providers, role files or native skill trees: those are `profile.patch` rows, `home.files` and `mounts`.
- A new seed kind is one field on the shared `Seed` shape rather than a target-only feature.
- A model route set by a `profile.patch` row appears in both the Settings page and sessions.
- A `--reset` retry preserves old evidence for inspection, and the archive grows until someone cleans it up.
- A user patch row can override the `hmr`, `client-hmr` or `workspace-controller` baseline, the cost of putting the baseline in the same layer stack.
