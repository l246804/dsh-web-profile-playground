<div align="center">

  <h1>dsh-web-profile-playground</h1>

  <p><strong>给每个 DeepSeek Harness 插件一块真正的试炼场。</strong></p>

  <p><a href="./README.md">English</a> · 中文</p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-web-profile-playground"><img src="https://img.shields.io/npm/v/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="npm version" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/dsh-%3E%3D0.4.0--alpha.1-1f6feb?style=flat-square" alt="dsh >=0.4.0-alpha.1" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/l246804/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="license" /></a>
  </p>

  <p>
    <a href="#quick-start">快速开始</a> ·
    <a href="#configuration-reference">配置参考</a> ·
    <a href="#examples">示例</a> ·
    <a href="#verifying-agent-and-ai-use">验证 agent 与 AI 使用</a> ·
    <a href="#development">开发</a>
  </p>

</div>

---

**dsh-web-profile-playground** 是面向 DeepSeek Harness 插件作者的非官方 Web Profile 演练场。它准备隔离的 DSH `web` profile worker，用 target 和可选的 scenario 播种，再把 URL 交回来。它不做判定。它把 URL、预置文件和会话证据交给你或验证 agent。

<a id="why-it-exists"></a>

## 为什么需要它

手写的 HTML 选择器和 mock 页面迟早会和真实产品对不上。布局会变，类名会改，流程会变多。这个演练场不做仿制品：它运行真实的 DSH `web` profile，把 URL、预置文件和会话证据交给你或验证 agent。

<a id="what-you-get"></a>

## 你能得到什么

- **真实，不是 mock。** 每个 worker 都从与宿主 `dsh --version` 绑定的镜像运行真实的 DSH `web` profile。
- **写场景，不写脚本。** 用自然语言步骤和评分标准（rubric）描述要检查的内容。
- **你或验证 agent 亲自上手。** 拿到 URL，直接操作真实页面。
- **证据留在盘上。** 会话文件和 worker home 运行结束后还在；`--reset` 会归档它们。

<a id="quick-start"></a>

## 快速开始

前置条件：Node 版本满足本包 `package.json` 的 `engines.node`（与 DSH 官方要求一致，`dsh-playground doctor` 会自动检查），`PATH` 上有 `dsh`（`dsh --version`），还有 Docker、podman 或 nerdctl。

从源码仓库开始：

```sh
vp install
vp run build
node dist/cli.mjs doctor
node dist/cli.mjs image build
```

用 `npm install -g dsh-web-profile-playground` 安装发布包，得到 `dsh-playground` 命令。在源码仓库里，链接或安装之前可以用 `node dist/cli.mjs` 代替它。

最小 `playground.config.ts`：

```ts
import { defineConfig } from "dsh-web-profile-playground";

export default defineConfig({
  runtime: { containerCommand: ["docker"] },
  targets: {
    dev: {
      workspace: { files: { "README.md": "# Hello\n" } },
      env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" },
    },
  },
  scenarios: ["./scenarios/*.ts"],
});
```

最小 `scenarios/hello.ts`：

```ts
import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "hello",
  steps: [
    { text: "Open the Web UI at the returned URL.", screenshot: "after" },
    { text: "Confirm the default workspace has README.md." },
  ],
  rubric: "Pass when the page opens and README.md shows its seeded text.",
  targets: ["dev"],
});
```

常用命令序列：

```sh
dsh-playground doctor
dsh-playground image build
dsh-playground list --json
dsh-playground prepare --target dev --scenario hello --json
dsh-playground stop --target dev --scenario hello
```

`--target` 必填。不传 `--scenario` 时，`prepare` 是手动预览：它应用 target 的全部 seed，返回 URL，没有 scenario，也没有截图要求。`--port <port>` 固定 loopback 端口，不传时 CLI 自动找空闲端口。`--config <path>` 指向另一个配置文件。`--reset` 重建已有 worker：先停旧容器，把旧 worker 目录移到 `<stateDir>/archive/<key>-<timestamp>/`（返回值带 `archiveDir`），不删除。`stop --all` 停所有 worker；`stop` 幂等并保留文件。

