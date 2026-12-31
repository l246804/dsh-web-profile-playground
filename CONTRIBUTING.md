# Contributing to dsh-web-profile-playground

dsh-web-profile-playground runs DeepSeek Harness `web` profiles in isolated containers so plugin authors can verify them safely. This guide covers setup, checks and the pull request workflow.

<p>English · <a href="./CONTRIBUTING.zh.md">中文</a></p>

## Before you start

- Read the [agent guide](./AGENTS.md) before your first change. It owns the rules for doc and skill sync, localization and commit messages.
- Read the [domain guide](./docs/agents/domain.md) before naming a concept or revisiting a recorded decision. It explains how to use the glossary and decision records, and when to add an ADR.
- Read the [architecture guide](./docs/architecture.md) before changing a module boundary. It lists module responsibilities and internal dependencies.

## Setup

This repository uses Vite+ (`vp`). Run `vp install` to install dependencies. Node must satisfy `engines.node` in `package.json`, and `vp install` selects the pnpm version from `packageManager`.

Unit tests need no Docker and no `dsh`: container and `dsh` calls in `tests/` use fake executables and local HTTP servers. For real container checks, put `dsh` on `PATH` or set `DSH_BIN`, and install a Docker-compatible CLI such as `docker`, `podman` or `nerdctl`.

Build the CLI and the worker image, then start an example worker:

```sh
vp run build
node dist/cli.mjs image build
node dist/cli.mjs prepare --target clean --config examples/01-manual-preview/playground.config.ts
```

Run the built CLI as `node dist/cli.mjs <subcommand>` in this repository. The repository does not depend on itself, so `pnpm exec dsh-web-profile-playground` is not linked here. The [examples overview](./examples/README.md) covers each example's steps and environment variables.

## Check your change

Run `pnpm run ci` before pushing. CI runs the same script.

The `prepare` script runs `vp config` when dependencies are installed, which installs or refreshes the Vite+ hook dispatcher. The hook in `.vite-hooks/pre-commit` runs `vp staged`, which runs `vp check --fix` on staged files. Run `vp hooks enable` to reinstall the dispatcher after disabling it, and skip the hook for one commit with `VP_GIT_HOOKS=0 git commit ...`.

- When your change alters behavior in `src/`, docs or skills, walk the [doc sync matrix](./AGENTS.md#sync-docs-with-code) item by item. Complete its two closing checks.
- When you edit a translated file, follow the [ownership and localization rules](./AGENTS.md#doc-ownership-and-i18n) to keep its pair aligned.

## Pull requests

- Keep one concern per pull request, with the docs and skill updates that belong with it.
- Follow the [commit conventions](./AGENTS.md#commits) for every commit.
- Releases, version bumps and tags are maintainer-only (`pnpm release`).

## Review

A maintainer merges after CI passes. Be ready to explain why you chose one design over another.

## Licensing

Contributions are accepted under the [MIT license](./LICENSE) without a CLA.
