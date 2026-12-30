---
name: dsh-web-profile-playground
description: 在隔离容器中运行 DeepSeek Harness web profile 工作实例。用于准备或修改演练场配置与目标、按场景或临时界面验证 DSH Web 中的插件行为，或启动供人操作的手动预览网址。
---

# dsh-web-profile-playground

把 DSH `web` profile 作为隔离容器工作实例运行，并在 DSH Web 中验证插件。容器运行命令以配置中的 `runtime.containerCommand` 为准。

使用 `dsh-wpp`（`dsh-web-profile-playground` 的命令别名）时，在安装了该包的项目中通过项目的包运行器调用，或通过项目中已有的调用它的任务或脚本执行。

- **目标（Target）**：`targets` 下的命名种子字段（`profile.packages`、`profile.patch`、文件、`env`、挂载），决定工作实例的初始状态。
- **场景（Scenario）**：一项命名检查（`id`、`steps`、`rubric`，可选 `targets` 和种子字段），定义在 `scenarios` 通配规则匹配到的脚本模块中。`steps` 按顺序执行，`rubric` 留在你手里作为判定标准。
- **工作实例（Worker）**：每个 `(config, target, scenario)` 对应一个隔离实例。`slug` 在不带场景时是 `<target>`，带场景时是 `<target>--<scenarioId>`（需要时经清洗并附短哈希后缀）。文件位于 `<stateDir>/workers/<slug>/`，容器名为 `dsh-playground-<slug>`。

<a id="workflow"></a>
## 工作流程

### 1. 定位配置与调用方式

- 用户给了配置路径、目标或场景时直接使用。
- 否则在项目文件里（排除依赖目录与构建产物）搜索 `dsh-wpp`、`dsh-web-profile-playground` 和 `--config`，找到现有的调用。
- 搜索名为 `playground.config` 的脚本模块，读取每个候选配置的 `targets` 和 `--config` 使用情况。
- 仍有多个候选时，询问用户选哪一个。

完成条件：选定唯一的配置文件路径和一种 CLI 调用方式。

### 2. 在范围内并按隐私规则准备配置

- 已有目标符合任务需求时优先复用。
- 在同一个配置文件里编辑，只声明完成本次请求及用户确认的后续所需的 `targets` 和 `scenarios`。
- 只在包含场景验证的任务里声明场景条目和 `scenarios` 匹配规则；`scenarios` 省略时默认为 `[]`。
- 配置默认导出 `defineConfig({...})`，场景默认导出 `defineScenario({...})`；相对路径相对于配置文件所在目录解析。

凭据与个人环境数据的隐私规则：

- 模型凭据来自用户提供的环境变量或 `.env` 文件；宿主凭据存储文件（如 `$DSH_HOME/.credentials.yaml`）不进入配置，也不用于提取密钥。
- 密钥值不进入命令输出、日志、截图和回复。
- 把宿主凭据传进工作实例，或把个人网关地址、个人机器路径写入共享配置前，先取得用户明确同意。
- 纯界面检查不带模型凭据运行；只有需要在工作实例里发送模型消息时才需要凭据。

完成条件：配置只声明了约定任务所需的内容，且每个凭据引用都有用户提供或认可的来源。

### 3. 检查环境与能力

运行环境检查（或传 `--json` 运行项目的 `doctor` 任务）：

```sh
dsh-wpp doctor --config <path> --json
```

- `doctor` 检查 Node、`runtime.containerCommand`、宿主 `dsh --version` 和工作实例镜像。加载到配置时，`config` 检查还会校验场景文件和种子引用（`profile.packages`、`assets`、`mounts.source`、`${VAR}`）。
- `image` 失败时：运行 `dsh-wpp image build --json`，再重跑 `doctor`。
- `config` 失败时：缺少插件安装包文件就运行项目的构建或打包命令，否则修复指定的配置条目或 `${VAR}` 变量（需要具体取值时询问用户）。
- 临时界面验证和场景运行使用当前环境中可用的浏览器工具：能在独立会话里操作页面、读取和执行页面结构与脚本、按需抓取网络请求并截取 PNG 图片。
- 环境没有可用的浏览器工具时，告知用户并改为交付手动预览。

完成条件：`doctor` 退出码为 0 并返回 `ok: true`，`data.checks` 每一项都是 `ok: true`，目标在 `targets` 中存在，且浏览器能力可用（或当前模式为手动预览）。

### 4. 启动工作实例

场景运行：

```sh
dsh-wpp prepare --target <name> --scenario <id> --config <path> --json
```

临时界面验证或手动预览：

```sh
dsh-wpp prepare --target <name> --config <path> --json
```

