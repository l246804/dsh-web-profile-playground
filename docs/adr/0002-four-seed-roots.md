# 0002 Four distinct seed roots with one file shape

<p>English · <a href="./0002-four-seed-roots.zh.md">中文</a></p>

## Status

Accepted, 2026-12-29.

## Context

In the container, `DSH_HOME=/dsh/home` and `HOME=/dsh/home` pointed at the same directory, so `home.files` mixed two different concepts. `$DSH_HOME` holds DSH data: profiles, sessions, `cordis.patch.yml`, `.env` and the global `$DSH_HOME/AGENTS.md`. OS `HOME` (`os.homedir()`, `~`) holds shell rc files and the default `$DSH_AGENTS_HOME` (`~/.agents`). A `web` profile also has its own directory, `$DSH_HOME/profiles/web`, for profile-local files.

`home.assets` also had a `root` field that let one section write into different roots, which duplicated destination selection and hid conflicts.

## Decision

1. Separate `DSH_HOME` (`/dsh/dsh-home`) from OS `HOME` (`/dsh/home`) in the container.
2. Offer four seed roots with the same `{ files, assets }` shape: `workspace`, `dshHome`, `home` and `profileHome` (the last lives inside `dshHome` and needs no extra mount). Write `profileHome` files after profile setup so setup does not wipe them.
3. Remove `root` from `assets`. The enclosing root is the only place an asset lands.
4. Reserve `cordis.patch.yml` in `dshHome` and `profileHome` for `profile.patch`, and `package.json` in `profileHome` for `profile.packages`, rejecting direct file seeds for those names.
5. Keep `PACKAGE_NAME`, `PACKAGE_VERSION` and CLI metadata in `src/package-meta.ts` read from `package.json`.

## Consequences

- Callers pick the root each file belongs to. Every root behaves identically, and cross-root file collisions are impossible by construction.
- Scripts and agents reading this worker's DSH files on the host use `data.dshHome` rather than `data.home`, which is only the container OS home. Reading session records themselves goes through DSH interfaces of the running version rather than raw disk files.
- Package name, version, binary name and minimum Node version come from one source in `package.json` and no longer drift between it and source constants.
