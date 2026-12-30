# 参与 dsh-web-profile-playground

dsh-web-profile-playground 在隔离容器中运行 DeepSeek Harness 的 `web` profile，让插件作者可以安全地验证插件。这份文件说明一个改动在维护者合并之前要满足什么。

<p><a href="./CONTRIBUTING.md">English</a> · 中文</p>

## 动手之前

- 先读本仓库根目录的[代理维护指南](./AGENTS.zh.md)。文档与技能同步、本地化约定和提交信息格式规则都以它为准。
- 按[领域文档指引](./docs/agents/domain.zh.md)查阅术语、已记录的决策以及何时需要写 ADR。模块边界见[架构说明](./docs/architecture.zh.md)，英文版见 `docs/architecture.md`。

## 环境搭建

用 `vp install` 安装依赖。Node 版本需满足 `package.json` 中的 `engines.node`，`vp install` 会选用与 `packageManager` 一致的 pnpm 版本。

单元测试不需要 Docker，也不需要真实的 `dsh`：`tests/` 里的容器与 `dsh` 调用使用模拟可执行文件和本地 HTTP 服务器。要做真实容器端到端验证，需要有 `dsh` 命令（或设置 `DSH_BIN`）以及 Docker 兼容命令行工具（`docker`、`podman` 或 `nerdctl`）。构建工作实例镜像，然后进入其中一个示例目录运行示例（入口见[示例总览](./examples/README.zh.md)）：

```sh
vp run build
node dist/cli.mjs image build
```

在本仓库里请用 `node dist/cli.mjs <subcommand>` 运行构建好的命令行工具。因为仓库自身不依赖自己，这里并没有链接 `pnpm exec dsh-web-profile-playground`。

## 提交前自检

推送之前运行 `pnpm run ci`，它与 `.github/workflows/ci.yml` 执行的是同一个脚本。

如果改动了 `src/` 下的内容或文档里的示例，提交前执行[代理维护指南里的两项收尾检查](./AGENTS.zh.md#sync-docs-with-code)。

## 提交 PR

- 一个 PR 只聚焦一个问题，并带上这次改动应配套的文档与技能更新。
- 修改 `src/` 时逐项查看[同步矩阵](./AGENTS.zh.md#sync-docs-with-code)，并按[本地化规则](./AGENTS.zh.md#doc-ownership-and-i18n)维护翻译文件，提交信息格式遵循[提交规范](./AGENTS.zh.md#commits)。
- 版本号升级、打标签和发布只由维护者处理，维护者使用 `pnpm release`。

## 评审

CI 检查通过后由维护者合并。评审时可能需要你说明为什么选择这个设计；如何把这类取舍写成 ADR，见[领域文档指引](./docs/agents/domain.zh.md)。

## 授权

项目不要求签署贡献者许可协议。提交的贡献采用 [MIT 许可证](./LICENSE)。
