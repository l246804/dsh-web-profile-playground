# 贡献指南

<p><a href="./CONTRIBUTING.md">English</a> · 中文</p>

## 前置条件

- Node 版本满足 `package.json` 的 `engines.node`。
- `pnpm` 版本与 `packageManager` 一致（`vp install` 会自动安装）。
- `dsh` 在 `PATH` 中（或用 `DSH_BIN` 指向它），并有一个 Docker 兼容的命令行工具（`docker`、`podman` 或 `nerdctl`）用于真实容器运行。

本包仅支持在存放 `playground.config.ts` 的项目内作为开发依赖（`devDependency`）安装使用。不支持也不允许全局安装：不要使用 `npm install -g` 或 `pnpm add -g`。

## 搭建与检查

本仓库使用 Vite+（`vp`）：

```sh
vp install
vp run build
vp check
vp run typecheck
vp test
```

`pnpm run ci` 按顺序运行整条链（`vp run build && vp check && vp run typecheck && vp test`）。`package.json` 的 `preversion` 设为 `pnpm run ci`，`bumpp` 会在提升版本号之前运行 `preversion`。

单元测试不需要 Docker：`tests/` 中的容器调用和 `dsh` 调用使用模拟可执行文件和本地 HTTP 服务器。做真实容器检查时，构建工作实例镜像并运行 [examples/](./examples/README.zh.md) 下的示例：

```sh
vp run build
node dist/cli.mjs image build
```

本源码仓库并不把自身声明为自己的依赖，因此仓库内没有链接 `pnpm exec dsh-playground`。在本仓库请使用 `node dist/cli.mjs <子命令>`；在已经把 `dsh-web-profile-playground` 装为开发依赖的项目里，请使用 `pnpm exec dsh-playground <子命令>`。

## 仓库结构

- `src/`：命令行工具（`cli.ts`）和库（`index.ts`）的实现。模块边界见 [docs/architecture.zh.md](./docs/architecture.zh.md)。
- `docker/`：随 npm 包发布的工作实例镜像 `Dockerfile` 和 `entrypoint.sh`。
- `skills/`：随 npm 包发布的验证技能。`SKILL.md`（英文）由 `dsh-playground skill` 打印路径并供技能加载器读取；`SKILL.zh.md` 是它的中文译本（两者必须同步修改，保持相同的结构与代码块）。
- `examples/`：可运行的示例项目，每个项目一个目录。每个示例的 README 都有对应的 `README.zh.md` 中文版，总览见 [examples/README.zh.md](./examples/README.zh.md)。
- `tests/`：通过 `vp test` 运行的 Vitest 测试。
- `docs/`：架构说明 [docs/architecture.zh.md](./docs/architecture.zh.md)；`docs/adr/` 为每条决策保存一份记录，记录旁有对应的 `.zh.md` 中文版（例如 [0001](./docs/adr/0001-shared-seed-and-patch-layers.zh.md) 和 [0002](./docs/adr/0002-four-seed-roots.zh.md)）。`GLOSSARY.md` 定义统一术语。决策变更时按 [docs/agents/domain.md](./docs/agents/domain.md) 操作；修改模块边界前，先同时更新英文 [docs/architecture.md](./docs/architecture.md)、中文 [docs/architecture.zh.md](./docs/architecture.zh.md) 及各自的依赖表。

英文文档写在 `.md` 文件中，对应的中文译文放在同目录的 `.zh.md` 文件中。文档本地化规则见 [AGENTS.md](./AGENTS.md#documentation-ownership-and-localization)；修改 `src/` 源码时需要同步更新哪些文档和技能，见 [AGENTS.md](./AGENTS.md#sync-docs-when-src-changes)。

## 提交约定

使用 [Conventional Commits](https://www.conventionalcommits.org/)：`type(scope): subject`（例如 `fix(core): ...`、`feat(examples): ...`、`docs: ...`）。发布说明由 `changelogithub` 根据这些提交信息生成。

## 发布

发布使用 [`bumpp`](https://github.com/antfu/bumpp)、[`changelogithub`](https://github.com/antfu/changelogithub) 以及带 **npm 可信发布方（Trusted Publishing，基于 OIDC）** 的 GitHub Actions。持续集成（CI）发布从不需要 `NPM_TOKEN`。

### 常规发布

1. 确认工作区干净，且与 `origin/dev` 保持同步。
2. 运行 `pnpm release`（交互式版本提示）或 `pnpm release 0.2.0`（指定版本）。`bumpp` 会运行 `preversion`（`pnpm run ci`）、更新 `package.json`、创建 `chore(release): vX.Y.Z` 提交和 `vX.Y.Z` 标签（tag），并**推送分支和标签到远端**（`bumpp` 默认 `push: true`）。
3. 推送标签会触发 [`.github/workflows/release.yml`](./.github/workflows/release.yml)：
   - 运行 `pnpm run ci`，并检查标签版本与 `package.json` 一致。
   - 通过 OIDC 用 `pnpm publish --provenance` 发布到 npm（稳定版使用 `latest` 发行标签（dist-tag），预发布版使用 `rc` 这类预发布标识）。
   - 通过 `changelogithub` 根据约定式提交（Conventional Commits）生成 GitHub 发行版（Release）。

### 一次性 npm 设置（首次发布和 OIDC 绑定）

npm 要求包先存在于 registry 上，才能为其绑定可信发布方；`npm trust` 还要求账号已启用 2FA，且 npm CLI 版本 `>=11.15.0`：

1. 在你自己的终端中登录并发布首个版本：
   ```sh
   npm login
   pnpm publish --access public
   ```
   （这里必须使用 `pnpm publish`，因为 `package.json` 的 `devEngines` 把 `packageManager` 限制为 `pnpm`。）
2. 把本仓库的发布工作流绑定为可信发布方：
   ```sh
   npx npm@11 trust github dsh-web-profile-playground --repo l246804/dsh-web-profile-playground --file release.yml --allow-publish -y
   ```
   `npx npm@11` 会在不全局安装的情况下运行 npm 11 CLI；如果你的 npm 已经是 `>=11.15.0`，可以去掉版本号。这是一次性的发布者配置，不是安装本包。也可以在 npmjs.com 的 **Package settings → Trusted Publisher** 中配置，工作流文件名填 `release.yml`，并启用 `npm publish` 权限。不要在发布任务上设置 `NODE_AUTH_TOKEN` 或 `NPM_TOKEN`；`release.yml` 会把 `NODE_AUTH_TOKEN` 留空，让 npm 使用 OIDC。
