---
name: dsh-web-profile-playground
description: 运行隔离的 DeepSeek Harness web profile 工作实例并在 DSH Web 中验证插件。用于在临时工作实例里验证插件界面、按用户定义的 rubric 运行场景，或启动目标的手动预览。
---

# dsh-web-profile-playground

<p><a href="./SKILL.md">English</a> · 中文</p>

本手册在隔离的 Docker 容器里运行 DeepSeek Harness（`dsh`）的 `web` profile，供你验证插件而不影响宿主机上安装的 DSH 环境。每个工作实例都在独立容器中运行，拥有各自的家目录、工作区和网址。

下文统一用 `dsh-wpp`，它是 `dsh-web-profile-playground` 命令的短别名，两个名字运行同一个 CLI。请在安装了 `dsh-web-profile-playground` 的项目里通过项目的包运行器执行，例如 `pnpm exec dsh-wpp ...`。

核心概念：

- **目标（Target）**：列在 `targets` 字段下（位于 `playground.config.*`）的命名初始配置，例如插件包（`profile.packages`）、`patch` 行（`profile.patch`）、初始文件和环境变量。
- **场景（Scenario）**：一项命名的检查（包含 `id`、`steps`、`rubric` 以及可选的 `targets` 和种子配置字段），定义在配置文件 `scenarios` 匹配到的文件里。`steps` 是顺序执行的步骤，`rubric` 是判定通过的标准。
- **工作实例（Worker）**：一个正在运行的隔离实例，由配置文件、`target` 和 `scenario` 共同确定。同一目标不带场景的运行与它的场景运行是不同的工作实例。

## 选择使用模式

启动工作实例前，先把用户的请求归入以下三种模式之一。

| 模式 | 适用情况 | 启动前做什么 |
| --- | --- | --- |
| 临时界面验证 | 由你打开一个工作实例并直接在页面里操作，验证插件界面行为，不跑预设场景。 | 读取配置文件找到其中的 `targets` 键。使用其中已有的目标，或者在修改配置前先与用户确认用哪个目标、要加什么初始状态。 |
| 场景运行 | 按用户定义的 `steps` 和 `rubric` 运行一项或多项场景。 | 确认场景 `id` 在配置里存在并查看该场景的 `targets` 列表。当列表有值时，只在这些目标上运行该场景。 |
| 手动预览 | 用户想要一个网址自己操作界面，不需要场景判定。 | 确认目标名称在配置的 `targets` 中。启动工作实例后把 `data.url` 交给用户，等用户通知你何时停止。 |

如果没有配置文件，或者 `targets` 为空，先问清用户想要哪个目标，征得同意后再新建或修改配置。需要在工作实例里发送模型消息时，目标要求的模型凭据必须已经备好，例如宿主环境变量里的 `DEEPSEEK_API_KEY` 或配置文件旁边的 `.env` 文件。不发送模型消息的纯界面检查不需要模型凭据。

## 工作流程

1. **检查目标与环境。** 读取配置文件（由用户提供，或当前目录下的 `playground.config.*`），确认你要用的目标名称在其中的 `targets` 里。运行 `dsh-wpp doctor --json`，配置文件在别处时加上 `--config <path>`。如果 `doctor` 只在 `image` 检查项上失败，原因是工作实例镜像缺失或镜像内 DSH 版本与宿主不一致，先运行 `dsh-wpp image build --json` 构建镜像，再运行一次 `dsh-wpp doctor --json`。
   完成条件：目标名称在 `targets` 中存在，且 `doctor` 退出码为 0 并返回 `ok: true`，`data.checks` 中每一项都为 `ok: true`。如果 `doctor` 仍然失败，把 `error.message` 和 `data.checks` 里失败的项报告给用户，先与用户一起解决报错再启动工作实例。

