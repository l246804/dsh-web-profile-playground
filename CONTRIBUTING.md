# Contributing

<p>English · <a href="./CONTRIBUTING.zh.md">中文</a></p>

## Prerequisites

- Node matching `engines.node` in `package.json`.
- `pnpm` matching `packageManager` (installed automatically via `vp install`).
- `dsh` on `PATH` (or `DSH_BIN` pointing to it) and a Docker-compatible CLI (`docker`, `podman` or `nerdctl`) for real container runs.

Install this package only as a project-local devDependency in the project that holds `playground.config.ts`. Global installation is not supported or allowed: do not use `npm install -g` or `pnpm add -g`.

## Setup and checks

This repository uses Vite+ (`vp`):

```sh
vp install
vp run build
vp check
vp run typecheck
vp test
```

`pnpm run ci` runs the whole chain in order (`vp run build && vp check && vp run typecheck && vp test`). `package.json` `preversion` is set to `pnpm run ci`, and `bumpp` runs `preversion` before bumping a version.

Unit tests run without Docker: container and `dsh` calls in `tests/` use fake executables and local HTTP servers. For real container checks, build the worker image and run an example under [examples/](./examples/README.md):

```sh
vp run build
node dist/cli.mjs image build
```

This source repository does not depend on itself, so `pnpm exec dsh-playground` is not linked here. Use `node dist/cli.mjs <subcommand>` from this repository, or `pnpm exec dsh-playground <subcommand>` inside a project that has installed `dsh-web-profile-playground` as a devDependency.

## Repository layout

- `src/`: CLI (`cli.ts`) and library (`index.ts`) implementation. Module boundaries are in [docs/architecture.md](./docs/architecture.md) and [docs/architecture.zh.md](./docs/architecture.zh.md).
- `docker/`: worker image `Dockerfile` and `entrypoint.sh` shipped inside the npm package.
- `skills/`: bundled verification skill shipped inside the npm package. `SKILL.md` (English) is printed by `dsh-playground skill` and loaded by skill loaders; `SKILL.zh.md` is its Chinese translation (always edit both together with identical structure and code blocks).
- `examples/`: runnable example projects, one directory per project. Each example README has a `README.zh.md` Chinese counterpart, and the index has [examples/README.zh.md](./examples/README.zh.md).
- `tests/`: Vitest tests run through `vp test`.
- `docs/`: [docs/architecture.md](./docs/architecture.md) and its Chinese counterpart [docs/architecture.zh.md](./docs/architecture.zh.md); `docs/adr/` holds one record per decision, with a `.zh.md` Chinese counterpart beside each record (for example [0001](./docs/adr/0001-shared-seed-and-patch-layers.zh.md) and [0002](./docs/adr/0002-four-seed-roots.zh.md)). `GLOSSARY.md` defines the shared terms. Follow [docs/agents/domain.md](./docs/agents/domain.md) when a decision changes; before changing a module boundary, update [docs/architecture.md](./docs/architecture.md) and its dependency table.

English documents live in `.md` files and their Chinese counterparts live beside them in `.zh.md` files. Follow [AGENTS.md](./AGENTS.md#documentation-ownership-and-localization) for localization rules and [AGENTS.md](./AGENTS.md#sync-docs-when-src-changes) for which docs and skills to update when changing `src/`.

## Commit conventions

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject` (for example `fix(core): ...`, `feat(examples): ...`, `docs: ...`). Release notes are generated from these messages by `changelogithub`.

## Releasing

Releases use [`bumpp`](https://github.com/antfu/bumpp), [`changelogithub`](https://github.com/antfu/changelogithub) and GitHub Actions with **npm Trusted Publishing (OIDC)**. CI releases never need `NPM_TOKEN`.

### Normal release

1. Make sure your working tree is clean and up to date with `origin/dev`.
2. Run `pnpm release` (interactive version prompt) or `pnpm release 0.2.0` (explicit version). `bumpp` runs `preversion` (`pnpm run ci`), updates `package.json`, creates a `chore(release): vX.Y.Z` commit and a `vX.Y.Z` tag, and **pushes the branch and tags** (`bumpp` default `push: true`).
3. Pushing the tag runs [`.github/workflows/release.yml`](./.github/workflows/release.yml):
   - Runs `pnpm run ci` and checks that tag version matches `package.json`.
   - Publishes to npm with `pnpm publish --provenance` over OIDC (`latest` dist-tag for stable releases, the prerelease id such as `rc` for prereleases).
   - Generates the GitHub Release from Conventional Commits via `changelogithub`.

### One-time npm setup (first publish and OIDC binding)

npm requires a package to exist on the registry before a trusted publisher can be linked to it, and `npm trust` requires an account with 2FA enabled and npm CLI `>=11.15.0`:

1. In your own terminal, log in and publish the first version:
   ```sh
   npm login
   pnpm publish --access public
   ```
   (`pnpm publish` is required here because `package.json` `devEngines` restricts `packageManager` to `pnpm`.)
2. Bind this repository's release workflow as the trusted publisher:
   ```sh
   npx npm@11 trust github dsh-web-profile-playground --repo l246804/dsh-web-profile-playground --file release.yml --allow-publish -y
   ```
   `npx npm@11` runs the npm 11 CLI without a global install; skip the version pin when your npm is already `>=11.15.0`. This is a one-time publisher configuration, not an installation of this package. Alternatively configure it on npmjs.com under **Package settings → Trusted Publisher** with workflow filename `release.yml` and `npm publish` permission enabled. Do not set `NODE_AUTH_TOKEN` or `NPM_TOKEN` on the release job; `release.yml` leaves `NODE_AUTH_TOKEN` empty so npm uses OIDC.
