# 参与 dsh-web-profile-playground

dsh-web-profile-playground 在隔离容器中运行 DeepSeek Harness 的 `web` profile，让插件作者可以安全地验证插件。本指南说明环境搭建、检查命令和提交 PR 的流程。

<p><a href="./CONTRIBUTING.md">English</a> · 中文</p>

## 动手之前

- 第一次改动前先读[代理维护指南](./AGENTS.zh.md)。文档与技能同步、本地化和提交信息规则都以它为准。
- 命名概念或重新考虑已有决策前，先读[领域文档指引](./docs/agents/domain.zh.md)。它说明如何使用术语表和决策记录，以及什么时候需要新增 ADR。
- 改动模块边界前，先读[架构说明](./docs/architecture.zh.md)。它列出各模块的职责和内部依赖关系。

## 环境搭建

本仓库使用 Vite+ 的 `vp` 命令。运行 `vp install` 安装依赖。Node 版本需满足 `package.json` 中的 `engines.node`，`vp install` 会自动选用与 `packageManager` 匹配的 pnpm 版本。

单元测试不需要 Docker，也不需要真实的 `dsh`：`tests/` 里的容器与 `dsh` 调用使用模拟可执行文件和本地 HTTP 服务器。要做真实容器检查，把 `dsh` 放到 `PATH` 中或设置 `DSH_BIN`，并安装 Docker 兼容命令行工具，如 `docker`、`podman` 或 `nerdctl`。

构建命令行工具和工作实例镜像，然后启动一个示例工作实例：

```sh
vp run build
node dist/cli.mjs image build
node dist/cli.mjs prepare --target clean --config examples/01-manual-preview/playground.config.ts
```

在本仓库里用 `node dist/cli.mjs <subcommand>` 运行构建好的命令行工具。仓库自身不依赖自己，所以这里没有链接 `pnpm exec dsh-web-profile-playground`。各示例的步骤和环境变量见[示例总览](./examples/README.zh.md)。

## 提交前自检

推送之前运行 `pnpm run ci`。CI 执行的是同一个脚本。

安装依赖时，`prepare` 脚本会运行 `vp config`，安装或刷新 Vite+ 的 Git hook 分发器。`.vite-hooks/pre-commit` 中的钩子会运行 `vp staged`，对暂存文件执行 `vp check --fix`。禁用钩子后需要重新安装分发器时运行 `vp hooks enable`，只想跳过单次提交的钩子时使用 `VP_GIT_HOOKS=0 git commit ...`。

- 改动涉及 `src/` 的行为、文档或技能时，按[文档同步矩阵](./AGENTS.zh.md#sync-docs-with-code)逐项核对，并完成其中的两项收尾检查。
- 修改需要翻译的文件时，按[文档归属与本地化规则](./AGENTS.zh.md#doc-ownership-and-i18n)保持中英文两份文件对齐。

## 提交 PR

- 一个 PR 只聚焦一个问题，并带上这次改动应配套的文档与技能更新。
- 提交信息遵循[提交规范](./AGENTS.zh.md#commits)。
- 版本号升级、打标签和发布只由维护者处理，维护者使用 `pnpm release`。

## 评审

CI 检查通过后由维护者合并。评审时可能需要你说明为什么选择这个设计。

## 授权

提交的贡献采用 [MIT 许可证](./LICENSE)，无需签署贡献者许可协议。
