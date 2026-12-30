# 0001 Shared seed and patch layers

<p>English · <a href="./0001-shared-seed-and-patch-layers.zh.md">中文</a></p>

## Status

Accepted, 2026-12-29. Refined during implementation:
- Seed root naming and the four roots (`workspace`, `dshHome`, `home`, `profileHome`) are finalized in ADR 0002.
- Item 3 archive directory names include the process id (`<key>-<timestamp>-<pid>`), and `key` hashes an empty scenario id as the manual-preview marker (so a scenario named `preview` never collides with a manual preview).

## Context

The generic core replaces the dsh-pstack playground's `variant`, environment matrix and
special-purpose helpers (`writePstackSettings`, `writeRoleFile`, `mountNativeTree`,
`writeHomePatch`). Without one data shape, everything a worker is seeded with needs a
target copy and a scenario copy, and every new seed kind adds new merge code.

Two details from DSH decide the rest. The settings page reads the profile layer
(`$DSH_HOME/profiles/web/cordis.patch.yml`), not the home layer. A user who edits a
model route expects the settings page and the session to agree. The isolation
baseline (hmr off, client-hmr off, workspace-controller documentsDirectory) has to
apply to every worker.

A `prepare --reset` used to delete the worker directory. That loses the session files
and logs a verifying agent may be reading.

## Decision

1. `Target` and `Scenario` share one optional `Seed` shape: `profile`, `workspace`,
   `home`, `env`, `mounts`. A target is a Seed. A scenario is `{ id, steps, rubric,
   targets? }` plus the same fields. The target seed is applied first and the
   scenario seed after. `packages` concatenate without duplicates. In `patch`, a
   scenario row with the same `id` replaces the target row and id-less rows append.
   A key declared by both sides for files, assets or env is an error.
2. A user's `profile.patch` rows go to the profile layer
   (`$DSH_HOME/profiles/web/cordis.patch.yml`), the layer the settings page reads.
   The isolation baseline is a home-level layer (`$DSH_HOME/cordis.patch.yml`). A
   user row with the same id wins and removes that row from the home baseline.
3. `prepare --reset` stops the container and moves the old worker directory to
   `<stateDir>/archive/<key>-<timestamp>/` before it rebuilds. `stop` keeps files
   where they are. The CLI deletes no worker evidence.

## Consequences

- One schema, one validation path and one `mergeSeeds` cover every seed kind. A target
  needs no special block for providers, role files or a native skill tree; those are
  `profile.patch` rows, `home.files` and `mounts`.
- New seed kinds are one field on the shared Seed shape, not a target-only feature.
- A model route that a `profile.patch` row sets appears in both the settings page and
  the session.
- A `--reset` retry preserves the old evidence for inspection. The archive grows until
  someone removes it.
- A user patch row can override the `hmr`, `client-hmr` or `workspace-controller`
  baseline. This is the cost of putting the baseline in the same layer stack.
