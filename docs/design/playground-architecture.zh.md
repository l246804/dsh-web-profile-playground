# Web profile playground 架构重设

状态：当前设计（2026-12-29 修订）。以本文为主；上一轮的方向稿已过时，只作历史记录。

![Web profile playground 架构图](./assets/playground-architecture.png)

注：图内的目录名是旧稿示意，以文字契约为准；workspace 位于
`documents/deepseek-harness/default-workspace`。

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
2. 场景格式。`Scenario` 有 `id`、`steps`、`rubric`、`targets`，以及和 `Target` 相同的
   seed 字段 `profile`、`workspace`、`dshHome`、`home`、`profileHome`、`env`、`mounts`。`screenshot` 只写在
   `steps[i].screenshot`。
3. 种子。`Target` 和 `Scenario` 共享同一组可选 seed 字段：`profile.packages` 的
   tarball 安装、`profile.patch` 的 loader patch 行、`workspace.files`/`workspace.assets`
   以及四个根目录各自的 `files`/`assets` 文件复制、`env` 环境变量、`mounts` 只读挂载。
4. 事实交付。URL、`dshHome`、`home`、`profileHome` 和 workspace/documents 路径、`scenarioFile`、
   `skillPath`、`warnings`。只打印，不解析。
5. 一份随包 skill：怎么用 CLI、怎么做完整截图、怎么做截图 + 会话日志双观察判定。不定义报告，不定义分析，core 本身不做判定。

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
| 装插件（被测或第三方） | 校验并安装 tarball 到 web profile | `targets.withPlugin.profile.packages: ["./vendor/my-plugin-0.1.0.tgz"]` |
| web profile 初始配置 | 用户 patch 写 profile 的 `cordis.patch.yml`；core 的隔离基线写 home 层 | `profile.patch` 自己写 |
| 场景 | `id`、`steps`、`rubric`、`targets` 和共享 seed 字段的字段和校验 | `scenarios/*.ts` 自己写 |
| 多方案对比 | 定义 `target` 和 `--target` | 自己设 `baseline`、`withPlugin` |
| 文件资料 | `workspace`、`dshHome`、`home`、`profileHome` 四个根目录各自的 `files`/`assets` | 列自己的文件 |
| 环境变量 | `env`，`"${VAR}"` 从宿主环境解析 | 填 `DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}"` 等 |
| 额外只读挂载 | `mounts`，目标在 `/dsh` 下的新顶层路径 | 例如 `/dsh/team-skills` |
| 判定、分析、报告 | 无，不提供 | 插件侧自己的脚本、模板、skill；core 不定义 report.json，也没有 report 命令 |
| 缺口、覆盖、覆盖率 | 无，不提供 | 自己的脚本、文档、CI |
| 插件私有 JSON 设置、团队自定义 preset、共享 skill 目录 | 无 | `dshHome.files`、`profile.patch`、`mounts` 表达 |
| 浏览器操作 | 无 | 验证 agent 自己的浏览器工具加随包 skill |

一句话记法：core 拥有机制，插件作者拥有策略。core 里不能出现插件名、场景分类、缺口编号。

`Target` 就是一组 seed 字段：`profile`、`workspace`、`dshHome`、`home`、`profileHome`、`env`、`mounts` 全部可选。
`Scenario` 在 `id`、`steps`、`rubric`、`targets` 之外平铺同一组字段。模型和 provider
不单独设 block，它就是 `profile.patch` 里的 `agent-default-model` 和 `llm-*` 行。

合并规则：target 的 seed 先应用，scenario 的 seed 后应用。`packages` 拼接去重；`patch`
里同 `id` 的行由 scenario 覆盖 target，不带 `id` 的行（如 `insert`）追加；
四个根目录的 `files`/`assets`（同一目标路径）或 `env` 两边声明同一个 key 直接报错，不静默
覆盖。所有配置对象是 strict schema：多写或拼错的字段（`package` 少 `s`）报错并指出字段
路径。`screenshot` 只能写在 `steps[i].screenshot`，取 `"before"`、`"after"` 或 `"both"`。

## 两条使用路径

- 手动预览：`dsh-playground prepare --target t`，不传 `--scenario`。`--target` 必填。core 按
  target 的全部 seed 起一个 worker，包括 workspace/home 文件、packages、patch、env、mounts，
  打印 URL、home、workspace、documents。没有 scenario，没有截图要求，没有判定。人自己打开
  浏览器用。
- 场景模式：`dsh-playground prepare --target t --scenario s`。core 在起 worker 的同时读
  scenario 的 `steps`、`rubric` 和 `steps[i].screenshot` 标记，交给验证 agent。到这里
  core 的职责结束。`scenario.targets` 若声明了列表，所选 target 必须在其中。`prepare --json`
  的 data 里给 `scenarioFile` 路径，验证 agent 自己读。