- 记下 `slug`、`url`、`stateFile` 和 `scenarioFile`（取自 `data`，运行器额外打印多行时读取其中的 JSON 行）。
- 使用项目现成的脚本或任务时，传入相同的 `--target`、`--scenario` 和 `--json` 选项，并遵循该运行器的参数转发约定。
- 工作实例已存在时，先收集证据或询问用户，再给同一条命令加 `--reset` 重跑。它会把旧目录归档到 `<stateDir>/archive/<slug>/<timestamp>/`，状态写为 `status: "stopped"` 和 `archivedAt`。
- `slug` 属于另一个 `configFile` 时，为每份配置设置各自的 `runtime.stateDir`。
- 读取 `warnings`。空列表只是尽力收集的结果；当页面面板报错（如 `Refresh failed`）时，检查 HTTP 响应和容器日志以确认 `profile.patch` 是否生效。

完成条件：`prepare` 退出码为 0 并返回 `ok: true`，`data.url` 能收到 HTTP 响应，且已检查 `warnings`。

### 5. 执行与取证

- **手动预览**：把 `data.url` 交给用户，只在用户要求时操作页面。
- **临时界面验证**：执行与用户约定的检查项。
- **场景运行**：读取 `steps` 和 `rubric`（来自 `data.scenarioFile`）并按顺序执行 `steps`。
  - 发消息步骤只把 `steps[i].text` 发给被测会话，纯界面步骤由你操作。
  - 发给被测会话的消息里不含 `rubric`。
  - 步骤未指定回答的提问卡片选推荐项或第一项并记下你的选择。
