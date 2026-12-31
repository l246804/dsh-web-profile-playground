# 示例

<p><a href="./README.md">English</a> · 中文</p>

这里有四个可运行项目。每个子目录都有独立的 `playground.config.ts`，其 README 说明文件和运行步骤。

| 示例 | 演示内容 | 模型密钥 | 已打包插件 |
| --- | --- | --- | --- |
| [示例 01：手动预览](./01-manual-preview/README.zh.md) | 使用 `clean` 与 `seeded` 目标的无场景预览 | 仅对话需要 | 否 |
| [示例 02：场景基础](./02-scenario-basics/README.zh.md) | 两个场景，含 `steps`、`rubric`、工作区种子、截图和设置页检查 | 是 | 否 |
| [示例 03：插件沙箱](./03-plugin-sandbox/README.zh.md) | 用 `profile.packages` 预装，以及从运行页面安装 | 视步骤而定 | 预装需要 |
| [示例 04：自定义 profile](./04-custom-profile/README.zh.md) | 自定义预设、工具插件、只读技能挂载、profile 文件和报告脚本 | 是 | 是 |

## 通用前提

根目录[说明](../README.zh.md)负责[命令行契约](../README.zh.md#cli-contract)和[配置说明](../README.zh.md#configuration)。

- **宿主机：** Node 满足 `engines.node`，有 `dsh` 命令或 `DSH_BIN`，以及 Docker 兼容命令行工具。详见[环境要求](../README.zh.md#quick-start)。
- **构建：** 从仓库根目录运行 `vp install && vp run build`，再运行 `node dist/cli.mjs image build`。升级宿主机 `dsh` 后再次运行 `image build`。
- **工作实例：** 为每个实例分配独立浏览器会话和自动化能力，按[验证技能](../skills/dsh-web-profile-playground/SKILL.zh.md)完成准备、操作、取证和停止。

### 在本仓库调用命令行

本仓库没有把自身列为依赖。在示例目录内运行：

```sh
node ../../dist/cli.mjs <subcommand> ...
```

在根目录运行时，把 `--config` 放在子命令后：

```sh
node dist/cli.mjs list --config examples/01-manual-preview/playground.config.ts
```

在其他项目中，把 `dsh-web-profile-playground` 安装为开发依赖，再运行 `pnpm exec dsh-wpp <subcommand> ...`。

### 验证技能

运行场景前调用 `dsh-web-profile-playground` 技能，或在示例目录执行 `node ../../dist/cli.mjs skill`。根目录用 `node dist/cli.mjs skill`，其他项目用 `pnpm exec dsh-wpp skill`。[验证技能](../skills/dsh-web-profile-playground/SKILL.zh.md)涵盖工作实例准备、页面操作、取证和 `rubric` 判定。

### 凭据与 `.env`

`01-manual-preview`、`02-scenario-basics` 和 `04-custom-profile` 带有 `.env.example`。复制为 `.env` 并设置 `DEEPSEEK_API_KEY`，或导出该变量。命令行工具在加载配置前读取配置旁的 `.env`。各示例 README 说明目标是按条件传入密钥，还是在 `prepare` 前强制要求；核心命令行工具不读取下列变量。

- `PLAYGROUND_CONTAINER_COMMAND`：按空白拆分为 `runtime.containerCommand`，默认 `docker`；由示例 01 的 `env.ts` 和示例 02–04 的配置读取。
- `PLAYGROUND_NETWORK_MODE`：设为 `host` 后示例 04 使用宿主机网络。
- `PLAYGROUND_PACK_COMMAND`：示例 03 和 04 的打包命令，默认 `pnpm`。
- `PLAYGROUND_MODEL_PROVIDER`、`PLAYGROUND_MODEL_ID`、`PLAYGROUND_MODEL_EFFORT`：示例 04 的自定义路由设置；provider 变量启用自定义行。

### 路径与归档

配置相对路径包括 `stateDir`、`scenarios`、`profile.packages`、素材源路径和 `mounts.source`。工作实例位于 `stateDir/workers/<slug>/`；`--reset` 重建前把旧目录移到 `stateDir/archive/<slug>/<timestamp>/`。各示例 `.gitignore` 覆盖 `.dsh-playground/` 以及生成的 `.env`、`vendor/`、`prepare.json` 和 `report.json`。