每个命令都接受 `--json`，向 stdout 写一行 JSON：

| 结果 | 信封 | 退出码 |
| --- | --- | --- |
| 成功 | `{ "ok": true, "command": "...", "data": { ... } }` | 0 |
| 用法或配置错误 | `{ "ok": false, "command": "...", "error": { "code": "USAGE" 或 "CONFIG", "message": "..." } }` | 1 |
| 环境或启动失败（`ENVIRONMENT`、`START_FAILED`） | 同样的失败信封，命令有数据时带 `data` | 2 |

`doctor --json` 返回 `data.checks` 和 `data.skillPath`；检查失败时退出码 2，`ok: false`，带同样的 `data`。`list --json` 返回 `data.scenarios`、`data.workers` 和 `data.skillPath`。`prepare --json` 返回 `data.key`、`url`、`workspace`、`documents`、`dshHome`、`home`、`profileHome`、`stateFile`、`scenarioFile`、`skillPath` 和 `warnings`，重置后还带 `archiveDir`。`warnings` 会列出非致命的 DSH 启动告警（例如某个插件激活失败），这类错误不会阻止页面打开。

API key：在宿主环境变量里设 `DEEPSEEK_API_KEY`，再把 target 的 `env` 设为 `{ "DEEPSEEK_API_KEY": "${DEEPSEEK_API_KEY}" }`。CLI 在启动前从宿主环境解析 `${VAR}`，没设会报错。也可以把 `DEEPSEEK_API_KEY=...` 写进 `dshHome.files[".env"]`（即 `$DSH_HOME/.env`），DSH 的 credential fallback 会读它。不要在 `.env` 里写 `DSH_HOME` 这类 bootstrap 变量。

<a id="configuration-reference"></a>

## 配置参考

`playground.config.ts` 导出用 `defineConfig()` 约束类型的配置对象。顶层字段是 strict 的：

| 字段 | 形状 | 说明 |
| --- | --- | --- |
| `runtime` | `{ containerCommand: string[]; stateDir?: string; networkMode?: "bridge" \| "host" }` | `containerCommand` 必填，例如 `["docker"]` 或 `["podman"]`。`stateDir` 默认 `.dsh-playground`，相对配置文件目录解析。`networkMode` 默认 `bridge`。 |
| `targets` | `Record<string, Target>` | 必填。key 就是 `--target` 的值。 |
| `scenarios` | `string[]` | 相对配置文件目录的 glob，用 `tinyglobby`（Vite 同款的 glob 引擎）解析。支持 `**`、`{ts,tsx}` 花括号和 `!pattern` 排除，默认 `[]`，例如 `["./scenarios/**/*.ts", "!./scenarios/draft-*.ts"]`。 |

`Target` 就是 Seed 块本身。`Scenario` 是 `{ id, steps, rubric, targets? }` 加上同一组可选 Seed 字段。所有 Seed 字段都可选：

