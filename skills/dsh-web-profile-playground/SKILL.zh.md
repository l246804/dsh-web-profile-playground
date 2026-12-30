---
name: dsh-web-profile-playground
description: 运行隔离的 DeepSeek Harness web profile 工作实例并在 DSH Web 中验证插件。用于自己在临时工作实例里验证插件界面、按用户预设的评分标准跑场景，或启动目标的手动预览。
---

# dsh-web-profile-playground

<p><a href="./SKILL.md">English</a> · 中文</p>

在隔离的 Docker 容器中运行 DeepSeek Harness（`dsh`）的 `web` profile 来测试插件，不会影响宿主机上已安装的 DSH 环境。每个工作实例都在自己的容器中运行，拥有独立的家目录、工作区和访问地址。

下文统一用 `dsh-playground` 指代命令行工具。请通过项目的包运行器执行（例如 `pnpm exec dsh-playground ...`），运行目录选在安装了 `dsh-web-profile-playground` 的项目里。不要直接运行裸的 `npx dsh-playground`，它会去下载 npm 上另一个无关的包。

核心概念：

- **目标（Target）**：一个命名的初始配置，列在 `targets`（位于 `playground.config.*` 里）下，例如插件包（`profile.packages`）、`patch` 行（`profile.patch`）、初始文件和环境变量。
- **场景（Scenario）**：一项命名的检查（包含 `id`、`steps`、`rubric` 以及可选的 `targets` 和其他种子字段），定义在配置文件 `scenarios` 匹配到的场景文件里。`steps` 是顺序执行的步骤，`rubric` 是判定通过与否的标准。
- **工作实例（Worker）**：一个正在运行的隔离实例，由其 `(target, scenario)` 组合唯一确定。同一目标不带场景的运行与它的场景运行是不同的工作实例。

## 选择使用模式

在启动工作实例之前，先把用户的请求归入以下三种模式之一：

| 模式 | 适用情况 | 启动前做什么 |
| --- | --- | --- |
| 临时界面验证 | 由你打开一个工作实例并直接在页面里操作，验证插件界面行为，不跑预设场景。 | 用户必须已经配置了目标，或者与你确认一个目标。先读 `playground.config.*`（或 `--config` 指定的文件）查看其中的 `targets` 键。如果没有目标，或者你想用的目标不在 `targets` 里，先问用户用哪个目标，或者要在配置里加什么初始状态，不要擅自修改配置。 |
| 场景运行 | 按用户定义的 `steps` 和 `rubric` 运行一项或多项场景。 | 确认场景 `id` 和目标名称在配置里存在。查看每个场景的 `targets` 限制：如果场景列出了允许的目标名称，就只能在这些目标上运行它。 |
| 手动预览 | 用户想要一个网址自己操作界面，不需要场景判定。 | 与用户确认目标名称，或从配置的 `targets` 中读取。启动工作实例后把 `data.url` 交给用户，等用户通知你何时停止。 |

如果没有配置文件，或者 `targets` 为空，告诉用户并询问他们想要什么样的目标。未经用户同意，不要悄悄新建配置文件或写入新目标。需要在工作实例里发送模型消息时，目标所依赖的模型凭据（例如宿主环境变量里的 `DEEPSEEK_API_KEY`，或配置文件旁边的 `.env` 文件）必须已经备好。不发送模型消息的纯界面检查不需要模型凭据。

## 工作流程

1. **检查目标与环境。** 找到配置文件（由用户提供，或当前目录下的 `playground.config.*`），确认你要用的目标名称在其中的 `targets` 里。运行 `dsh-playground doctor --json`（需要时加上 `--config <path>`）。如果 `doctor` 只在 `image` 项上失败（工作实例镜像缺失或版本不匹配），运行 `dsh-playground image build --json` 构建镜像，然后再次运行 `doctor --json`。
   完成条件：目标名称在 `targets` 中存在，且 `doctor` 退出码为 0 并返回 `ok: true`，`data.checks` 中每一项都为 `ok: true`。如果 `doctor` 失败，把 `error.message` 报告给用户，并在响应包含 `data` 时一并报告 `data.checks` 里失败的项，不要继续启动工作实例。

2. **启动工作实例。** 按所选模式运行 `prepare`：
   - 场景运行：`dsh-playground prepare --target <name> --scenario <id> --json`
   - 临时界面验证或手动预览：`dsh-playground prepare --target <name> --json`

   解析标准输出上的单行 JSON，记下 `data.key`、`data.url`、`data.stateFile` 和 `data.scenarioFile`。如果 `prepare` 报错说工作实例已经存在，先从正在运行的实例收集证据或询问用户，然后在同一条 `prepare` 命令上加 `--reset` 重新运行（这会把旧实例目录移到 `<stateDir>/archive/`）。
   完成条件：`prepare` 退出码为 0 并返回 `ok: true`，且 `data.url` 能收到 HTTP 响应。读取 `data.warnings` 检查插件激活失败或配置报错。警告收集是尽力而为的，列表为空不代表每个 patch 都已生效。先修复报告的问题并用 `--reset` 重建，再验证行为。

