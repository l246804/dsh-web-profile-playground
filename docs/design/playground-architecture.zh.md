# Web profile playground 架构重设

状态：讨论稿 v2，2026-12-26。以本文为主；上一轮的方向稿已过时，只作历史记录。

![Web profile playground 架构图](./assets/playground-architecture.png)

## 一句话

core 只提供让任何一个 Web profile 场景能重复跑起来的机械；测什么、装什么、怎么比，
全部由插件作者在配置文件里声明。

`playground` 只指这个 CLI 包和文档，不指某一个 worker，也不指 worker 里的 DSH 页面。
单个隔离实例叫 worker。它不做判定，也不自称 DSH 插件。

## 它不是什么

- 不是 DSH 插件
- 不是测试框架或评分器，不定义 verdict，不出成绩
- 不是 mock，跑的是真实 DSH Web profile
- 不是浏览器 driver
- 不是 CI 门禁，按需手动跑

## 减法：core 只保留五件事

1. Worker 的隔离和生命周期。`runtime.containerCommand` 决定用哪个 Docker 兼容 CLI；
   worker 的目录、`state.json`、锁、prepare/stop/list 归 core。
2. 场景格式。`Scenario` 只有 `id`、`steps`、`rubric`、`workspace`、`targets`、
   `screenshot` 这些字段和它们的校验。
3. 种子。`profile.packages` 的 tarball 安装、`profile.patch` 的 loader patch 行、
   `workspace.files`/`workspace.assets` 的文件复制。
4. 事实交付。URL、worker home 和 workspace 路径、session 文件路径。只打印，不解析。
5. 一份随包 skill：怎么用 CLI，怎么做完整截图。不定义报告，不定义分析，不做判定。

这五件事之外，core 只有两条通用管道：c12 读 `playground.config.ts` 并做 schema 校验；
命令面是 `doctor`、`image build`、`list`、`prepare`、`stop`。`doctor` 只报告，不是必经步，
`prepare` 自己也会做必要的前置检查。

场景的 step 是 `{ text: string; screenshot?: "before" | "after" | "both" }`。`screenshot`
是给验证 agent 的完整截图要求，缺省不截。完整截图要先展开 `scrollHeight > clientHeight`
的滚动区，再截整页，再恢复样式；这条写在随包 skill 里。

## 核心提供什么，插件侧自己配什么

| 能力 | 核心基础 | 插件侧配置 |
| --- | --- | --- |
| 运行容器 | 读 `runtime.containerCommand`，生成 argv，启动、停止、读端口 | 填 `["docker"]`、`["podman"]` 或 `["nerdctl", ...]` |
| 装插件（被测或第三方） | 校验并安装 tarball 到 web profile | `targets.withPlugin.profile.packages: ["./dist/my-plugin.tgz"]` |
| web profile 初始配置 | 原样写 `cordis.patch.yml` loader patch 行 | `profile.patch` 自己写 |
| 场景 | `id`、`steps`、`rubric`、`screenshot`、`targets` 的字段和校验 | `scenarios/*.ts` 自己写 |
| 多方案对比 | 定义 `target` 和 `--target` | 自己设 `baseline`、`withPlugin` |
| 文件资料 | `workspace.files`、`workspace.assets` 的复制机制 | 列自己的文件 |
| 判定、分析、报告 | 无，不提供 | 插件侧自己的脚本、模板、skill；core 不定义 report.json，也没有 report 命令 |
| 缺口、覆盖、覆盖率 | 无，不提供 | 自己的脚本、文档、CI |
| pstack settings、角色文件、native 树 | 无 | `profile.patch`、`workspace.assets`、`targets` 表达 |
| 浏览器操作 | 无 | 验证 agent 自己的浏览器工具加随包 skill |

一句话记法：core 拥有机制，插件作者拥有策略。core 里不能出现插件名、场景分类、缺口编号。

target 的形状只有 `profile.packages` 和 `profile.patch`。模型和 provider 不单独设 block，
它就是 `profile.patch` 里的 `agent-default-model` 和 `llm-*` 行。

## 两条使用路径

- 手动预览：`dsh-playground prepare --target t`，不传 `--scenario`。core 只按 target 的 seed
  起一个 worker，打印 URL、home、workspace。没有 scenario，没有截图要求，没有判定。人自己
  打开浏览器用。
- 场景模式：`dsh-playground prepare --scenario s --target t`。core 在起 worker 的同时读
  scenario 的 `steps`、`rubric`、`screenshot` 标记，交给验证 agent。到这里 core 的职责结束。
  `prepare --json` 的 data 里给 `scenarioFile` 路径，验证 agent 自己读。

报告、分析、评分都是插件侧的事。core 没有 `report` 命令，也没有 `report.json` schema。
插件要的话，自己写脚本读 CLI 的 `--json` 和 worker 文件，或写自己的 skill。不需要就永远不碰。

## 环境约定 v2

和 dsh-pstack 旧约定相比：

- 不再有 `REPOSITORY_ROOT` 和固定的 `playground/` 目录。配置文件可以叫
  `playground.config.ts`，放在项目里任意位置；所有相对路径相对配置文件所在目录。