- 按[会话证据](#session-evidence)从运行中的实例读取证据，按[判定](#verdicts)给出结论。
- 用户或场景要求的报告脚本在停止实例之前运行。

完成条件：要求的操作已完成，要求的截图已保存并亲自查看，每一项场景 `rubric` 都有结论和证据出处（或手动预览结果已交付用户）。

### 6. 停止并按需清理

非手动预览任务结束时，先关闭浏览器会话，再用启动时的 `--target` 和 `--scenario` 停止（或用配对的停止脚本）：

场景工作实例：

```sh
dsh-wpp stop --target <name> --scenario <id> --config <path>
```

不带场景的工作实例（只停该目标不带场景的实例）：

```sh
dsh-wpp stop --target <name> --config <path>
```

`stateDir` 下的全部实例（共用 `stateDir` 的配置共享这份列表）：

```sh
dsh-wpp stop --all --config <path>
```

- 手动预览保持运行直到用户要求停止，并在回复里附上对应的 `stop` 命令。
- `stop` 保留磁盘文件。回收磁盘时，两个选项只传其中一个：

```sh
dsh-wpp clean --stopped --config <path>
dsh-wpp clean --archived --config <path>
```

`clean --stopped` 删除 `stopped` 和 `failed` 工作实例目录（保留锁文件和运行中的实例）；`clean --archived` 删除归档桶目录。

完成条件：`stop` 退出码为 0 且 `dsh-wpp list --config <path> --json` 显示目标实例均为 `status: "stopped"`，或手动预览仍在运行且已把停止说明交给用户。

<a id="evidence"></a>
## 取证与判定

### 完整截图

<a id="screenshots"></a>

会话页面在内部面板里滚动。在每个截图节点：

1. 从页面快照里找到会话的滚动容器。当可滚动元素裁掉了更早轮次（`scrollHeight` > `clientHeight`）时，先保存原内联样式，再临时设置 `height: auto`、`max-height: none`、`overflow: visible`。
2. 等待一次重绘，截取完整页面，然后恢复所有改过的内联样式。
3. 亲自查看图片，确认它非空且呈现完整内容。没有内部滚动面板时截普通完整页面即可。

截图保存在 `dirname(data.stateFile)/screenshots/` 下。

### 会话证据

<a id="session-evidence"></a>

停止工作实例前，从 `data.url` 指向的这个工作实例以只读方式收集证据，范围限定在这个实例内。按以下顺序尝试来源，当前来源缺某项事实时再换下一个：

1. **`data.url` 页面**：查看会话视图、历史记录、详情、运行诊断或导出功能，导出文件保存到 `dirname(data.stateFile)` 下。
2. **HTTP 流量**：抓取页面在打开会话列表、历史或详情时发出的请求，读取返回的 JSON，或用页面的请求头按当前 DSH 版本返回的数据结构重放读取请求。
3. **启动日志**：读取 `web.log`（与 `state.json` 同目录）排查 `prepare` 启动失败和插件初始激活错误，它只包含启动阶段日志。
4. **运行日志**：会话开始后的报错（模型服务拒绝、运行期插件或工具错误），先看页面会话、运行诊断或 HTTP 响应；需要更多细节时运行 `<containerCommand> logs <containerName>`（`containerName` 取自 `state.json` 或 `list --json`）。

这些来源覆盖不了的 `rubric` 项判为 `unverified`，并写明尝试过什么、还缺什么。

### 判定

<a id="verdicts"></a>

判定前交叉核对会话事实：轮次结果与报错（`turn` 完成还是提前中止）、实际工具调用及其参数和返回结果（含权限或沙箱拒绝），以及所用的模型路由、智能体预设和提示词。模型文字自述只代表意图，工具调用记录才证明执行了什么。

- **界面类条目**（布局、视觉状态、弹窗、渲染内容、交互反馈）：实时页面和完整截图。
- **行为类条目**（所选模型、执行过的工具及结果、权限决策、插件激活）：会话记录。
- **交叉核对类条目**（工具结果必须与页面卡片一致）：两边都查并确认一致。

| 结论 | 适用条件 |
| --- | --- |
| `pass` | 证据证实了该项 `rubric`。 |
| `fail` | 证据与该项 `rubric` 相矛盾。 |
| `unverified` | 证据缺失、读不到或含义不明，注明缺什么证据交给用户判断。 |

汇报里注明会话标识和来源（页面视图、HTTP 请求或日志）。

<a id="cli"></a>
## 命令行参考

配置查找与格式规则：

- 配置不在当前工作目录时，在子命令后传 `--config <path>`，除非项目现成的任务或脚本已经提供了它。
- 不传 `--config` 时，CLI 只在当前工作目录查找 `playground.config`。
- 配置和场景按上面说明写成带默认导出的脚本模块；`CONFIG` 报错会列出支持的脚本扩展名。
- 校验会拒绝未知字段、非脚本后缀的场景匹配、重叠的 `files`/`assets` 目标路径、重复的挂载目标和未设置的 `${VAR}` 变量。
- 保留文件（`cordis.patch.yml` 在 `dshHome`/`profileHome` 下、`package.json` 在 `profileHome` 下）通过 `profile.patch` 和 `profile.packages` 管理，不用 `files`/`assets` 直接写。

| 命令 | 作用 |
| --- | --- |
| `dsh-wpp skill [--zh] [--json]` | 打印随包技能文件路径（带 `--zh` 时打印 `SKILL.zh.md`），不需要配置或容器运行时。 |
| `dsh-wpp doctor [--config <path>] [--json]` | 检查 Node、容器命令行、`dsh` 版本、镜像，以及（有配置时）静态 `config` 种子检查。 |
| `dsh-wpp image build [--config <path>] [--json]` | 按宿主 `dsh --version` 构建工作实例镜像，不需要配置。 |
| `dsh-wpp list --config <path> [--json]` | 列出匹配的场景和 `workers/` 下的工作实例及其状态、网址和宿主路径 `paths`。 |
| `dsh-wpp prepare --target <name> [--scenario <id>] [--reset] [--port <n>] --config <path> [--json]` | 启动工作实例，返回 `slug`、`target`、`scenario`、`url`、各宿主目录、`stateFile`、`scenarioFile`、`warnings` 和可选的 `archiveDir`。 |
| `dsh-wpp stop (--target <name> [--scenario <id>] \| --all) --config <path> [--json]` | 停止容器并保留磁盘文件；`--all` 部分失败时报错同时返回 `data.stopped`。 |
| `dsh-wpp clean (--stopped \| --archived) --config <path> [--json]` | 删除已停止/失败的工作实例目录或归档桶目录，返回 `data.removed`。 |

运行 `dsh-wpp <subcommand> --help` 查看参数写法与 `--json` 信封细节。带 `--json` 时标准输出为一行 JSON（`--help` 和 `--version` 仍为纯文本）：

- 成功：`{ "ok": true, "command", "data" }`。
- 失败：`{ "ok": false, "command", "error": { "code", "message" } }` 以及可选的 `data`。

| `error.code` | 退出码 | 下一步处理 |
| --- | --- | --- |
| `USAGE` | 1 | 参数有误、目标或场景未知、实例已存在但未加 `--reset`、`slug` 属于另一个 `configFile`、锁被占用，或 `stop`/`clean` 组合不当。读取 `error.message` 后调整参数或询问用户。 |
| `CONFIG` | 1 | 配置或场景脚本模块、`state.json` 加载或校验失败，或种子引用无法解析。按指出的字段、文件或变量修复，不确定时询问用户。 |
| `ENVIRONMENT` | 2 | 容器命令行、宿主 `dsh`、镜像、profile 初始化或停止容器失败。运行 `doctor --json` 并修好失败的检查项。 |
| `START_FAILED` | 2 | 容器在打印网址前退出或 HTTP 响应超时。读取 `web.log` 和容器日志。 |
| `INTERNAL` | 1 | 未预期异常。报告 `error.message` 和标准错误堆栈。 |
