# 示例

这里按用途放了四个示例项目。每个子目录是一个独立项目，有自己的 `playground.config.ts`。

| 示例 | 演示什么 | 需要模型 API key | 需要先打包插件 tarball | 入口 README |
| --- | --- | --- | --- | --- |
| [01-manual-preview](./01-manual-preview/README.md) | 无 scenario 的手动预览；`clean` 与 `seeded` 两个 target | 否（模型对话才需要） | 否 | [01 README](./01-manual-preview/README.md) |
| [02-scenario-basics](./02-scenario-basics/README.md) | 两个普通场景：steps、rubric、workspace 种子、截图标记与设置页校验 | 是（跑模型会话时需要） | 否 | [02 README](./02-scenario-basics/README.md) |
| [03-plugin-sandbox](./03-plugin-sandbox/README.md) | 预装插件 tarball（`withPlugin`），对比空 `baseline`，页面里运行中安装插件 | 视测试步骤而定 | 是（预装插件时） | [03 README](./03-plugin-sandbox/README.md) |
| [04-custom-profile](./04-custom-profile/README.md) | 自定义 Agent preset、自研工具插件、团队 skill 只读挂载、`dshHome`/`profileHome` 文件和插件侧汇总脚本 | 是 | 是 | [04 README](./04-custom-profile/README.md) |

## 通用前置条件与命令入口

所有示例共用下面的前提和约定，子目录 README 不再重复：

- 先阅读 [随包验证 skill](../skills/dsh-web-profile-playground/SKILL.md)，或在任意目录执行 `dsh-playground list --json`（需要 config 存在）后用其中的 `skillPath`。所有验证步骤（怎么 `doctor` / `prepare`、怎么开浏览器跑场景、怎么取证、什么时候 `stop`）都按这份 skill 的流程执行。
- 宿主满足：
  - Node 满足本包 `package.json` 的 `engines.node`（可运行 `doctor` 检查）。
  - 有 `dsh` 命令（`dsh --version` 能读出版本，或设置 `DSH_BIN` 指定 `dsh` 路径）。
  - 有 Docker 兼容 CLI：默认 `docker`，也可用环境变量 `PLAYGROUND_CONTAINER_COMMAND` 指定（例如 `PLAYGROUND_CONTAINER_COMMAND=podman`，多个词按空格拆分）。
  - 首次运行先构建一次 worker 镜像：`dsh-playground image build`（没有配置文件时也能构建）。
- **怎样调用 CLI**：下面示例都直接用 `dsh-playground` 命令名。
  - 在这个源码仓库里不全局安装时，先在仓库根执行 `vp install && vp run build`，然后在各示例子目录里把 `dsh-playground` 换成 `node ../../dist/cli.mjs`（`export default` 通过包自引用解析到仓库的 `dist/`，无需额外 link）。
  - 已经把包链接（`pnpm link`）或安装到项目依赖里时，直接运行 `dsh-playground` 即可。
  - 也可以在任意目录用 `--config <path>` 指向某个示例的 `playground.config.ts`。
- **路径与状态目录**：
  - 配置里的 `stateDir`、插件 tarball 路径、`files`/`assets` 的源路径和 `mounts` 的 `source` 都相对各自 `playground.config.ts` 所在目录解析。
  - `stateDir` 默认是配置文件旁的 `.dsh-playground/`（根 `.gitignore` 已忽略它）。`--reset` 会把旧 worker 归档到 `.dsh-playground/archive/<key>-<时间戳>-<pid>/`。
