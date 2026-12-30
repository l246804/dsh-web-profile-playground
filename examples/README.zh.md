# 示例

<p><a href="./README.md">English</a> · 中文</p>

这里放了四个可直接运行的示例项目，每个子目录都是一份独立配置，有自己的 `playground.config.ts`。每个示例的 README 写清本示例演示什么、有哪些文件，以及在本目录怎么运行。

| 示例 | 演示内容 | 需要模型 API 密钥 | 需要先打包插件安装包 |
| --- | --- | --- | --- |
| [示例 01：手动预览](./01-manual-preview/README.zh.md) | 不带场景的手动预览，使用 `clean` 与 `seeded` 两个目标 | 仅模型对话需要 | 否 |
| [示例 02：场景基础](./02-scenario-basics/README.zh.md) | 两个场景，演示 `steps`、`rubric`、工作区种子配置、截图标记和设置页检查 | 是 | 否 |
| [示例 03：插件沙箱](./03-plugin-sandbox/README.zh.md) | 用 `profile.packages` 预装插件安装包并与 `baseline` 对比，以及在运行中的页面安装插件 | 视场景步骤而定 | 预装时需要 |
| [示例 04：自定义 profile](./04-custom-profile/README.zh.md) | 自定义智能体预设、自研工具插件、团队技能只读挂载、profile 文件和插件侧汇总脚本 | 是 | 是 |

## 通用前提

本页写明所有示例共用的前提。根目录的[中文说明](../README.zh.md)负责[命令行契约](../README.zh.md#cli-contract)与[配置说明](../README.zh.md#configuration)。

- **宿主机**：Node 满足 `engines.node`，有 `dsh` 命令或已设置 `DSH_BIN`，并有 Docker 兼容命令行工具。详见根目录说明的[环境要求](../README.zh.md#quick-start)。
- **在仓库根目录构建一次**：执行 `vp install && vp run build` 构建 `dist/`，再执行 `node dist/cli.mjs image build` 构建工作实例镜像。升级宿主机 `dsh` 后重新执行 `image build`。
- **工作实例**：给每个工作实例分配独立的浏览器会话和浏览器自动化能力，并按下方验证技能完成准备、页面操作、取证与停止。

### 在本仓库中调用命令行

本仓库没有把自身列为依赖，因此用 `node` 运行构建好的命令行工具。在示例目录内：

```sh
node ../../dist/cli.mjs <subcommand> ...
```

在仓库根目录运行时，用 `--config` 指向示例配置，`--config` 放在子命令之后：

```sh
node dist/cli.mjs list --config examples/01-manual-preview/playground.config.ts
```

在其他项目里，把 `dsh-web-profile-playground` 装为开发依赖，再用 `pnpm exec dsh-wpp <subcommand> ...` 调用。

### 验证技能

运行或验证场景前，调用 `dsh-web-profile-playground` 技能，或在示例目录执行 `node ../../dist/cli.mjs skill` 读取打印出的技能文件。在仓库根目录执行 `node dist/cli.mjs skill`，在其他项目执行 `pnpm exec dsh-wpp skill`。[验证技能](../skills/dsh-web-profile-playground/SKILL.zh.md)写明了启动工作实例、操作页面、收集证据和判定 `rubric` 的完整流程。

### 模型凭据与 `.env`

`01-manual-preview`、`02-scenario-basics` 和 `04-custom-profile` 各带一份 `.env.example`。把它复制为 `.env` 并填入 `DEEPSEEK_API_KEY`，也可以在终端导出 `DEEPSEEK_API_KEY`。命令行工具在加载配置文件之前会先读取配置文件旁的 `.env`。

各示例的 README 写清自己的目标如何使用密钥：有的只在宿主机存在密钥时才把它传进工作实例，`02-scenario-basics` 则在 `prepare` 之前就必须准备好密钥。

### 示例配置自己读取的环境变量

核心命令行工具不读取以下任何变量。它们只由下列示例配置与脚本读取：

- `PLAYGROUND_CONTAINER_COMMAND`：按空白拆分后作为 `runtime.containerCommand`，默认 `docker`。由 `01-manual-preview/env.ts` 以及 `02-scenario-basics`、`03-plugin-sandbox`、`04-custom-profile` 的 `playground.config.ts` 读取。
- `PLAYGROUND_NETWORK_MODE`：设为 `host` 时让 `04-custom-profile` 使用宿主机网络模式。
- `PLAYGROUND_PACK_COMMAND`：`03-plugin-sandbox/scripts/pack-plugin.mjs` 与 `04-custom-profile/scripts/pack-toolkit.mjs` 使用的打包命令，默认 `pnpm`。
- `PLAYGROUND_MODEL_PROVIDER`、`PLAYGROUND_MODEL_ID`、`PLAYGROUND_MODEL_EFFORT`：在 `04-custom-profile/model-config.ts` 中选择自定义模型路由，其中 `PLAYGROUND_MODEL_PROVIDER` 决定是否启用自定义路由行。

### 相对路径与归档

示例配置里的相对路径都相对于该配置文件所在目录解析，包括 `stateDir`、`scenarios` 匹配规则、`profile.packages`、素材源路径和 `mounts.source`。工作实例目录是 `stateDir/workers/<slug>/`；`--reset` 会在重建前把旧工作实例目录归档到 `stateDir/archive/<slug>/<timestamp>/` 下。每个示例目录的 `.gitignore` 都覆盖了 `.dsh-playground/` 状态目录和生成文件，例如 `.env`、`vendor/`、`prepare.json` 与 `report.json`。
