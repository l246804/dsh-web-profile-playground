# Contributing

[中文说明见下方](#贡献指南)

## Prerequisites

- Node matching `engines.node` in `package.json`.
- `pnpm` matching `packageManager` (installed automatically via `vp install`).
- `dsh` on `PATH` (or `DSH_BIN` pointing to it) and a Docker-compatible CLI (`docker`, `podman` or `nerdctl`) for real container runs.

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

## Repository layout

- `src/`: CLI (`cli.ts`) and library (`index.ts`) implementation. Module boundaries are in [docs/architecture.md](./docs/architecture.md).
- `docker/`: worker image `Dockerfile` and `entrypoint.sh` shipped inside the npm package.
- `skills/`: bundled verification skill shipped inside the npm package.
- `examples/`: runnable example projects, one directory per project.
- `tests/`: Vitest tests run through `vp test`.
- `docs/adr/` and `GLOSSARY.md`: recorded design decisions and domain terms. Follow [docs/agents/domain.md](./docs/agents/domain.md) when a decision changes; before changing a module boundary, update [docs/architecture.md](./docs/architecture.md) and its dependency table.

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
   npm install -g npm@11   # skip if npm >= 11.15.0
   npm trust github dsh-web-profile-playground --repo l246804/dsh-web-profile-playground --file release.yml --allow-publish -y
   ```
   Alternatively configure it on npmjs.com under **Package settings → Trusted Publisher** with workflow filename `release.yml` and `npm publish` permission enabled. Do not set `NODE_AUTH_TOKEN` or `NPM_TOKEN` on the release job; `release.yml` leaves `NODE_AUTH_TOKEN` empty so npm uses OIDC.

---

## 贡献指南

- 环境要求：Node 满足 `package.json` 的 `engines.node`，使用 `packageManager` 声明的 pnpm 版本。端到端运行还需要 `dsh`（或 `DSH_BIN`）和容器 CLI。
- 本地检查：运行 `pnpm run ci`（依次执行构建、`vp check`、类型检查和 `vp test`）。单测不依赖真实 Docker。
- 文档位置：命令、JSON 契约和配置字段写在 `README.md` 与 `README.zh.md`（两份一起更新）；模块边界写在 `docs/architecture.md`；agent 验证流程写在 `skills/dsh-web-profile-playground/SKILL.md`。
- 提交规范：使用 [Conventional Commits](https://www.conventionalcommits.org/)（`type(scope): subject`），发版说明由 `changelogithub` 自动生成。
- 发版流程：运行 `pnpm release`（或 `pnpm release <版本号>`）。`bumpp` 会先跑 CI、更新 `package.json`、生成 `chore(release): vX.Y.Z` 提交与 `vX.Y.Z` tag 并推送到远端，随后由 GitHub Actions 通过 npm OIDC 自动发布到 npm。
- 首次 npm 设置：包必须先在 npm 上存在才能绑定 OIDC。请先在本机终端执行 `npm login` 和 `pnpm publish --access public` 发布首版，再用 `npm trust github dsh-web-profile-playground --repo l246804/dsh-web-profile-playground --file release.yml --allow-publish -y` 绑定 GitHub Actions 可信发布方（要求账号开启 2FA、npm CLI >= 11.15.0）。完整命令见上方英文小节。