2. **启动工作实例。** 按所选模式运行 `prepare`：
   - 场景运行：`dsh-wpp prepare --target <name> --scenario <id> --json`
   - 临时界面验证或手动预览：`dsh-wpp prepare --target <name> --json`

   解析标准输出上的单行 JSON，记下 `data.key`、`data.url`、`data.stateFile` 和 `data.scenarioFile`。如果 `prepare` 报错说工作实例已经存在，先从正在运行的实例收集证据或询问用户。然后在同一条 `prepare` 命令上加 `--reset` 重新运行，把旧实例目录归档。
   完成条件：`prepare` 退出码为 0 并返回 `ok: true`，且 `data.url` 能收到 HTTP 响应。读取 `data.warnings` 检查插件激活失败或配置报错。警告收集是尽力而为的，列表为空时 `profile.patch` 是否全部生效仍需在页面或会话里验证。先修复报告的问题并用 `--reset` 重建，再验证行为。

3. **操作页面。** 在浏览器工具里打开 `data.url`，其中带有访问令牌，并给这个工作实例使用独立的浏览器会话或上下文。如果是场景运行，读取 `steps` 和 `rubric`，它们来自 `data.scenarioFile`，再按顺序执行 `steps`：当某一步要求向被测智能体发消息时，只把 `steps[i].text` 发给被测会话，纯界面步骤在页面里操作。把 `rubric` 只保留在你自己的上下文里，避免被测模型提前得知通过标准。如果弹出了提问卡片而 `steps` 没有指定怎么回答，选择推荐项或第一项，并记下你的回答。如果是临时界面验证，执行你与用户商定的检查项。如果是手动预览，把 `data.url` 交给用户，只在用户要求时操作页面。截图按[完整截图](#完整截图)的方法完成，保存到宿主机的 `dirname(data.stateFile)` 下，例如挂载工作区之外的 `<stateDir>/<key>/screenshots/`。某一步启动的异步任务跑完之后，再截最终截图。
   完成条件：所有要求的页面操作都已执行完毕，每张要求的截图都已保存到磁盘且文件非空。

4. **收集证据并汇报。** 场景运行在停止工作实例之前先按[会话证据](#会话证据)收集证据，再按[证据判定](#证据判定)逐项判定 `rubric`。如果 `steps` 或用户要求针对运行中的实例执行脚本，例如汇总脚本，趁实例还在运行时执行它。临时界面验证完成后，汇报你检查了什么、实际发生了什么，以及支撑结论的截图或会话事实。手动预览则把 `data.url` 交给用户，只在被要求时停止。
   完成条件：场景里的每一项 `rubric` 都有结论和证据出处，或者临时检查与预览的结果已经交给用户。每一张截图都由你亲自看过。

5. **停止工作实例。** 先关闭你的浏览器会话，再停止工作实例：
   - 场景工作实例：`dsh-wpp stop --target <name> --scenario <id>`
   - 不带场景启动的工作实例：`dsh-wpp stop --target <name>` 只停止该目标下不带场景的那个实例，同一目标下的场景实例会继续运行。
   - `runtime.stateDir` 下记录的全部工作实例：`dsh-wpp stop --all`。共用同一 `stateDir` 的多份配置共享这份列表。

   完成条件：`stop` 退出码为 0，且 `dsh-wpp list --json` 中这些实例均显示 `status: "stopped"`。停止会把磁盘上的文件保留下来供后续查看。

## 取证与判定

### 完整截图

会话页面常在内部面板里滚动，直接截取当前视口可能会截掉前面的轮次。在每个截图节点：

1. 从页面结构快照里找到会话的滚动容器。当更早的轮次被可滚动元素裁掉，即它的 `scrollHeight` 大于 `clientHeight` 时，临时设置内联样式 `height: auto`、`max-height: none` 和 `overflow: visible`，并记下原先的内联样式值。
2. 等待一次页面重绘，然后截取完整页面。
3. 恢复所有你改过的内联样式，亲自查看图片，确认它非空且完整呈现你要截取的会话内容。如果页面没有内部滚动面板，直接截普通完整页面即可。

### 会话证据

在停止工作实例前，从 `data.url` 指向的这个工作实例读取会话证据，全程只做只读查询。DSH 的接口和存储布局会随版本变化，所以现场探查当前版本提供什么。每次查找都限定在 `data.url` 对应的工作实例内，只读这个实例自己的会话。

按下面的顺序逐一尝试证据来源，当前来源覆盖不了下面列出的事实时再换下一个：

1. **使用 `data.url` 页面。** 在会话视图和它的菜单里找历史记录、会话详情、运行诊断或导出功能。在页面里直接阅读会话内容；如果提供导出或下载，把文件保存到 `dirname(data.stateFile)` 下。
2. **观察工作实例自身的 HTTP 流量。** 当页面展示的信息有缺口时，用浏览器工具抓取你在 `data.url` 页面里打开会话列表、历史或详情时发出的网络请求。直接读取这些请求已经返回的 JSON 响应，或者用页面发出的请求头重放其中一条读取请求。接口路径和返回结构一律以当前版本实际返回的内容为准。
3. **查看运行日志排查启动或模型服务故障。** 当会话还没跑出对话轮次就失败时，例如插件加载报错或模型服务商拒绝请求，查看 `web.log`（位于 `stateFile` 所在的宿主目录）。

如果当前 DSH 版本里以上途径都拿不到某项证据，把依赖它的 `rubric` 项判为 `unverified`，并写明你尝试过哪些途径、还缺什么证据。

从你拿到的会话记录里核对这些事实：

- **轮次结果。** 每一轮对话是正常结束还是提前中止、会话是否还在运行，以及记录里的报错信息。页面看着正常，背后也可能有某一轮因为缺少凭据、触发限流或模型参数被拒而失败。
- **工具调用与返回结果。** 实际运行了哪些工具、传入了什么参数、各自返回了什么，包括权限或沙箱拒绝的记录。
- **模型、预设与消息。** 会话实际使用的模型路由和智能体预设、发给会话的提示词，以及助手的回复。

在汇报里注明所用的会话标识，以及你是从哪里读到这份记录的，例如页面历史视图或发往 `data.url` 的某个 HTTP 请求。

### 证据判定

按每一项 `rubric` 的类别匹配证据：

- **界面类条目**（布局、视觉状态、对话框、渲染内容、交互反馈）：以实时页面和你截取的完整截图作为依据。
- **行为类条目**（选中的模型、执行过的工具及其结果、权限或沙箱决策、插件激活状态）：以会话记录作为依据。模型的文字自述只能说明它打算做什么，实际执行了什么要看会话记录里的工具调用与返回结果。
- **交叉核对类条目。** 当某项 `rubric` 同时涉及界面和行为，例如要求工具结果与页面卡片一致时，两边都查并确认一致。

给每一项 `rubric` 一个结论，并附上证据出处，例如截图路径、导出的证据文件路径，或注明来源的会话记录摘要：

| 结论 | 适用条件 |
| --- | --- |
| `pass` | 证据证实了该项 `rubric`。 |
| `fail` | 证据与该项 `rubric` 相矛盾。 |
| `unverified` | 所需证据缺失、读不到或含义不明。写明缺什么证据，交给用户判断。 |

## 命令行参考

当配置文件不在当前工作目录时，在子命令后传入 `--config <path>`，例如 `dsh-wpp list --config playground/playground.config.ts`。不传 `--config` 时，CLI 只在当前工作目录查找名为 `playground.config` 的配置模块，支持加载器识别的脚本或数据格式，不向父目录查找。配置里的相对路径（`runtime.stateDir`、`scenarios`、`profile.packages` 和挂载源路径）都相对于配置文件所在目录解析。

用 `dsh-wpp list --json` 列出场景定义和已记录的工作实例。要列出所有目标，读取配置文件里的 `targets`。它返回的 `data` 包含：
- `scenarios` 是 `[{ id, file, targets }]` 数组，其中 `targets` 是该场景允许的目标名称列表，`null` 表示允许配置里的所有目标。
- `workers` 是从 `state.json` 读出的、此前已创建过的工作实例列表，每项含 `target`、`scenario`（值为 `null` 表示创建时没带 `--scenario`）、`status`（`preparing`、`running`、`stopped` 或 `failed`）、`url` 和宿主目录 `paths`。记录为 `running` 只代表上次检查时还在运行，容器之后可能已经退出。

| 命令 | 必填参数 | 可选参数 | 作用 | 成功时的 `data` |
| --- | --- | --- | --- | --- |
| `dsh-wpp skill` | 无 | `--zh`、`--json` | 打印技能文件路径，中文路径 `SKILL.zh.md` 需加 `--zh`。不需要配置和 Docker，不带 `--json` 时输出纯路径。 | `{ path }` |
| `dsh-wpp doctor` | 无 | `--config`、`--json` | 检查 Node 版本、容器命令行工具、宿主 `dsh --version` 和工作实例镜像。不需要配置即可运行。 | `{ checks: [{ name, ok, detail }] }` |
| `dsh-wpp image build` | 无 | `--config`、`--json` | 按宿主当前 DSH 版本构建镜像 `dsh-web-profile-playground:<host-dsh-version>-<arch>`。不需要配置即可运行。 | `{ image }` |
| `dsh-wpp list` | 无 | `--config`、`--json` | 列出 `stateDir` 中匹配的场景和已记录的工作实例。 | `{ scenarios: [...], workers: [...] }` |
| `dsh-wpp prepare` | `--target <name>` | `--scenario <id>`、`--reset`、`--port <1-65535>`、`--config`、`--json` | 校验输入、启动工作实例，最长等待 120 秒直到 HTTP 可访问。临时界面验证或手动预览时省略 `--scenario`。 | 见下方 `prepare` 的 `data` 表 |
| `dsh-wpp stop` | `--target <name>` 或 `--all` | `--scenario <id>`、`--config`、`--json` | 停止并移除容器，磁盘文件保留。`--target` 与 `--all` 二选一传入。 | `{ stopped: [...] }` |

输出与错误规则：

- 带上 `--json` 时，标准输出是一行 JSON。成功返回 `{ "ok": true, ... }`，失败返回 `{ "ok": false, ... }` 并附带说明原因的 `error.code` 和 `error.message`，部分失败还会附带 `data`。只在不带 `--help` 和 `--version` 时把标准输出当 JSON 解析。

| `error.code` | 退出码 | 含义与处理方法 |
| --- | --- | --- |
| `USAGE` | 1 | 命令参数有误，或者已加载的配置拒绝了这次请求，例如目标不存在、场景不允许在该目标上运行，或者实例已存在但没加 `--reset`。具体原因看 `error.message`，修正参数或与用户确认目标后再运行。 |
| `CONFIG` | 1 | 配置文件、场景文件或 `state.json` 缺失或不合法，或者某项种子引用如插件包路径或 `${VAR}` 无法解析。从 `error.message` 找到具体的文件、字段和路径，修复原因或询问用户后再重新运行 `prepare`。`state.json` 损坏时即使加 `--reset` 也会原样保留该目录。把报错里的路径交给用户处理。 |
| `ENVIRONMENT` | 2 | 容器命令行工具、宿主 `dsh`、工作实例镜像、profile 初始化或容器停止环节出错。先运行 `dsh-wpp doctor --json` 修好未通过的检查项再重试。 |
| `START_FAILED` | 2 | 容器在输出网址前退出，或等待 HTTP 响应超时。查看 `web.log`（与 `stateFile` 同一目录）找出原因并汇报。 |
| `INTERNAL` | 1 | 未预期的异常。把 `error.message` 和标准错误输出里的堆栈信息一起报告给用户。 |

`prepare --json` 返回的 `data` 字段：

| 字段 | 含义 |
| --- | --- |
| `key` | 标识磁盘上该工作实例的短哈希，目录为 `<stateDir>/<key>/` |
| `url` | 可访问的完整网址，附带访问令牌 |
| `scenarioFile` | 场景文件的绝对路径，不带场景运行时为 `null`，即省略了 `--scenario` |
| `dshHome`, `home`, `profileHome`, `workspace`, `documents` | 各预置目录在宿主机上的路径，依次对应工作实例的 DSH 数据根目录、容器操作系统家目录、`web` profile 目录、默认工作区和挂载的文档目录 |
| `stateFile` | `state.json` 的宿主路径，同目录下有运行日志 `web.log` |
| `warnings` | 从容器日志里尽力收集的启动警告行 |
| `archiveDir` | 仅当 `--reset` 归档了旧实例目录时出现 |
