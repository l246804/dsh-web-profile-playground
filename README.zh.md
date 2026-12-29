<a id="top"></a>
<div align="center">

<h1>dsh-web-profile-playground</h1>

<p><strong>在隔离容器中运行真实的 DeepSeek Harness Web Profile 场景。</strong></p>

<p><a href="./README.md">English</a> · 中文</p>

<p>
  <a href="https://www.npmjs.com/package/dsh-web-profile-playground"><img src="https://img.shields.io/npm/v/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="npm version" /></a>
  <a href="https://github.com/l246804/dsh-web-profile-playground/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/l246804/dsh-web-profile-playground/ci.yml?style=flat-square&label=CI" alt="CI" /></a>
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/dsh-%3E%3D0.4.0--rc.1-1f6feb?style=flat-square" alt="dsh >=0.4.0-rc.1" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/npm/l/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="license" /></a>
</p>

<p>
  <a href="#overview">概览</a> ·
  <a href="#quick-start">快速开始</a> ·
  <a href="#how-verification-works">验证流程</a> ·
  <a href="#cli-contract">CLI 契约</a> ·
  <a href="#examples">示例</a> ·
  <a href="#configuration">配置</a> ·
  <a href="#containers-and-runtimes">容器运行时</a> ·
  <a href="#contributing">贡献指南</a>
</p>

</div>

---

<a id="overview"></a>
## 概览

**dsh-web-profile-playground** 面向 DeepSeek Harness（`dsh`）插件作者，用于准备隔离的 `web` profile worker。每个 worker 运行在独立容器里，按命名的 target 和可选的 scenario 预置初始状态，最后交回一个可访问的 URL 和相关目录的宿主路径。

演练场只负责准备环境：它不操作浏览器、不给运行结果打分、也不规定报告格式。你（或你的 AI agent）用浏览器工具操作页面，并按场景里的 `rubric` 判定结果。

- **跑真实环境，不做 mock。** 每个 worker 都使用与宿主机 `dsh --version` 完全一致的镜像运行真实的 DSH `web` profile。
- **统一的 Seed 模型。** Target 和 Scenario 共用同一组字段来描述插件包、loader patch 行、文件、环境变量和只读挂载。
- **对 agent 友好。** 单行 `--json` CLI 契约加随包验证 skill，直接配合你已有的浏览器工具使用。
- **证据不丢。** `stop` 保留全部文件；`prepare --reset` 在重建前会把旧 worker 目录归档保留。

<a id="quick-start"></a>
## 快速开始

前置条件：

- Node 版本满足本包的 `engines.node`。
- `PATH` 上有 `dsh`（或设置了 `DSH_BIN` 指向它）。worker 镜像按实际检测到的 `dsh --version` 精确构建。
- Docker 兼容 CLI（默认 `docker`；也可通过 `runtime.containerCommand` 选 `podman` 或 `nerdctl`）。

**在存放 `playground.config.ts` 的项目目录里把本包装为 devDependency**，确保配置里的 `import { defineConfig } from "dsh-web-profile-playground"` 能正常解析：

```sh
pnpm add -D dsh-web-profile-playground
# 或：npm install -D dsh-web-profile-playground
```

在项目的 `package.json` 里加上 `"type": "module"`，Node 加载 `.ts` 配置和场景文件时就不会有类型不明的告警。下文写的 `dsh-playground` 在该项目里指 `pnpm exec dsh-playground` 或 `npx dsh-playground`。

如果你只想临时运行命令行、不想在本地安装包，用 `npx --package=dsh-web-profile-playground dsh-playground ...`（或全局 `npm install -g dsh-web-profile-playground` 只拿命令）。注意：单独敲 `npx dsh-playground` 会去 npm 下载另一个同名包，跑不到本 CLI；而且只做全局安装时，配置文件里的裸包名 `import` 解析不到这个包。

在项目里新建 `playground.config.ts`：

```ts
import { defineConfig } from "dsh-web-profile-playground";

export default defineConfig({
  runtime: { containerCommand: ["docker"] },
  targets: {
    dev: {
      env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" },
      workspace: { files: { "README.md": "# Hello\n" } },
    },
  },
  scenarios: ["./scenarios/*.ts"],
});
```

新建 `scenarios/hello.ts`：

```ts
import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "hello",
  steps: [{ text: "打开 Web UI，确认 workspace 中存在 README.md。", screenshot: "after" }],
  rubric: "默认 workspace 中出现 README.md 时通过。",
  targets: ["dev"],
});
```