- 不再有 `variant` 和 `environment`，统一成一个 `target`；`--target` 必填。
- 目录统一放在 `runtime.stateDir`（默认 `.dsh-playground`）下的 `<key>/`：`state.json`、
  `web.log`、`home/`、`workspace/`、`tmp/`、`xdg-runtime/`。`state.json` 就含 URL。
  `key` 是 `配置文件绝对路径 + targetId + (scenarioId ?? "preview")` 的 sha256 前 12 位。
- 容器里只认固定路径：`/dsh/home`、`/dsh/documents/deepseek-harness/default-workspace`、
  `/dsh/tmp`、`/dsh/runtime`。宿主只挂这四处；仓库根、宿主 home、scenario/rubric 源文件、
  别的 worker 目录永远不挂。需要预置的资料用 `workspace.assets` 复制进 workspace。
- 旧 `enabledPluginPackages`、`native` 挂载、`writePstackSettings`、`writeRoleFile` 都不是
  core 概念；它们分别由 target 的 tarball 列表、`profile.patch` 行和 workspace 文件复制表达。
- 从旧的 `variant` 迁移：`adapted` 就是装了被测插件 tarball 的 target，`native` 是空 target。

## 依赖全部走 tarball

`profile.packages` 只收 tarball 文件路径（相对配置文件），不收包名和 URL。core 检查文件存在、
记 sha256、把 tarball 交 `dsh plugin --profile web add` 装进 worker 的 web profile。
被测插件和第三方插件走同一条路径。tarball 必须自包含；插件依赖要么打进 bundle，
要么把依赖的 tarball 也列进来。worker 运行时不访问 npm registry。
DSH 本身不打 tarball，它在按 `DSH_VERSION` 钉死的 worker 镜像里。

## 图一：端到端流程

```mermaid
flowchart TD
  A["dsh-playground doctor（可选） / image build"] -.-> B["prepare --target t，可选 --scenario s"]
  B --> B2["取 worker 锁"]
  B2 --> C{"已有 worker 记录?"}
  C -- "是" --> D["报错，加 --reset 才重建"]
  C -- "否" --> E["state=preparing"]
  E --> F["seed：workspace files、profile.patch、安装 tarball"]
  F --> G["containerCommand 启动，等 URL 不超过 120 秒"]
  G -- 失败 --> H["停已启动容器，state=failed"]
  G -- 成功 --> I["state=running，打印 URL、home、workspace"]
  I --> J{"给了 --scenario?"}
  J -- "否：手动预览" --> K["人自己用浏览器，core 职责到此"]
  J -- "是" --> L["验证 agent 读 steps、rubric、screenshot 标记，自己操作并截图"]
  L --> M["core 职责到此。report、分析、评分由插件侧自己决定"]
  K --> N["dsh-playground stop：停容器，保留文件"]
  M --> N
  N --> O["只有 --reset 才删文件"]
```

状态机：

```mermaid
stateDiagram-v2
  [*] --> preparing
  preparing --> running: URL ready
  preparing --> failed: error
  running --> stopped: stop
  failed --> stopped: stop
  preparing --> stopped: stop
  failed --> preparing: prepare --reset
  stopped --> preparing: prepare --reset
  running --> preparing: prepare --reset
```

`prepare` 先拿 per-worker 锁再看已有记录。任何状态都能 `stop`；被中断留下的 `preparing`
只由 `--reset` 回收。

## 图二：分层设计图

```mermaid
flowchart TB
  subgraph HOST["插件作者的仓库"]
    CFG["playground.config.ts<br/>runtime · targets"]
    SCN["scenarios/*.ts<br/>steps · rubric · screenshot"]
    TGZ["*.tgz<br/>被测插件和第三方插件"]
  end

  subgraph CORE["dsh-playground CLI（core，只有机制）"]
    CMD["doctor · image build · list · prepare · stop"]
    CONF["config：c12 -> schema -> ResolvedPlaygroundConfig"]
    SC["scenario：读 Scenario"]
    WK["worker：state、锁、seed、stage"]
    CT["container command：spec -> argv"]
  end

  subgraph ONE["一个 worker（隔离）"]
    HOME["/dsh/home<br/>profile patch + 已装 tarball"]
    WS["workspace<br/>files / assets"]
    WEB["DSH web<br/>127.0.0.1:port"]
  end

  AGENT["验证 agent<br/>自己的浏览器工具 + 随包 skill"]
  EXT["插件侧可选<br/>report · 分析 · 评分"]

  CFG --> CONF
  SCN --> SC
  TGZ --> WK
  CMD --> CONF
  CMD --> WK
  CONF --> WK
  SC --> WK
  WK --> CT
  CT --> WEB
  WK --> HOME
  WK --> WS
  WS --> WEB
  HOME --> WEB
  WEB --> AGENT
  AGENT -.-> EXT
```

图里的箭头只走三个方向：配置进 core，core 造 worker，验证 agent 读 worker。report、分析、
评分是插件侧可选，core 不认识它们，也不认识浏览器和任何插件。
