# 0002 Four distinct seed roots with one file shape

<p>English · <a href="./0002-four-seed-roots.zh.md">中文</a></p>

## Status

Accepted, 2026-12-29.

## Context

The container had `DSH_HOME=/dsh/home` and `HOME=/dsh/home` pointing at the same
directory. As a result `home.files` mixed two different DSH concepts. `$DSH_HOME` is
where DSH reads profiles, sessions, `cordis.patch.yml`, `.env` and global
`$DSH_HOME/AGENTS.md`. OS `HOME` (`os.homedir()`, `~`) is where shell rc files and
default `$DSH_AGENTS_HOME` (`~/.agents`) live. A web profile also has its own folder,
`$DSH_HOME/profiles/web`, for profile-local files.

`home.assets` previously also had a `root` field that let one section write into two
different roots, which duplicated the choice of destination and hid conflicts.

## Decision

1. Separate `DSH_HOME` (`/dsh/dsh-home`) and OS `HOME` (`/dsh/home`) in the container.
2. Offer four seed roots with the exact same `{ files, assets }` shape: `workspace`,
   `dshHome`, `home` and `profileHome` (the last one lives inside `dshHome` and needs
   no extra mount). `profileHome` files are written after profile setup so setup does
   not wipe them.
3. Remove `root` from `assets`: the enclosing root is the only place an asset lands.
4. `cordis.patch.yml` (`dshHome` and `profileHome`) and `package.json` (`profileHome`)
   cannot be seeded directly as files; they are owned by `profile.patch` and
   `profile.packages`.
5. Keep `PACKAGE_NAME`, `PACKAGE_VERSION` and `CLI` metadata in `src/package-meta.ts`
   read from `package.json`.

## Consequences

- Callers must know which root a file belongs to, but every root behaves identically
  and cross-root file collisions are impossible by construction.
- Scripts and agents reading DSH state on the host use `data.dshHome` (for sessions
  and `.env`), not `data.home`.
- Package name, version, binary name and minimum Node version no longer drift between
  `package.json` and source constants.