3. **操作页面。** 在浏览器工具中打开 `data.url`（其中带有访问令牌），并给这个工作实例使用独立的浏览器会话或上下文。如果是场景运行，读取 `data.scenarioFile` 获取 `steps` 和 `rubric` 并按顺序执行 `steps`：当某一步要求给被测智能体发消息时只发送 `steps[i].text`，纯界面步骤在页面里操作。把 `rubric` 留在自己手里，绝不发给被测会话。如果弹出了提问卡片而 `steps` 没有指定怎么回答，选择推荐项或第一项，并记下你的回答。如果是临时界面验证，在页面中执行你与用户商定的检查项。如果是手动预览，把 `data.url` 交给用户，除非用户要求，否则不要代跑场景步骤。按要求截取完整截图（见 [完整截图](#完整截图)），保存在宿主机的 `dirname(data.stateFile)` 下（例如 `<stateDir>/<key>/screenshots/`，不要放进工作实例挂载的工作区里）。如果某一步在会话里启动了异步任务，先等它跑完，再截最终的图或做判定。
   完成条件：所有要求的页面操作都已执行完毕，每张要求的截图都已保存到磁盘且文件非空。

4. **收集证据并汇报。** 场景运行在停止工作实例之前先读取会话证据（见 [会话证据](#会话证据)），再按对应类别的证据逐项判定 `rubric`（见 [证据判定](#证据判定)）。如果 `steps` 或用户要求针对运行中的实例执行脚本（例如汇总脚本），趁实例还在运行时执行它。临时界面验证完成后，汇报你检查了什么、实际发生了什么，以及支撑结论的截图或会话事实。手动预览则把 `data.url` 交给用户，只在被要求时停止。
   完成条件：场景中的每一项 `rubric` 都有结论和证据出处（或者对于临时检查和预览，你已经把结果交给了用户），并且你亲自查看过每一张截图。

5. **停止工作实例。** 先关闭你的浏览器会话，再停止工作实例：
   - 场景工作实例：`dsh-playground stop --target <name> --scenario <id>`
   - 不带场景启动的工作实例：`dsh-playground stop --target <name>`（省略 `--scenario` 只停止不带场景的那个实例；同一目标下的场景实例会继续运行）
   - `stateDir` 下记录的全部工作实例（共用同一状态目录的多份配置会一并停止）：`dsh-playground stop --all`

   完成条件：`stop` 退出码为 0，且 `dsh-playground list --json` 中这些实例均显示 `status: "stopped"`。停止会把磁盘上的文件保留下来供后续查看。

## 命令行参考

当配置文件不在当前工作目录时，在子命令后传入 `--config <path>`，例如 `dsh-playground list --config playground/playground.config.ts`。不传 `--config` 时，CLI 只在当前工作目录查找名为 `playground.config` 的配置模块（支持加载器识别的脚本或数据格式），不会向父目录查找。配置里的相对路径（例如 `stateDir`、`scenarios`、`profile.packages` 和挂载源路径）都相对于配置文件所在目录解析。

用 `dsh-playground list --json` 查看场景定义和已记录的工作实例，不要用它枚举配置里的目标。它返回的 `data` 包含：
- `scenarios` 是 `[{ id, file, targets }]` 数组，其中 `targets` 是该场景允许的目标名称列表（为 `null` 表示配置里的所有目标都可以跑这个场景）。
- `workers` 是从 `state.json` 读出的、此前已创建过的工作实例列表，含 `target`、`scenario`（`null` 代表没带 `--scenario` 创建）、`status`（`preparing`、`running`、`stopped` 或 `failed`）、`url` 和宿主目录 `paths`。若记录的状态为 `running`，只代表上次记录时是运行状态，容器之后也可能已经退出了。

| 命令 | 必填参数 | 可选参数 | 作用 | 成功时的 `data` |
| --- | --- | --- | --- | --- |
| `dsh-playground skill` | 无 | `--zh`、`--json` | 打印技能文件路径（`SKILL.zh.md` 对应 `--zh`）。不需要配置和 Docker。不带 `--json` 时只输出纯路径。 | `{ path }` |
| `dsh-playground doctor` | 无 | `--config`、`--json` | 检查 Node 版本、容器命令行工具、宿主 `dsh --version` 和工作实例镜像。不需要配置即可运行。 | `{ checks: [{ name, ok, detail }] }` |
| `dsh-playground image build` | 无 | `--config`、`--json` | 按宿主当前 DSH 版本构建镜像 `dsh-playground:<host-dsh-version>-<arch>`。不需要配置即可运行。 | `{ image }` |
| `dsh-playground list` | 无 | `--config`、`--json` | 列出 `stateDir` 中匹配的场景和已记录的工作实例。 | `{ scenarios: [...], workers: [...] }` |
| `dsh-playground prepare` | `--target <name>` | `--scenario <id>`、`--reset`、`--port <1-65535>`、`--config`、`--json` | 校验输入、启动工作实例，最长等待 120 秒直到 HTTP 可访问。省略 `--scenario` 用于临时界面验证或手动预览。 | 见下方 `prepare` 的 `data` 表 |
| `dsh-playground stop` | `--target <name>` 或 `--all` | `--scenario <id>`、`--config`、`--json` | 停止并移除容器，磁盘文件保留。`--all` 和 `--target` 不能同时传。 | `{ stopped: [...] }` |

输出与错误规则：
- 带上 `--json` 时，标准输出始终是一行 JSON。成功返回 `{ "ok": true, ... }`；失败返回 `{ "ok": false, ... }` 并附带说明原因的 `error.code` 和 `error.message`，部分失败还会在 `data` 中附带详情。解析 JSON 时不要把 `--help` 和 `--json` 一起传。

| `error.code` | 退出码 | 含义与处理方法 |
| --- | --- | --- |
| `USAGE` | 1 | 参数名不合法或缺少必填参数；或者在配置加载完成后发现 `--port` 取值非法、目标名称不存在（`error.message` 会列出合法目标）、该目标不能跑此场景、实例已存在但没加 `--reset`、实例正被其他命令占用，或 `stop` 参数组合冲突。修正参数或与用户确认目标选择。 |
| `CONFIG` | 1 | 配置或场景文件缺失/不合法、`scenario` id 不存在、场景 id 重复、种子路径或挂载非法、缺少插件包或素材、`${VAR}` 在 `env` 中未设置，或 `state.json` 损坏。不要循环重试 `prepare` 来处理 `CONFIG` 错误。按提示修复对应文件或询问用户。对于损坏的 `state.json`，CLI 绝不删除或移动该目录（即使加了 `--reset`），请把 `error.message` 中给出的路径报告给用户。 |
| `ENVIRONMENT` | 2 | 缺少容器命令行工具、读不到 `dsh --version`、工作实例镜像缺失或版本不匹配、`doctor` 未通过，或环境初始化失败。运行 `doctor --json` 和 `image build --json` 排查。 |
| `START_FAILED` | 2 | 容器在报告 URL 前退出，或等待 HTTP 超时。查看 `web.log`（与 `stateFile` 同一目录）排查详情。 |
| `INTERNAL` | 1 | 未预期的异常，标准错误输出里带有堆栈跟踪。把 `error.message` 和标准错误内容报告给用户。 |

`prepare --json` 返回的 `data` 字段：

| 字段 | 含义 |
| --- | --- |
| `key` | 标识磁盘上该工作实例的短哈希（目录为 `<stateDir>/<key>/`） |
| `url` | 可访问、带有访问令牌的网址 |
| `scenarioFile` | 场景文件的绝对路径；未指定场景时其值为 `null`（即省略 `--scenario` 启动的实例）。 |
| `dshHome`、`home`、`profileHome`、`workspace`、`documents` | 各预置目录的宿主路径（`dshHome` 存放 `profiles/` 和 `storages/`；`home` 是容器的操作系统家目录） |
| `stateFile` | `state.json` 的宿主路径（`web.log` 与它同一目录） |
| `warnings` | 从容器日志里尽力收集的启动警告行 |
| `archiveDir` | 仅当 `--reset` 归档了旧实例目录时出现 |

### 完整截图

DSH 在内部面板里滚动对话，直接截取当前视口会截掉前面的轮次。在每个截图节点：

1. 在页面里找出 `scrollHeight` 大于 `clientHeight` 的元素，临时把它们设为 `height: auto`、`max-height: none` 和 `overflow: visible`，并记住原先的内联样式值。
2. 等待一次页面重绘，然后截取完整页面。
3. 把所有改过的元素恢复原来的内联样式，并确认图片非空且包含目标会话内容。

如果选择器或布局与实际看到的不符，先截取页面结构快照，再按实际布局调整。

### 会话证据

通过 DSH 自带的会话接口查询会话证据，不要假设特定的磁盘文件格式（DSH 可以把会话存在 SQLite 或文件里，格式会随版本变化）。既可以在浏览器里打开 `data.url` 查看历史或导出视图，也可以从宿主机调用这个工作实例的 HTTP 接口。只读取 `data.url` 这个工作实例里的会话。不要读取宿主机上其他 DSH 环境的会话存储，也不要去 `data.home` 里找（那只是容器的操作系统家目录；宿主侧的 DSH 数据目录在 `data.dshHome`）。

把下面这段脚本保存到工作实例工作区之外的 `.sh` 文件里，设置 `URL` 为 `data.url`，在工作实例运行期间用 shell 执行。它会通过 `data.url` 获取会话 Cookie，调用该实例的 `session/list`、`session/projections` 和 `session/events` 接口，并把 JSON 摘要写到磁盘上：

```sh
node --input-type=module - "$URL" <<'JS'
import { writeFileSync } from "node:fs";
const url = process.argv[2];
const origin = new URL(url).origin;
const first = await fetch(url, { redirect: "manual" });
const cookie = (first.headers.getSetCookie?.() ?? []).map((v) => v.split(";")[0]).join("; ");
const rpc = async (method, args) => {
  const res = await fetch(`${origin}/api/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ type: "client-request", rpcId: crypto.randomUUID(), method, payload: { args } }),
  });
  const body = await res.json();
  if (body.result?.ok !== true) throw new Error(`${method}: ${JSON.stringify(body.result?.error)}`);
  return body.result.value;
};
const { items = [] } = await rpc("session/list", { _request: {} });
const nonBlank = items.filter((item) => item.blank === false);
const selected = nonBlank.length > 0 ? nonBlank : items;
const out = [];
for (const item of selected) {
  const projections = (await rpc("session/projections", { request: { sessionId: item.sessionId } })).values ?? {};
  const events = [];
  let beforeSeq;
  for (let page = 0; page < 20; page++) {
    const request = { address: { kind: "session", sessionId: item.sessionId }, maxMessages: 1000, ...(beforeSeq !== undefined ? { beforeSeq } : {}) };
    const pageRes = await rpc("session/events", { request });
    const rows = pageRes.records ?? [];
    for (const row of rows) events.push(row.event ?? row);
    if (pageRes.hasMore !== true || rows.length === 0) break;
    const firstSeq = (rows[0].event ?? rows[0])?.seq;
    if (typeof firstSeq !== "number" || firstSeq <= 0 || firstSeq === beforeSeq) break;
    beforeSeq = firstSeq;
  }
  out.push({ sessionId: item.sessionId, running: item.running, updatedAt: item.updatedAt, agentPreset: projections.agentPreset, modelSelection: projections.modelSelection, events });
}
const file = `session-evidence-${Date.now()}.json`;
writeFileSync(file, JSON.stringify(out, null, 2));
console.log(`Saved ${out.length} session(s) to ${file}`);
JS
```

如果返回的 `items` 为空，说明这个工作实例里还没开启过会话。请先打开或创建会话并跑完对话轮次。

从会话记录中核对：

- **轮次结果。** `turn/end` 事件带有 `data.reason.kind`（`completed` 或 `error`；出错时带有 `data.reason.error.code` 和 `data.reason.error.message`），同时检查 `running` 是否仍为真。页面看着正常也可能某一轮已经失败（比如缺 API 密钥、触发限流，或模型设置被提供商拒绝）。
- **工具调用。** `tool/call` 事件（`data.name` 和参数）以及 `tool/result` 事件（`data.message.content`）才能证明工具实际执行了什么、返回了什么。模型自称「我运行过检查」不算证据。
- **模型、预设与消息。** `agentPreset` 和 `modelSelection` 用来确认会话里实际使用的预设和模型路由；`user/message` 是发出的提示词，`assistant/message` 里的文本块是助手的最终回答。

在汇报里注明所用的会话 id 以及查看来源（HTTP 接口还是界面视图）。

### 证据判定

按每一项 `rubric` 的类别匹配证据：

- **界面类条目**（布局、视觉状态、对话框、渲染内容、交互反馈）：以实时页面和完整截图为准。路径、源码或模型口述都不能证明页面呈现成什么样。
- **行为类条目**（选中的模型、执行过的工具及其结果、权限或沙箱决策、插件激活状态）：以会话事件为准。模型的文字自述不算证据。
- **要求交叉核对时两边都查。** 当某项 `rubric` 要求同时核对两者（例如工具结果必须与界面卡片一致）时，两边都检查并确认一致。

给每一项 `rubric` 一个结论，并附上证据出处（截图路径或会话事件摘要）：

| 结论 | 适用条件 |
| --- | --- |
| `pass` | 证据证实了该项 `rubric`。 |
| `fail` | 证据与该项 `rubric` 相矛盾。 |
| `unverified` | 所需证据缺失或含义不明。写明缺什么证据，不要根据其他渠道的信息推测为通过。 |