| Seed 字段 | 形状 | 写到哪里 |
| --- | --- | --- |
| `profile.packages` | `string[]` | 相对配置文件的 tarball 路径。core 把副本放进 `<dshHome>/.playground-packages/`，再在 worker 镜像的一次性容器里执行 `dsh plugin --profile web add`，确保容器内 pnpm store 和 tarball 路径持续有效。 |
| `profile.patch` | patch 行 | 写进 profile 的 `cordis.patch.yml`（`<profileHome>/cordis.patch.yml`），设置页读的也是这一层。DSH loader patch 行，按 `id` 覆盖或 `{ insert: [...] }`。 |
| `workspace.files` / `assets` | `Record<string, string>` / `Record<string, string \| { source; readonly? }>` | 写入 worker 默认 workspace（`workspace`，容器内 `/dsh/documents/deepseek-harness/default-workspace`）。 |
| `dshHome.files` / `assets` | 同上 | 写入 `DSH_HOME`（`dshHome`，容器内 `/dsh/dsh-home`）：`.env`、`$DSH_HOME/AGENTS.md` 全局指令、插件私有设置 JSON。 |
| `home.files` / `assets` | 同上 | 写入操作系统家目录（`home`，容器内 `HOME`=`/dsh/home`，即 `~`）：`.bashrc`、`.profile`、`~/.agents/skills`。 |
| `profileHome.files` / `assets` | 同上 | 写入 web profile 目录（`profileHome`，容器内 `/dsh/dsh-home/profiles/web`）。保留文件 `cordis.patch.yml` 和 `package.json` 请分别用 `profile.patch` 和 `profile.packages`。 |
| `env` | `Record<string, string>` | worker 容器的环境变量。`"${VAR}"` 值从宿主环境解析。 |
| `mounts` | `Array<{ source; target; readonly? }>` | 额外只读挂载。`source` 相对配置文件。`target` 是 `/dsh` 下的新顶层路径，例如 `/dsh/team-skills`。 |

四个根目录的 `files` 都是“相对路径 → 文本内容”，`assets` 都是“相对路径 → 源文件路径（或 `{ source, readonly? }`）”，源路径相对配置文件目录解析。`assets` 一律落在它所在的外层根目录里，因此没有 `root` 字段。

合并规则：先应用 target 的 seed，再应用 scenario 的 seed。`packages` 拼接并去重。`patch` 中带相同 `id` 的行由 scenario 覆盖 target，不带 `id` 的行（如 `insert` 列表）按顺序追加。两边同时声明同一个文件目标路径（任一目录的 `files`/`assets`）、同一个 `env` key 或同一个挂载目标路径时直接报错，不静默覆盖。

所有配置对象都是 strict schema。拼错的字段（用 `package` 代替 `packages`，或顶层 `screenshot`）会报错并指出字段路径。`screenshot` 只能写在 `steps[i].screenshot`，取 `"before"`、`"after"` 或 `"both"`。

### 辅助函数（`defineConfig`、`defineScenario`）

两者都从 `dsh-web-profile-playground` 导出，在运行时都是原样返回输入对象的恒等函数，作用是给编辑器提供字段和枚举值（如 `screenshot`）自动补全和编译期拼写检查。

如果你的配置不解析包名，直接 `export default { ... }` 不写辅助函数也可以，`defineConfig` / `defineScenario` 只增加类型和编辑器提示。

在本源码仓库里（先执行过 `vp run build`），示例目录下的文件可以直接写 `from "dsh-web-profile-playground"`（Node 的包名自引用机制，不需要 `npm install`）；包发布或被 `link` 后，你自己的项目也按普通包名导入即可。

<a id="examples"></a>

## 示例

[examples/README.md](./examples/README.md) 索引四个完整可运行的项目。每个目录都可以直接进去用 CLI 运行：

- [01-manual-preview](./examples/01-manual-preview/README.md)：无 scenario 的手动预览；`clean` 和 `seeded` 两个 target；workspace 文件、asset 和 profile patch。
- [02-scenario-basics](./examples/02-scenario-basics/README.md)：两个自然语言场景，带 rubric、workspace 种子、截图标记，以及模型 key 的两种配法。
- [03-plugin-sandbox](./examples/03-plugin-sandbox/README.md)：一个真实的最小 DSH 插件 tarball，`baseline` 与 `withPlugin` 两个 target，页面里运行中安装插件。
- [04-custom-profile](./examples/04-custom-profile/README.md)：不改 core 的深度自定义组合。自研工具插件 tarball、团队 skill 只读挂载、自定义 `agent-preset` 人设与默认 preset、`dshHome.files` 和 `profileHome.files`，以及读取会话日志的插件侧报告脚本。

<a id="how-it-works"></a>

## 如何工作