报告、分析、评分都是插件侧的事。core 没有 `report` 命令，也没有 `report.json` schema。
插件要的话，自己写脚本读 CLI 的 `--json` 和 worker 文件，或写自己的 skill。不需要就永远不碰。

## 环境约定

和旧版仓库内 playground 约定相比：

- 不再有 `REPOSITORY_ROOT` 和固定的 `playground/` 目录。配置文件可以叫
  `playground.config.ts`，放在项目里任意位置；所有相对路径相对配置文件所在目录。
- 不再有 `variant` 和 `environment`，统一成一个 `target`；`--target` 必填。
- 目录统一放在 `runtime.stateDir`（默认 `.dsh-playground`）下的 `<key>/`：`state.json`、
  `web.log`、`dsh-home/`（`DSH_HOME`）、`home/`（OS `HOME`，`~`）、`dsh-home/profiles/web/`
  （`profileHome`）、`documents/deepseek-harness/default-workspace/`、`tmp/`、`xdg-runtime/`。
  `state.json` 就含 URL。`key` 是 `配置文件绝对路径 + targetId + (scenarioId ?? "preview")`
  的 sha256 前 12 位。`prepare --reset` 先把旧目录移到
  `<stateDir>/archive/<key>-<timestamp>-<pid>/` 再重建，不删证据。
- 容器里固定的五个挂载根是 `/dsh/dsh-home`（`DSH_HOME`）、`/dsh/home`（`HOME`）、`/dsh/documents`、`/dsh/tmp`、`/dsh/runtime`；宿主挂
  整个 `/dsh/documents`，默认 workspace 在 `documents/deepseek-harness/default-workspace`
  （容器里是 `/dsh/documents/deepseek-harness/default-workspace`）。`mounts` 可以在 `/dsh`
  下新增不重叠的顶层路径，默认只读。仓库根、宿主 home、scenario/rubric 源文件、别的 worker
  目录永远不挂。需要预置的资料用四个根目录各自的 `assets` 复制，或者 `mounts`
  挂只读目录。
- 旧的插件包开关、只读资源挂载、插件私有设置文件写入都不是 core 专用概念；它们分别由
  `profile.packages`、`mounts` 加 `profile.patch` 的
  `@deepseek-ai/dsh-skill-filesystem` 行、`dshHome.files`（例如 `.env` 或任意插件自己的 `settings.json`）
  表达。
- 从旧的 `variant` 迁移：`adapted` 就是装了被测插件 tarball 的 target，`native` 是空 target。

## patch 分层与镜像

用户 `profile.patch` 的行写进 profile 的 `cordis.patch.yml`
（`$DSH_HOME/profiles/web/cordis.patch.yml`），设置页读的是这一层，所以设置页上的模型路由
和 `profile.patch` 一致。core 在 home 层（`$DSH_HOME/cordis.patch.yml`）自动加隔离基线：
`hmr`、`client-hmr` 关掉，`workspace-controller.documentsDirectory` 设为 `/dsh/documents`。
用户 patch 里写同名 id 时用户配置优先，并把该基线行从 home 层去掉。

worker 镜像 `dsh-playground:<host-dsh-version>-<arch>` 内含 DSH、pnpm（corepack 预装缓存，
只读容器里也能跑）、git 和 ca-certificates。所以运行中的页面可以安装或卸载插件。

网络：默认 `runtime.networkMode: "bridge"` 时，容器里的 `127.0.0.1` 指容器自己。宿主机
端口的模型网关要写 `http://host.docker.internal:<port>/...`；bridge 模式 CLI 已加
`--add-host host.docker.internal:host-gateway`。`networkMode: "host"` 时才可以直接用
`127.0.0.1`。CLI 不改写用户 patch 字符串。

## 依赖全部走 tarball

`profile.packages` 只收 tarball 文件路径（相对配置文件），不收包名和 URL。core 检查文件存在、
记 sha256、把副本放进 `<home>/.playground-packages/`，再在 worker 镜像的一次性容器里执行
`dsh plugin --profile web add` 装进 web profile，使 pnpm store 与 tarball 路径在容器内持续有效。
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
  E --> F["mergeSeeds：workspace/home files、profile.patch、安装 tarball、env、mounts"]
  F --> G["containerCommand 启动，等 URL 不超过 120 秒"]
  G -- 失败 --> H["停已启动容器，state=failed"]
  G -- 成功 --> I["state=running，打印 URL、home、workspace"]
  I --> J{"给了 --scenario?"}
  J -- "否：手动预览" --> K["人自己用浏览器，core 职责到此"]
  J -- "是" --> L["验证 agent 读 steps、rubric、screenshot 标记，自己操作并截图"]
  L --> M["core 职责到此。report、分析、评分由插件侧自己决定"]
  K --> N["dsh-playground stop：停容器，保留文件"]
  M --> N
  N --> O["只有 --reset 才归档旧目录"]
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
    SCN["scenarios/*.ts<br/>steps · rubric · targets · seed"]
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
    WS["documents/deepseek-harness/default-workspace<br/>files / assets"]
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
