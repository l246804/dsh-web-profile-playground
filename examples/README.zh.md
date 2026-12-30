# 示例

<p><a href="./README.md">English</a> · 中文</p>

这里按用途放了四个示例项目。每个子目录是一个独立项目，有自己的 `playground.config.ts`。

| 示例 | 演示内容 | 需要模型 API 密钥 | 需要先打包插件安装包 | 说明文档 |
| --- | --- | --- | --- | --- |
| [01-manual-preview](./01-manual-preview/README.zh.md) | 无场景的手动预览；`clean` 与 `seeded` 两个目标 | 否（模型会话才需要） | 否 | [01 说明](./01-manual-preview/README.zh.md) |
| [02-scenario-basics](./02-scenario-basics/README.zh.md) | 两个普通场景：`steps`、`rubric`、工作区种子配置、截图标记与设置页校验 | 是（跑模型会话时需要） | 否 | [02 说明](./02-scenario-basics/README.zh.md) |
| [03-plugin-sandbox](./03-plugin-sandbox/README.zh.md) | 预装插件压缩包（`withPlugin`），对比空 `baseline`，页面里运行中安装插件 | 视测试步骤而定 | 是（预装插件时） | [03 说明](./03-plugin-sandbox/README.zh.md) |
| [04-custom-profile](./04-custom-profile/README.zh.md) | 自定义智能体预设、自研工具插件、团队技能只读挂载、`dshHome`/`profileHome` 文件和插件侧汇总脚本 | 是 | 是 | [04 说明](./04-custom-profile/README.zh.md) |

## 通用前置条件与命令入口

所有示例共用下面的前提和约定，子目录的 README 不再重复。

- 先阅读随包[验证技能](../skills/dsh-web-profile-playground/SKILL.zh.md)（英文版 [SKILL.md](../skills/dsh-web-profile-playground/SKILL.md)），或在任意目录执行 `dsh-playground skill` 并读取打印出的文件路径。所有验证步骤（怎样运行 `doctor` 和 `prepare`、怎样打开浏览器跑场景、怎样取证、什么时候 `stop`）都按这份技能的流程执行。
- 宿主需要满足：
  - Node 满足本包的 `engines.node`：`^24.22.3 || >=26.13.1`。可运行 `doctor` 检查。
  - 有 `dsh` 命令（`dsh --version` 能读出版本），或设置 `DSH_BIN` 指定 `dsh` 的路径。
  - 有 Docker 兼容的命令行工具：默认 `docker`。要换别的命令，在 `playground.config.ts` 里设置 `runtime.containerCommand`。
- 首次运行前先构建一次工作实例镜像：`dsh-playground image build`。没有配置文件时也能构建。
- 安装验证技能：在项目根目录运行 `npx skills sync --copy -y`（从 npm 依赖同步并复制文件），或运行 `npx skills add l246804/dsh-web-profile-playground --skill dsh-web-profile-playground -a universal -y`（从 GitHub 安装），把它装进项目的 `.agents/skills/`。两者都不要加 `-g`；用 `skills add` 时务必加 `-a universal`，否则它会在项目里创建几十个其他智能体工具的技能目录。也可以直接运行 `dsh-playground skill` 并用 read 工具读取打印出的路径。不建议手动从 `node_modules` 复制。详见根 README 的[验证技能](../README.zh.md#how-verification-works)。

### 怎样调用 CLI

下面的命令都以 `dsh-playground` 为命令名。在用户自己的项目里，本包只支持作为开发依赖安装在存放 `playground.config.ts` 的项目里：

```sh
pnpm add -D dsh-web-profile-playground
# 或：npm install -D dsh-web-profile-playground
```

严禁全局安装：`npm install -g dsh-web-profile-playground` 和 `pnpm add -g dsh-web-profile-playground` 都满足不了 `playground.config.ts` 里的裸 `import`。绝不写裸 `npx dsh-playground`：`npx dsh-playground` 会去 npm 下载另一个名叫 `dsh-playground` 的包，跑不到本 CLI。

在项目根目录安装后，进入任一示例配置所在目录也能直接运行：

```sh
pnpm exec dsh-playground <子命令> ...
npm exec -- dsh-playground <子命令> ...
```

pnpm 和 npm 都会向上查找父目录的 `node_modules/.bin`。

在本源码仓库里跑示例（没有把本包安装到依赖）：先在仓库根目录运行 `vp install && vp run build`，然后在对应示例目录里把命令写为 `node ../../dist/cli.mjs <子命令> ...`。包的自引用可以解析到仓库的 `dist/`。

在仓库根目录而不进入示例目录运行时，用 `--config` 指向示例的配置文件，且 `--config` 必须放在子命令之后：

```sh
dsh-playground list --config examples/01-manual-preview/playground.config.ts
node dist/cli.mjs list --config examples/01-manual-preview/playground.config.ts
```

命令行解析器 commander 把选项挂在子命令上，写成 `dsh-playground --config <path> list` 会报 `unknown option '--config'`。配置内所有相对路径（`stateDir` 默认 `.dsh-playground`、`profile.packages`、`assets` 的 `source`、`mounts` 的 `source`、`scenarios` 匹配规则、`.env`）都相对配置文件所在目录解析，与当前工作目录无关。完整参数表见根 README 的[命令行契约](../README.zh.md#cli-contract)。

### 示例配置自己读取的环境变量

核心 CLI 不读取 `PLAYGROUND_CONTAINER_COMMAND`。核心配置项是 `runtime.containerCommand`，取值是一个命令数组，例如 `["docker"]`。

`PLAYGROUND_CONTAINER_COMMAND` 只是本仓库示例配置自己读取的便利环境变量，按空白字符拆分。例如 `PLAYGROUND_CONTAINER_COMMAND=podman` 会把容器命令设为 `podman`：

```ts
(process.env.PLAYGROUND_CONTAINER_COMMAND ?? "docker").split(/\s+/).filter(Boolean)
```

它只在使用这些示例的配置时生效：`01-manual-preview` 在 `env.ts` 里读取，另外三个在各自的 `playground.config.ts` 里读取。`PLAYGROUND_NETWORK_MODE` 只有 `04-custom-profile/playground.config.ts` 读取，`PLAYGROUND_PACK_COMMAND` 只有 03、04 的 `scripts/pack-*.mjs` 读取，`PLAYGROUND_MODEL_PROVIDER`、`PLAYGROUND_MODEL_ID` 和 `PLAYGROUND_MODEL_EFFORT` 只有 `04-custom-profile/model-config.ts` 读取。

### 路径与状态目录

`stateDir` 默认是配置文件旁的 `.dsh-playground/`，根 `.gitignore` 已忽略它。`--reset` 会把旧工作实例归档到 `.dsh-playground/archive/<key>-<时间戳>-<pid>/`。