1. `dsh-playground doctor` 检查 Node、containerCommand、`dsh --version`、镜像版本和镜像里的 pnpm。
2. `dsh-playground image build` 构建 `dsh-playground:<host-dsh-version>-<arch>`。
3. 写 `playground.config.ts` 和 `scenarios/` 下的可选 scenario 文件。
4. `dsh-playground prepare --target <name> [--scenario <id>] --json` 合并 seed 并启动一个 worker。它会等日志里的 URL 能通过 HTTP 访问，最长 120 秒。
5. 有 `scenarioFile` 就读它。按步骤操作 `url`，同时收集截图和 `dshHome` 下的会话日志，对照 `rubric` 判定。结束后运行 `dsh-playground stop`。

<a id="verifying-agent-and-ai-use"></a>

## 验证 agent 与 AI 使用

包里附带一份 skill：`skills/dsh-web-profile-playground/SKILL.md`。`dsh-playground doctor --json` 和 `dsh-playground list --json` 把它的绝对路径放在 `data.skillPath` 里。`prepare --json` 同时返回 `skillPath` 和绝对的 `scenarioFile`。

skill 里说明了如何按步骤操作页面、截完整截图，并通过 worker 自带的会话查询接口读取已记录的会话事件（与 DSH 底层把会话存在磁盘上的格式无关）。`rubric` 只给验证 agent 看，绝不发给被测会话。

要让 AI agent 从你自己的项目里找到这份 skill，在它的 `AGENTS.md` 加一条简短指引：

```md
Before a DSH web profile check, read the dsh-web-profile-playground skill.
Run `dsh-playground doctor --json` and read `data.skillPath`.
```

<a id="image-containers-and-network"></a>

## 镜像、容器与网络

worker 镜像的 tag 由宿主的 `dsh --version` 和 CPU 架构决定。里面有宿主版本的 DSH、全局安装的 pnpm（在只读容器里也能直接运行，不需要 corepack 下载）、git 和 ca-certificates。所以可以在运行中的页面里安装或卸载插件。

容器只看到这些路径根：`/dsh/dsh-home`（`DSH_HOME`）、`/dsh/home`（`HOME`，操作系统家目录）、`/dsh/documents`（默认 workspace 的父目录）、`/dsh/tmp`、`/dsh/runtime`，还有额外的 `mounts`。`/dsh/documents` 可写，默认 workspace 在 `/dsh/documents/deepseek-harness/default-workspace`。仓库、宿主 home 和别的 worker 都不挂。除了这些挂载和 `/tmp`，根文件系统是只读的。

状态在 `stateDir/<key>/`：`state.json`、`web.log`、`dsh-home/`（`dshHome`）、`home/`（`home`）、`dsh-home/profiles/web/`（`profileHome`）、`documents/deepseek-harness/default-workspace/`、`tmp/`、`xdg-runtime/`。`--reset` 把旧目录移到 `stateDir/archive/<key>-<timestamp>-<pid>/`。

网络：默认 `networkMode: "bridge"` 时，容器里的 `127.0.0.1` 和 `localhost` 指容器自己。宿主机端口上的模型网关，比如 `http://127.0.0.1:8317/v1`，要在 `profile.patch` 的 `baseURL` 写 `http://host.docker.internal:8317/v1`。bridge 模式下 CLI 会加 `--add-host host.docker.internal:host-gateway`。`networkMode: "host"` 时 `127.0.0.1` 可以直接用。CLI 不会改写你的 patch 字符串。

<a id="development"></a>

## 开发

```sh
vp install   # 拉取后先执行
vp check
vp test
vp run build
```

实现结构见 [docs/architecture.md](./docs/architecture.md)，设计见 [docs/design/playground-architecture.zh.md](./docs/design/playground-architecture.zh.md)。

> [!NOTE]
> 这是一个非官方社区项目，与 DeepSeek 没有关联。仓库处于 v0 早期开发阶段。
