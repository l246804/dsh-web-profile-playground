# 参与 dsh-web-profile-playground

dsh-web-profile-playground 在隔离容器中运行 DeepSeek Harness 的 `web` 配置环境，让插件作者可以安全地验证插件。这份文件说明一个改动在维护者合并之前要满足什么。

<p><a href="./CONTRIBUTING.md">English</a> · 中文</p>

## 动手之前

- 先读仓库根目录的 [AGENTS.md](./AGENTS.md)。里面列明了修改 `src/` 下不同文件时，必须同步更新哪些 README、技能文档和架构文档。
- 按[领域文档指引](./docs/agents/domain.md)和 [GLOSSARY.md](./GLOSSARY.md) 查阅术语与已记录的决策。需要修改模块边界时，阅读并同步更新 [docs/architecture.zh.md](./docs/architecture.zh.md) 和 [docs/architecture.md](./docs/architecture.md)。

## 环境搭建

用 `vp install` 安装依赖。Node 版本需满足 `package.json` 中的 `engines.node`，`vp install` 会选用与 `packageManager` 一致的 pnpm 版本。

单元测试不需要 Docker，也不需要真实的 `dsh`：`tests/` 里的容器与 `dsh` 调用使用模拟可执行文件和本地 HTTP 服务器。要做真实容器端到端验证，需要有 `dsh` 命令（或设置 `DSH_BIN`）以及 Docker 兼容命令行工具（`docker`、`podman` 或 `nerdctl`）。构建工作实例镜像并运行 [示例总览](./examples/README.zh.md) 下的示例：

```sh
vp run build
node dist/cli.mjs image build
```

在本仓库里请用 `node dist/cli.mjs <子命令>` 运行构建好的命令行工具。因为仓库自身不依赖自己，这里并没有链接 `pnpm exec dsh-playground`。

## 提交前自检

推送之前运行完整的检查链：

```sh
pnpm run ci
```

该命令依次执行 `vp run build`、`vp check`、`vp run typecheck` 和 `vp test`，与 CI 通过 `.github/workflows/ci.yml` 运行的脚本相同。如果改动过文档或技能里的命令示例和脚本，实际运行一遍确认仍然可用。

## 提交 PR

- 一个 PR 只聚焦一个问题，并带上这次改动所需的文档更新。
- 提交信息使用 Conventional Commits，格式为 `type(scope): subject`，例如 `feat(cli): ...` 或 `fix(seed): ...`。发版说明由 `changelogithub` 根据这些提交信息生成。
- 在同一个 PR 里把所有受影响的成对文档同步更新。修改 `src/` 源码时，按 [AGENTS.md](./AGENTS.md#sync-docs-when-src-changes) 中的同步矩阵逐项核对，不要只改一处。
- 英文 `.md` 和中文 `.zh.md` 必须一起修改并保持标题层级一致。`SKILL.md` 和 `SKILL.zh.md` 还要保持行数相同、逐行对齐且代码块完全相同。技能必须保持自包含，不要让读者去 `README.md` 或 `GLOSSARY.md` 查规则。
- 版本号升级、打标签和发布只由维护者处理。维护者运行 `pnpm release` 会先执行 `preversion`、更新 `package.json` 并推送标签，从而触发 `.github/workflows/release.yml`。

## 评审

CI 检查通过后由维护者合并。评审时可能需要你说明为什么选择这个设计；[领域文档指引](./docs/agents/domain.md)说明了什么时候值得把取舍写进 [docs/adr/](./docs/adr/) 里的 ADR。

## 授权

项目不要求签署贡献者许可协议（CLA）。提交的贡献采用 [MIT 许可证](./LICENSE)。
