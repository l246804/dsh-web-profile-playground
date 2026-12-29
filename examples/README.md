# 示例

这里按用途放了四个可以直接运行的示例。每个子目录是一个完整项目：有自己的 `playground.config.ts`，在子目录里直接执行命令即可，也可以用 `--config <path>` 指向配置文件。

| 示例 | 演示什么 | 需要模型 API key | 需要构建 tarball | 最常用命令 |
| --- | --- | --- | --- | --- |
| [01-manual-preview](./01-manual-preview/README.md) | 无 scenario 的手动预览；`clean` 与 `seeded` 两个 target | 否 | 否 | `dsh-playground prepare --target seeded` |
| [02-scenario-basics](./02-scenario-basics/README.md) | 两个普通场景：steps、rubric、workspace 种子、截图标记 | 是 | 否 | `dsh-playground prepare --target unattended --scenario workspace-note --json` |
| [03-plugin-sandbox](./03-plugin-sandbox/README.md) | tarball 预装插件，`baseline` 与 `withPlugin` 对比，页面里运行中安装插件 | 否 | 是 | `node scripts/pack-plugin.mjs && dsh-playground prepare --target withPlugin` |
| [04-custom-profile](./04-custom-profile/README.md) | 深度自定义组合：自研工具插件、团队 skill 只读挂载、自定义 Agent preset（人设 + 默认 preset）、`dshHome`/`profileHome` 文件和插件侧报告脚本 | 是 | 是 | `node scripts/pack-toolkit.mjs && dsh-playground prepare --target teamReviewer --scenario custom-reviewer-preset --json > prepare.json` |

## 通用前置条件

- Node 版本要求以本包 `package.json` 的 `engines.node`（与 DSH 官方要求一致）为准，可在仓库根查看，或直接跑 `dsh-playground doctor` 自动检查。
- 宿主机有 `dsh` 命令，`dsh --version` 能读出版本。
- 宿主机有 Docker 兼容 CLI：`docker`，也可以是 podman 或 nerdctl。每个示例的配置都读 `PLAYGROUND_CONTAINER_COMMAND` 环境变量，默认是 `docker`。
- 第一次先构建 worker 镜像：`dsh-playground image build`。
- 镜像 tag 由宿主 `dsh --version` 自动决定，镜像内内置了 pnpm（用于插件管理）。

在这个源码仓库里还没装 `dsh-playground` 时，先在仓库根执行：

```sh
vp install
vp run build
node dist/cli.mjs doctor
```

然后把下面每条命令里的 `dsh-playground` 换成 `node ../../dist/cli.mjs`（从示例子目录执行）。`pnpm link` 或全局安装后可以直接用 `dsh-playground`。

每个示例的 `stateDir` 默认是配置文件旁的 `.dsh-playground/`，根 `.gitignore` 的 `.dsh-playground/` 规则已经忽略它。
