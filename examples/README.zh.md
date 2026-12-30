# 示例

<p><a href="./README.md">English</a> · 中文</p>

这里放了四个可直接运行的示例项目，每个子目录都是一份独立配置，有自己的 `playground.config.ts`。

| 示例 | 演示内容 | 需要模型 API 密钥 | 需要先打包插件安装包 |
| --- | --- | --- | --- |
| [示例 01：手动预览](./01-manual-preview/README.zh.md) | 不带场景的手动预览，使用 `clean` 与 `seeded` 两个目标 | 仅模型对话需要 | 否 |
| [示例 02：场景基础](./02-scenario-basics/README.zh.md) | 两个场景，演示步骤 `steps`、评分标准 `rubric`、工作区种子配置、截图标记和设置页检查 | 是 | 否 |
| [示例 03：插件沙箱](./03-plugin-sandbox/README.zh.md) | 用 `withPlugin` 预装插件安装包并与 `baseline` 对比，以及在运行中的页面安装插件 | 视步骤而定 | 预装时需要 |
| [示例 04：自定义 profile](./04-custom-profile/README.zh.md) | 自定义智能体预设、自研工具插件、团队技能只读挂载、`dshHome` 与 `profileHome` 文件和插件侧汇总脚本 | 是 | 是 |

## 通用前提

关于验证技能的获取、安装到 `.agents/skills/` 的方式、命令行工具的调用方式以及目标和场景确认规则，统一见根目录的[中文说明](../README.zh.md)与[验证技能](../skills/dsh-web-profile-playground/SKILL.zh.md)。本页只写在本源码仓库中跑示例的特有约定。

- 宿主要求与根 README 一致：Node 满足 `engines.node`、有 `dsh` 命令或已设置 `DSH_BIN`、有 Docker 兼容命令行工具。先在仓库根目录执行 `vp install && vp run build` 构建产物，再执行 `node dist/cli.mjs image build` 构建一次工作实例镜像。
- 每次验证给实例分配独立的浏览器会话，并按验证技能完成启动、页面操作、取证和停止。

### 在本仓库中调用命令行

本源码仓库没有把自身列为依赖。先在仓库根目录执行 `vp install && vp run build` 完成构建，再用 `node` 运行产物。在任一示例目录内：

```sh
node ../../dist/cli.mjs <subcommand> ...
```

在仓库根目录而不进入示例目录运行时，用 `--config` 指向示例的配置文件，注意 `--config` 放在子命令之后：

```sh
node dist/cli.mjs list --config examples/01-manual-preview/playground.config.ts
```

如果是在你自己的项目里把 `dsh-web-profile-playground` 装成了开发依赖，则改用项目的包运行器执行，例如 `pnpm exec dsh-wpp`；同时按根 README 的要求只装在项目内，不要全局安装。

### 示例配置自己读取的环境变量

核心命令行工具不读取 `PLAYGROUND_CONTAINER_COMMAND` 或下列任何 `PLAYGROUND_*` 变量。它们只由这些示例自己的配置与辅助脚本读取：

- `PLAYGROUND_CONTAINER_COMMAND`：按空白拆分后作为 `runtime.containerCommand`，默认 `docker`。在 `01-manual-preview/env.ts` 和其余示例的 `playground.config.ts` 中读取。
- `PLAYGROUND_NETWORK_MODE`：设为 `host` 时让 `04-custom-profile` 使用宿主机网络模式。
- `PLAYGROUND_PACK_COMMAND`：指定 03、04 中 `scripts/pack-plugin.mjs` 和 `scripts/pack-toolkit.mjs` 使用的打包命令。
- `PLAYGROUND_MODEL_PROVIDER`、`PLAYGROUND_MODEL_ID`、`PLAYGROUND_MODEL_EFFORT`：在 `04-custom-profile/model-config.ts` 中指定自定义模型路由。

### 相对路径

示例配置里的相对路径都相对于该配置文件所在目录解析，包括 `stateDir`、`scenarios` 匹配规则、`profile.packages`、素材源路径和 `mounts.source`。`--reset` 会把旧工作实例归档到 `stateDir/archive/` 下，这些示例目录中的 `.dsh-playground/` 已在 Git 忽略规则中。