先为宿主 DSH 版本构建一次镜像，再启动和停止 worker：

```sh
export DEEPSEEK_API_KEY=...
dsh-playground doctor
dsh-playground image build
dsh-playground prepare --target dev --scenario hello --json
dsh-playground stop --target dev --scenario hello
```

`doctor` 和 `image build` 在没有配置文件时也能直接运行；此时默认使用 `containerCommand: ["docker"]`。以后在宿主机升级了 `dsh`，只需再跑一次 `dsh-playground image build` 并跑一个最小场景确认兼容性（见[兼容性](#compatibility)）。

手动预览（不需要 scenario）时省略 `--scenario`。接下来按随包验证 skill（`data.skillPath`）的说明驱动页面。

<a id="how-verification-works"></a>
## 验证流程

操作 worker、截完整图和读取会话证据的流程手册统一放在随包文件 `skills/dsh-web-profile-playground/SKILL.md` 里。它是一份普通 Markdown 文件，按路径读取它不会向任何 skill 加载器注册技能。

1. **读操作手册。** 运行 `dsh-playground list --json`（或 `doctor`、`prepare`）拿到 `data.skillPath`，直接读这个文件。想让项目里的 agent 记得去读，在项目 `AGENTS.md` 里加一行：

   ```md
   验证 DSH web profile 场景前，先运行 `dsh-playground list --json` 并读取返回的 `data.skillPath`。
   ```

2. **准备并验证。** 按 skill 里的流程执行：运行 `prepare --json`，读 `scenarioFile` 和 `skillPath`，用浏览器工具操作页面，按证据逐项判定 `rubric`，完成后运行 `stop`。`rubric` 绝不发给被测会话。

可选方式：如果你希望 DSH 把它作为具名 skill 自动加载，而不是按路径读取，把本包里的 `skills/dsh-web-profile-playground/` 复制或软链接到项目 `.agents/skills/`（或全局 `~/.agents/skills/`）目录下即可。

<a id="cli-contract"></a>
## CLI 契约

每条命令都接受 `--config <path>`（默认查找当前目录下的 `playground.config.{ts,mts,js,mjs,cjs}`）和 `--json`。

- **带 `--json` 的输出**：无论成功还是失败，stdout 都只输出一行 JSON，参数错误（未知 flag、缺少 `--target`、未知子命令等）也不例外。人类可读的提示和报错信息写到 stderr。
- **不带 `--json` 的输出**：stdout 输出人类可读文本；报错写到 stderr。
- **帮助与版本**：`--help`（或 `-h`）在 stdout 输出帮助文本并以退出码 0 结束（即使同时传了 `--json` 也输出文本）。`dsh-playground --version` 输出版本号。

### 命令与参数

| 命令 | 必填参数 | 可选参数 | 作用 |
| --- | --- | --- | --- |
| `doctor` | 无 | `--config` | 检查 Node（`engines.node`）、容器 CLI、宿主 `dsh --version`、镜像 tag/版本及镜像内 pnpm，并打印 `skillPath`。不依赖配置文件。 |
| `image build` | 无 | `--config` | 用 `docker/Dockerfile` 构建 worker 镜像，tag 为 `dsh-playground:<宿主-dsh-版本>-<架构>`。不依赖配置文件。 |
| `list` | 无 | `--config` | 列出 `config.scenarios` 匹配到的场景和 `stateDir` 下已记录的 worker。 |
| `prepare` | `--target <name>` | `--scenario <id>`、`--reset`、`--port <1-65535>`、`--config` | 先校验 seed 输入，再启动 worker，最长等待 120 秒直到 URL 返回 HTTP 响应。省略 `--scenario` 为手动预览。已存在的 worker 需要 `--reset` 才能重建。 |
| `stop` | `--target <name>` 或 `--all` | `--scenario <id>`、`--config` | 停止并移除 worker 容器，把状态标为 `stopped`，保留全部文件。对已停止的 worker 重复执行不会报错。`--all` 会尝试停止所有 worker（单个失败不中断其余），最后若有失败则按首个错误退出。 |

退出码与错误信封：

| 结果类型 | `error.code` | 退出码 | 典型情况 |
| --- | --- | --- | --- |
| 成功 | （无 `error`） | 0 | `{ "ok": true, "command": "<name>", "data": { ... } }` |
| 用法错误 | `USAGE` | 1 | 缺少子命令、未知 flag 或子命令、缺少必填参数、`--port` 非法、target 或 scenario id 不存在、scenario 不适用于该 target、未加 `--reset` 重建已存在的 worker、worker 正被另一个 playground 进程占用、`stop` 的 worker 不存在 |
| 配置错误 | `CONFIG` | 1 | `list`/`prepare`/`stop` 找不到 `playground.config`（或显式 `--config` 文件不存在）；配置或场景未通过 schema 校验；种子路径越界、禁写文件、路径重叠、挂载目标重复或保留；asset/插件包/挂载源不存在；`env` 引用了未设置的 `${VAR}`；`state.json` 损坏 |
| 环境错误 | `ENVIRONMENT` | 2 | 容器 CLI 不可运行、读不到 `dsh` 版本、worker 镜像缺失或不匹配、profile 初始化容器执行失败、`stop` 无法停止容器，或其他非预期系统/命令异常 |
| 启动失败 | `START_FAILED` | 2 | worker 容器在输出 URL 前退出，或其 URL 在超时前未响应 HTTP |
| 内部错误 | `INTERNAL` | 1 | 上述类型之外的未预期异常。stderr 会附带完整错误堆栈供排查。 |

失败信封统一为 `{ "ok": false, "command": "<name>", "error": { "code", "message" } }`。只有 `doctor` 在失败时额外带 `data: { checks, skillPath }`，方便查看具体哪项环境检查没过。

损坏 `state.json` 的处理方式：只要某个 worker 目录的 `state.json` 解析失败，演练场**不会**擅自移动或删除该目录（包括执行 `prepare --reset` 时也一样报错中止）。报错信息会直接指出需要人工移走或删除的目录路径，方便你先检查保留的证据。场景按 `scenario.id` 匹配 `scenarios` 匹配到的文件；匹配到的每个场景文件本身都必须合法，草稿文件请用 glob 的 `!` 排除模式剔除，不要留在匹配目录里。

### 成功时 `data` 字段

- **`doctor`**：`{ checks: [{ name, ok, detail }], skillPath }`。`checks` 的 `name` 为 `node`、`containerCommand`、`dsh`、`image`（如果 `dsh --version` 或容器 CLI 检查失败，则不追加 `image` 项）。
- **`image build`**：`{ image: "<tag>" }`。
- **`list`**：`{ scenarios, workers, skillPath }`。`scenarios` 每项含 `id`、绝对路径 `file` 和 `targets`（`string[] | null`）。`workers` 每项包含 `state.json` 的字段（`version`、`key`、`target`、`scenario`、`status`、`containerName`、`url`、`error`、`createdAt`、`updatedAt`，可选字段仅在有值时出现），外加 `paths`（`home`、`dshHome`、`profileHome`、`documents`、`workspace`、`tmp`、`runtime` 的宿主路径）。
- **`prepare`**：

  | 字段 | 类型 | 含义 |
  | --- | --- | --- |
  | `key` | string | worker sha256 key 的前 12 位十六进制 |
  | `url` | string | 可在宿主访问的 `http://127.0.0.1:<宿主端口>/?token=...` 地址（host 网络模式下同为本机回环） |
  | `workspace` | string | 默认 workspace 的宿主路径（`<stateDir>/<key>/documents/deepseek-harness/default-workspace`） |
  | `dshHome` | string | `$DSH_HOME` 的宿主路径（`profiles/`、`storages/`、`.env`、`cordis.patch.yml` 都在这里） |
  | `home` | string | 容器内操作系统用户家目录 `HOME` 的宿主路径 |
  | `profileHome` | string | `$DSH_HOME/profiles/web` 的宿主路径 |
  | `documents` | string | `documents` 挂载点的宿主路径 |
  | `stateFile` | string | `state.json` 的宿主路径 |
  | `scenarioFile` | string \| null | 场景文件绝对路径；手动预览时为 `null` |
  | `skillPath` | string | 随包验证 `SKILL.md` 的绝对路径 |
  | `warnings` | string[] | 启动日志里匹配 `dsh: warning:` 及插件激活失败/挂起条目的行（尽力收集）。即使为空也应继续核对页面与会话证据。 |
  | `archiveDir` | string（可选） | 仅当 `--reset` 归档了旧目录时出现，值为 `<stateDir>/archive/<key>-<timestamp>-<pid>` |

- **`stop`**：`{ stopped: [ <同 list 的 worker 状态对象>, ... ] }`。

其他环境变量说明：
- **`DSH_BIN`**（可选环境变量）：指定用于版本探测和镜像 tag 选择的宿主 `dsh` 可执行文件路径或名称，默认取 `PATH` 上的 `dsh`。不影响容器内部的 `dsh`。
- 容器内的 **`DSH_HOST`** 和 **`DSH_PORT`** 由演练场管理。核心变量（`DSH_HOME`、`HOME`、`XDG_RUNTIME_DIR`、`TMPDIR`、`DSH_PORT`、`DSH_HOST`）不能通过 `seed.env` 覆盖。

<a id="examples"></a>
## 示例

四个完整项目放在 [examples/](./examples/README.md) 下（每个目录都有自己的 `playground.config.ts`）：

- [01-manual-preview](./examples/01-manual-preview/README.md) — 无 scenario 的手动预览；`clean` 和 `seeded` 两个 target。
- [02-scenario-basics](./examples/02-scenario-basics/README.md) — 两个普通场景：steps、rubric、workspace 种子与截图标记。
- [03-plugin-sandbox](./examples/03-plugin-sandbox/README.md) — 用 `profile.packages` 预装插件 tarball，以及在运行中的页面里继续安装插件。
- [04-custom-profile](./examples/04-custom-profile/README.md) — 组装自定义 agent preset、自定义工具与 skill 的组合工作台，附插件侧汇总脚本。

<a id="configuration"></a>
## 配置

所有配置、target 和 scenario 对象都采用严格 schema 校验。拼错的字段和非法的 seed 值会在配置或场景加载阶段（启动任何容器之前）直接报出字段路径。

- **`playground.config.ts`** 用 `defineConfig()` 导出配置：
  - `runtime.containerCommand`（必填）：Docker 兼容 CLI 的命令数组，例如 `["docker"]`、`["podman"]` 或 `["nerdctl", "--namespace", "pg"]`。
  - `runtime.stateDir`（可选，默认 `".dsh-playground"`）：相对配置文件所在目录解析。
  - `runtime.networkMode`（可选，默认 `"bridge"`，也可为 `"host"`）。
  - `targets`（必填）：非空 target 名称到 Seed 对象的映射（不接受空字符串名称）。
  - `scenarios`（可选，默认 `[]`）：相对配置文件目录的 glob 模式数组，使用 `tinyglobby` 匹配（支持 `!` 排除模式）。
- **Target 和 scenario 共享的 Seed 字段**（scenario 是 `{ id, steps, rubric, targets? }` 加上同一组可选 Seed 字段）：
  - `profile.packages`：插件 `.tgz` 包路径，相对配置文件所在目录。target 与 scenario 合并并去重。所有列出的 tarball 都必须存在。
  - `profile.patch`：Cordis loader patch 行（每行含 `id` 或非空 `insert` 列表，并可带 `name`、`disabled`、`config` 等覆盖字段）。相同 `id` 的行由 scenario 行替换 target 行；无 `id` 的行按顺序追加。
  - 四个结构相同的 `{ files, assets }` 根目录：`workspace`（默认 workspace）、`dshHome`（`$DSH_HOME`，即 `/dsh/dsh-home`）、`home`（容器 OS 家目录 `/dsh/home`）和 `profileHome`（`$DSH_HOME/profiles/web`）。
    - `files` 是“相对目标路径 → UTF-8 字符串”的映射。`assets` 是“相对目标路径 → 源路径”的映射，值为相对配置目录的路径字符串，或 `{ source, readonly }`（`readonly` 默认 `false`）。文件和目录资产都会解引用符号链接后复制真实内容。
    - 目标路径按 POSIX 规则归一化为相对路径：`./notes.md` 和 `notes.md` 视为同一个文件。路径必须留在所属根目录内，且不能互为文件与前缀目录（例如不能同时声明 `a` 和 `a/b.txt`）。
    - `dshHome` 禁止直写 `cordis.patch.yml`（请用 `profile.patch`）。`profileHome` 禁止直写 `cordis.patch.yml` 和 `package.json`（分别用 `profile.patch` 和 `profile.packages`）。
    - target 与 scenario 声明了同一个目标路径（含归一化后相同的路径或文件/目录重叠）会报 `CONFIG`。
  - `env`：字符串环境变量映射。所有 `${VAR}`（匹配 `[A-Za-z_][A-Za-z0-9_]*`）都会用宿主环境变量值替换，变量未设置时报 `CONFIG`。target 与 scenario 不能声明同一个 `env` 键。配置文件旁边的 `.env` 会在加载配置和解析 `env` 前读入宿主进程环境（不覆盖已存在的环境变量）。
  - `mounts`：`{ source, target, readonly? }` 列表（`readonly` 默认 `true`）。`source` 为相对配置目录的路径，且必须存在。`target` 必须是 `/dsh` 下新建的顶级目录名（例如 `/dsh/team-skills`），不能是 `.` 或 `..`，不能嵌套子路径，也不能包含 `:`。同侧或 target 与 scenario 之间出现重复 `target` 都会报错。
- **场景文件**默认导出 `defineScenario({ ... })`：`id`（仅小写字母、数字和连字符）、`steps`（非空 `{ text, screenshot?: "before" | "after" | "both" }` 数组）、`rubric`（字符串）、可选 `targets`（非空的已有 target 名称数组；省略时适用于所有 target）。

完整字段类型以编辑器在 `defineConfig()` 和 `defineScenario()` 上的补全提示为准，或直接查看导出的 TypeScript 类型（`PlaygroundConfig`、`Target`、`Scenario`、`Seed`）。

<a id="compatibility"></a>
### 兼容性

`package.json` 里的 `engines.dsh`（`>=0.4.0-rc.1`）只记录本包开发和测试时基于的 DSH 基线版本（`0.4.0-rc.1`），**只是声明性说明，不是运行时的强制门禁**：演练场代码不会在运行时检查 `engines.dsh`。worker 镜像始终按宿主 `dsh --version` 的实际版本构建。在宿主升级 `dsh` 后，请运行 `dsh-playground image build` 并跑一个最小场景确认功能正常。

配置模型时注意两点：
- API key 用 `env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" }` 传入，或用 `dshHome.files` 写 `$DSH_HOME/.env`。不要在 `.env` 里写 `DSH_HOME`。
- `networkMode: "bridge"` 时，容器里的 `127.0.0.1` 是容器自身。访问宿主机上的本地模型网关请写 `http://host.docker.internal:<端口>`（bridge 模式下 CLI 会自动加 `--add-host host.docker.internal:host-gateway`）。`"host"` 网络模式下 `127.0.0.1` 直接指向宿主机。CLI 不会改写你的 patch 字符串。

<a id="containers-and-runtimes"></a>
## 容器运行时

playground 调用标准的 Docker 兼容子命令（`build`、`run`、`logs`、`inspect`、`image inspect`、`stop`、`rm`），可执行文件和前缀参数来自 `runtime.containerCommand`。`docker/Dockerfile` 基于 `node:24-slim`，通过 `npm install -g` 安装 `pnpm`（构建参数 `PNPM_VERSION`，默认 `12.15.0`）和指定 `DSH_VERSION` 的 `@deepseek-ai/dsh`。

- **Docker** 是经过测试与端到端示例完整验证的运行时。
- **Podman 和 nerdctl** 可以通过 `containerCommand` 指定（例如 `["podman"]` 或 `["nerdctl", "--namespace", "pg"]`）。Rootless Podman 的 UID 映射和部分参数与 Docker 不同，依赖前请先跑 `dsh-playground doctor` 并用最小 target 试跑 `prepare`。

worker 容器以只读根文件系统、`--init`、`--cap-drop ALL`、`no-new-privileges` 运行，在 Linux 上以宿主 UID/GID 运行。只挂载 worker 自身的目录和显式声明的 `mounts`。core 隔离配置（关闭 `hmr` 与 `client-hmr`、设置 `documentsDirectory` 为 `/dsh/documents`）写入 `$DSH_HOME/cordis.patch.yml`（若用户在 `profile.patch` 声明了相同 `id` 的行，则以用户行为准）；用户的 `profile.patch` 行写入 `$DSH_HOME/profiles/web/cordis.patch.yml`。

<a id="contributing"></a>
## 贡献指南

开发环境、测试命令、架构说明和发版流程（`bumpp`、`changelogithub` 与 npm Trusted Publishing）见 [CONTRIBUTING.md](./CONTRIBUTING.md) 与 [docs/architecture.md](./docs/architecture.md)。

---

> [!NOTE]
> dsh-web-profile-playground 是非官方社区项目，与 DeepSeek 无隶属关系。基于 [MIT](./LICENSE) 许可证开源。
