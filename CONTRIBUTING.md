# Contributing to dsh-web-profile-playground

dsh-web-profile-playground runs DeepSeek Harness `web` profiles in isolated containers so plugin authors can verify them safely. This file covers what a change has to satisfy before a maintainer merges it.

<p>English · <a href="./CONTRIBUTING.zh.md">中文</a></p>

## Before you start

- Read [AGENTS.md](./AGENTS.md) first. It owns the sync rules for docs and skills, localization conventions and commit message rules.
- Follow the [domain guide](./docs/agents/domain.md) for terminology, recorded decisions and when an ADR is warranted. Module boundaries are described in [docs/architecture.md](./docs/architecture.md).

## Setup

Install dependencies with `vp install`. Node must satisfy `engines.node` in `package.json`, and `vp install` selects `pnpm` matching `packageManager`.

Unit tests do not need Docker or a real `dsh`: container and `dsh` calls in `tests/` use fake executables and local HTTP servers. Real container checks need `dsh` on `PATH` (or `DSH_BIN`) and a Docker-compatible CLI (`docker`, `podman` or `nerdctl`). Build the worker image and run an example from the [Examples](./examples/README.md) directory:

```sh
vp run build
node dist/cli.mjs image build
```

In this repository use `node dist/cli.mjs <subcommand>` to run the built CLI, because the repository does not depend on itself and `pnpm exec dsh-playground` is not linked here.

## Check your change

Run `pnpm run ci` before pushing. It is the same script `.github/workflows/ci.yml` runs.

If your change touches command examples or scripts in docs or skills, run them once to confirm they still work. If you changed files under `src/`, verify that every affected document and skill in [AGENTS.md](./AGENTS.md#sync-docs-with-code) was updated in the same change.

## Pull requests

- Keep one concern per pull request, including the documentation and skill updates that belong with the change.
- When changing `src/`, review [the sync matrix in AGENTS.md](./AGENTS.md#sync-docs-with-code) item by item, and follow [the ownership and localization rules](./AGENTS.md#doc-ownership-and-i18n) for translated files. Also apply the commit conventions at the end of [AGENTS.md](./AGENTS.md#commits).
- Releases, version bumps and tags are maintainer-only (`pnpm release`).

## Review

A maintainer merges after CI passes. Be ready to explain why you chose one design over another; see the [domain guide](./docs/agents/domain.md) for recording that rationale as an ADR.

## Licensing

There is no CLA. Contributions are accepted under the [MIT license](./LICENSE).
