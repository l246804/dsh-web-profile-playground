<div align="center">
  <img src="./docs/assets/logo/logo.svg" width="128" alt="dsh-web-profile-playground logo" />

  <h1>dsh-web-profile-playground</h1>

  <p><strong>在隔离、干净的容器里运行真实的 DeepSeek Harness Web 环境，不影响宿主机上的 DSH。</strong></p>

  <p><a href="./README.md">English</a> · 中文</p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-web-profile-playground"><img src="https://img.shields.io/npm/v/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="npm 版本" /></a>
    <a href="https://github.com/l246804/dsh-web-profile-playground/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/l246804/dsh-web-profile-playground/ci.yml?style=flat-square&label=CI" alt="CI 状态" /></a>
    <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/node-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-1fa669?style=flat-square" alt="Node 版本" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/dsh-%3E%3D0.4.0--rc.1-1f6feb?style=flat-square" alt="dsh 版本" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/npm/l/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="开源许可证" /></a>
  </p>

  <p>
    <a href="#overview">✨ 概览</a> ·
    <a href="#quick-start">🚀 快速开始</a> ·
    <a href="#how-verification-works">🧪 验证技能</a> ·
    <a href="#configuration">⚙️ 配置</a> ·
    <a href="#cli-contract">⌨️ 命令行契约</a> ·
    <a href="#examples">📦 示例</a> ·
    <a href="#containers-and-runtimes">🐳 容器与网络</a>
  </p>
</div>

---

`dsh-web-profile-playground` 在独立容器中启动真实的 DeepSeek Harness（`dsh`）`web` profile，按指定目标预置初始状态，也可以按场景执行检查。演练场只负责准备和停止环境，页面的操作、取证与判定由你或你的智能体完成。

- **不影响宿主机的 DSH 环境**：插件安装、`patch` 修改和会话数据全部留在容器与独立的宿主目录 `<stateDir>/<key>/` 里，不会改动本机正在使用的 `$DSH_HOME` 和已启用的 profile。
- **截图干净、适合分享**：每个工作实例都从全新的用户目录、空白会话记录和独立工作区启动，页面里不会出现宿主机的个人头像、昵称、密钥或历史会话。
- **版本与本机一致**：镜像严格按宿主 `dsh --version` 的版本构建。
- **证据不丢失**：`stop` 保留全部文件，`prepare --reset` 重建前会先把旧实例目录归档。

> [!WARNING]
> **仅限项目内安装，禁止全局安装。** 请用 `pnpm add -D dsh-web-profile-playground` 装进项目，不要用 `npm install -g` 或 `pnpm add -g`，全局安装会让配置文件里的 `import` 解析不到包。运行命令时用 `pnpm exec dsh-wpp ...` 或完整名 `pnpm exec dsh-web-profile-playground ...`，确保执行的是本项目安装的版本。

<a id="overview"></a>
## ✨ 概览

| 概念 | 说明 |
| --- | --- |
| **目标** | 配置文件中 `targets` 下的一个命名初始状态，例如预装哪些插件包、`patch` 怎么改、预置哪些文件、传什么环境变量。 |
| **场景** | 用 `defineScenario` 定义的一项检查，包含 `id`、步骤 `steps`、评分标准 `rubric` 和可选的适用目标限制 `targets`，也可以叠加额外的种子配置字段。 |
| **工作实例** | 一次 `prepare` 启动起来的隔离容器实例。它按配置文件路径、目标和场景三者共同区分，同一目标下不带场景的运行和场景运行是两个不同的实例。 |
| **验证技能** | 随包提供的技能文档，教智能体如何开实例、操作页面、截完整图、查会话证据并给出判定。 |

<a id="quick-start"></a>
## 🚀 快速开始

### 环境要求

| 依赖 | 要求 |
| --- | --- |
| Node.js | `^24.22.3` 或 `>=26.13.1` |
| DeepSeek Harness | 命令行中有 `dsh` 且 `dsh --version` 能输出版本号，或设置 `DSH_BIN` 指定它的路径 |
| 容器运行时 | 默认使用 Docker，也可以在配置里改用 Podman 或 nerdctl |

安装完成后运行 `doctor` 可以自动检查以上全部依赖。

> [!NOTE]
> 下文统一用 `pnpm` 演示命令。用 `npm` 的项目按对应命令替换即可：`pnpm add -D` 换成 `npm install -D`，`pnpm exec` 换成 `npm exec --`。短别名 `dsh-wpp` 与完整名 `dsh-web-profile-playground` 指向同一个程序，可互换使用。

### 1. 安装并建立 `playground/` 目录

建议在项目里单独建一个 `playground/` 目录存放演练场的配置和场景。配置里的状态目录、`.env`、场景匹配规则、插件包路径和素材路径等相对路径，都相对于**配置文件所在目录**解析，与你在哪个终端目录敲命令无关。放进 `playground/` 后，运行状态目录 `playground/.dsh-playground/` 和 `.env` 也会自动收在里面，不会弄乱项目根目录。

在项目根目录执行：

```sh
pnpm add -D dsh-web-profile-playground
mkdir -p playground/scenarios
```

使用 `.ts` 场景文件时建议在项目 `package.json` 里加上 `"type": "module"`，避免 Node 打印 `MODULE_TYPELESS_PACKAGE_JSON` 警告。

新建 `playground/playground.config.ts`，定义两个示例目标 `clean` 和 `local`：

```ts
import { defineConfig } from "dsh-web-profile-playground";

export default defineConfig({
  runtime: { containerCommand: ["docker"] },
  targets: {
    clean: {},
    local: {
      env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" },
      workspace: {
        files: { "README.md": "# Playground 工作区\n" },
      },
      profile: {
        patch: [
          { id: "locale", name: "@deepseek-ai/dsh-client-locale", config: { preference: "zh" } },
        ],
      },
    },
  },
  scenarios: ["./scenarios/*.ts"],
});
```

`clean` 是 `{}` 空白基线，不装插件也不传密钥，适合只测纯界面。`local` 预置了工作区 `README.md`、把界面设为中文，并把宿主的 `DEEPSEEK_API_KEY` 传进容器，适合测模型对话。

如果要跑场景，再新建 `playground/scenarios/hello.ts`：

```ts
import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "hello",
  steps: [
    {
      text: "打开 Web 界面，确认工作区中存在 README.md。",
      screenshot: "after",
    },
  ],
  rubric: "当默认工作区中出现 README.md 时判定通过。",
  targets: ["local"],
});
```

场景里的 `targets` 字段用来限定这个场景允许跑在哪些目标上。这里写 `["local"]` 表示只允许在 `local` 目标上运行，因为 `README.md` 预置在 `local` 里。省略 `targets` 则允许所有目标。

### 2. 手动预览

不带 `--scenario` 的 `prepare` 只应用目标本身的初始状态，不执行场景步骤。它会输出一个带访问令牌的网址，你可以在浏览器里直接打开，自己点页面、装插件、走业务流程。

在项目根目录执行：

```sh
# 首次使用时按宿主 dsh 版本构建一次镜像，之后只有升级 dsh 才需要重新构建
pnpm exec dsh-wpp image build

# 检查环境与镜像是否就绪
pnpm exec dsh-wpp doctor --config playground/playground.config.ts --json

# 在 clean 目标上启动纯界面手动预览
pnpm exec dsh-wpp prepare --target clean --config playground/playground.config.ts --json
```

`local` 目标里写了 `${DEEPSEEK_API_KEY}`，所以在它上面执行任何 `prepare` 都要求宿主先设置这个变量，哪怕你不打算发模型消息。

也可以进入 `playground/` 目录执行，省去 `--config`：

```sh
cd playground
export DEEPSEEK_API_KEY=... # 只有目标里写了 ${DEEPSEEK_API_KEY} 时才需要
pnpm exec dsh-wpp prepare --target local --json
```

浏览器打开返回的 `data.url` 即可操作。用完后停止：

```sh
# 停止 clean 目标的手动预览
pnpm exec dsh-wpp stop --target clean --config playground/playground.config.ts

# 或在 playground/ 目录内一次停止这个状态目录里记录的所有实例
cd playground && pnpm exec dsh-wpp stop --all
```

重建已存在的实例需要加 `--reset`，旧目录会先移到 `.dsh-playground/archive/`。建议在项目 `.gitignore` 里忽略 `playground/.dsh-playground/` 和 `playground/.env`。

### 3. 让智能体独立验证界面

当你刚改完插件界面、还没写正式场景时，可以让智能体自己开一个临时工作实例去点页面验证，不必绑定某个预设场景。前提是**配置里已经定义好目标**。智能体会先读配置确认 `targets` 里的目标名；如果目标不存在或没有合适的目标，会先向你确认用哪个目标或要配什么初始状态，不会擅自编造。

给智能体发一句类似下面的话即可，它会按[验证技能](#how-verification-works)里的临时界面验证模式执行：

```text
读一下 playground/playground.config.ts 确认目标，用 local 目标起一个独立的演练场实例，不带场景。
在插件管理页安装并验证我的插件界面是否正常，截图保存证据，验证完把实例停掉。
```

智能体会用独立的浏览器会话打开实例、逐项操作、截完整图，并核对会话里实际执行的工具调用。验证结束后它会运行 `stop --target <name>` 停止实例。不带 `--scenario` 时只停掉这个不带场景的实例，同目标下的场景实例会继续运行。

### 4. 按场景验证

场景已经定义好步骤和评分标准时，让智能体按技能跑场景即可。你也可以先手动启动实例：

```sh
pnpm exec dsh-wpp prepare --target local --scenario hello --config playground/playground.config.ts --json
```

智能体会读取返回的 `data.scenarioFile` 里的 `steps` 和 `rubric` 逐步执行。`rubric` 只由验证智能体掌握，不会发给被测会话。收集完页面截图和会话证据后，智能体逐项给出 `pass`、`fail` 或 `unverified` 判定结论，并在最后停止实例。

> [!TIP]
> 因为 `local` 引用了 `${DEEPSEEK_API_KEY}`，执行前请先 `export DEEPSEEK_API_KEY=...`（或写入 `playground/.env`）。

<a id="how-verification-works"></a>
## 🧪 验证技能

随包附带的验证技能是一份写给智能体的操作手册，涵盖临时界面验证、场景运行和手动预览三种用法，并说明了完整截图的方法、如何读取当前运行版本的会话证据，以及 `pass`、`fail`、`unverified` 三种判定结论。完整内容可以直接阅读[验证技能](./skills/dsh-web-profile-playground/SKILL.zh.md)。

有两种方式让项目里的智能体用上这份技能：

| 方式 | 做法 | 适合场景 |
| --- | --- | --- |
| **通过 `skills` 工具安装** | 用 [`skills` 工具](https://www.npmjs.com/package/skills) 安装到项目的 `.agents/skills/`。DSH 在项目根目录开启会话时会自动识别它为具名技能。 | 希望智能体按技能名称自动调用，无需每次指定路径。 |
| **用 `read` 工具读取** | 运行 `pnpm exec dsh-wpp skill` 打印路径，让智能体用 `read` 工具读取该文件。 | 零安装、不往项目写技能目录，兼容各种智能体工具。 |

`dsh-wpp skill` 默认输出英文版 `SKILL.md` 的路径，加 `--zh` 输出中文译本 `SKILL.zh.md` 的路径；加 `--json` 返回 JSON 格式，不加则返回纯文本路径。

安装到项目技能目录时，在**项目根目录**执行以下命令，不要加 `-g`：

```sh
# 方式一：从项目已安装的 npm 包同步，推荐这种方式
# --copy 复制真实文件而非软链接，避免清理 node_modules 后链接失效
npx skills sync --copy -y

# 方式二：直接从 GitHub 仓库安装
# -a universal 只写入通用的 .agents/skills/，避免生成几十个其他工具的技能目录
npx skills add l246804/dsh-web-profile-playground --skill dsh-web-profile-playground -a universal -y
```

注意三点：
- 升级 `dsh-web-profile-playground` 后，重跑一次 `npx skills sync --copy -y` 即可更新。
- `skills add` 不要加 `-g`，否则会装到用户全局目录。保留 `-a universal` 可以确保只写入 `.agents/skills/`。
- **不推荐手动去 `node_modules` 里复制文件**：手动复制的副本不会随包升级更新，容易与实际安装的命令行版本脱节。定位随包技能文件时用 `dsh-wpp skill` 最稳妥。

如果希望项目里的智能体每次都记得遵循这份流程，可在项目 `AGENTS.md` 里加一行：

```md
运行或检查演练场场景前，先调用 `dsh-web-profile-playground` 技能，或运行 `dsh-wpp skill` 并用 read 工具读取输出文件。
```

<a id="configuration"></a>
## ⚙️ 配置

### 路径与查找规则

- 默认只在当前终端目录查找名为 `playground.config` 的配置文件（支持常见脚本格式和 JSON、YAML 等数据格式），**不会向上查找父目录**。配置文件不在当前目录时，在子命令后传 `--config <路径>`。
- 配置文件旁边的 `.env` 先读入宿主环境且不覆盖已存在的变量；底层加载器随后还会读取当前工作目录下的 `.env`，同样不会覆盖前面已读入的变量。
- 配置里的 `runtime.stateDir`、`scenarios` 匹配规则、`profile.packages`、`assets` 源路径和 `mounts.source` 等相对路径，都相对于**配置文件所在目录**解析。
- 顶层配置、目标、场景，以及路径与挂载对象，都使用严格字段校验；出现未知字段时，启动前就会报 `CONFIG` 错误并指出具体字段路径。`profile.patch` 行用于覆盖加载器条目，除 `id`、`insert`、`name` 和 `disabled` 之外的自定义覆盖字段会原样透传给该条目。

### 顶层字段

在脚本配置文件里使用 `defineConfig()` 导出，在 JSON 或 YAML 等数据配置文件里直接写同结构的对象即可。场景文件使用脚本模块默认导出，`defineScenario()` 只提供类型提示，导出的是同一个对象：

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `runtime.containerCommand` | `string[]` | 必填 | Docker 兼容的命令数组，如 `["docker"]`、`["podman"]` 或 `["nerdctl", "--namespace", "pg"]`。 |
| `runtime.stateDir` | `string` | `".dsh-playground"` | 存放工作实例状态、日志和归档的宿主目录。 |
| `runtime.networkMode` | `"bridge" \| "host"` | `"bridge"` | 容器网络模式，见[容器与网络](#containers-and-runtimes)。 |
| `targets` | `Record<string, Target>` | 必填 | 目标名称到种子配置的映射，目标名不能为空字符串。 |
| `scenarios` | `string[]` | `[]` | 匹配场景文件的通配符规则，相对于配置文件目录，支持用 `!` 排除文件。 |

### 目标与场景结构

- **目标**：一组可选的种子配置字段，写 `{}` 就是空白基线。
- **场景**：用 `defineScenario({ id, steps, rubric, targets?, ...初始字段 })` 导出。
  - `id`：由小写字母、数字和连字符组成，匹配规则为 `^[a-z0-9-]+$`，且在所有匹配到的场景之间不能重名。
  - `steps`：非空数组，每项为 `{ text, screenshot? }`。`text` 是给验证者的操作说明或发给被测智能体的消息；`screenshot` 可选 `"before"`、`"after"` 或 `"both"`，指定在哪个时机截图。
  - `rubric`：非空字符串，写明看到什么证据算通过、什么算失败。
  - `targets`：可选的目标名数组，限定本场景只能在哪些目标上运行，省略表示不限。

### 种子配置字段

目标与场景共享以下一组可选的种子配置字段：

| 字段 | 结构 | 作用 |
| --- | --- | --- |
| `profile.packages` | `string[]` | 插件 `.tgz` 包路径：相对路径相对于配置文件目录解析，绝对路径直接使用，文件必须已存在，启动时预装到实例里。 |
| `profile.patch` | `PatchRow[]` | 加载器 `patch` 行，每行含 `id` 或 `insert` 列表，可带 `name`、`disabled`、`config`。写入实例的 profile 配置层，使设置页与运行会话一致。 |
| `workspace` | `{ files?, assets? }` | 默认工作区文件，容器内路径为 `/dsh/documents/deepseek-harness/default-workspace`。 |
| `dshHome` | `{ files?, assets? }` | DSH 数据目录 `$DSH_HOME` 下的文件，容器内对应 `/dsh/dsh-home`，可写 `.env` 或 `AGENTS.md`。 |
| `home` | `{ files?, assets? }` | 容器操作系统家目录 `HOME` 下的文件，容器内对应 `/dsh/home`。 |
| `profileHome` | `{ files?, assets? }` | Web 配置目录 `$DSH_HOME/profiles/web` 下的文件，在配置初始化完成后写入。 |
| `env` | `Record<string, string>` | 传给容器的环境变量。值里的 `${VAR}` 会用宿主环境变量替换，变量未设置时报 `CONFIG` 错误。 |
| `mounts` | `{ source, target, readonly? }[]` | 额外目录挂载，`readonly` 默认为 `true`。 |

以下约束都会在启动容器之前校验：
- `files` 的键是相对路径、值是 UTF-8 文本内容；`assets` 的键是相对目标路径、值是源路径字符串或 `{ source, readonly }` 对象，源路径相对于配置文件目录且不能为绝对路径。其中 `readonly` 默认 `false`，只作用于复制进实例的文件。符号链接会被解引用并复制为真实内容。
- 写入文件的相对路径不能越出所属根目录，也不能出现文件与目录路径互相嵌套的情况。同一侧内部或目标与场景之间的文件路径重复、归一化后相同或互相重叠都会报错。
- `dshHome` 和 `profileHome` 下禁止直接写入 `cordis.patch.yml`，请改用 `profile.patch`；`profileHome` 下禁止直接写入 `package.json`，请改用 `profile.packages`。
- `mounts.target` 必须是 `/dsh` 下新建的顶级目录名，如 `/dsh/team-skills`。不能包含子路径、`.`、`..`、`:` 或 `\`，也不能与 `/dsh/documents`、`/dsh/dsh-home`、`/dsh/home`、`/dsh/tmp`、`/dsh/runtime` 这几个内置挂载目录重名。`mounts.source` 和 `assets` 源路径必须是已存在的相对路径，不能是绝对路径，也不能指向根目录 `/` 或配置文件所在目录本身。
- `env` 中名为 `DSH_HOME`、`HOME`、`XDG_RUNTIME_DIR`、`TMPDIR`、`DSH_PORT` 或 `DSH_HOST` 的项一律会被静默忽略而不报错，由演练场使用自身设定的值。其中 `DSH_HOST` 只在 `host` 网络模式下设定。

<a id="merge-rules"></a>
### 合并规则

场景跑在某个目标上时，先应用目标的种子配置，再叠加场景的种子配置：

| 字段 | 合并方式 | 报 `CONFIG` 错误的条件 |
| --- | --- | --- |
| `profile.packages` | 拼接数组并去重。 | 无 |
| `profile.patch` | 相同 `id` 的行由场景行原位替换目标行，没有 `id` 的行按顺序追加。 | 无 |
| `files` / `assets` | 同一目录下互不重叠的路径合并。 | 两侧声明了同一路径，包含 `./a` 与 `a` 归一化后相同的情况，或文件与目录路径互相重叠。 |
| `env` | 不同的键合并。 | 两侧声明了同一个变量名。 |
| `mounts` | 不同的 `target` 合并。 | 两侧声明了同一个 `target`。 |

演练场默认把三项隔离配置写入全局层 `$DSH_HOME/cordis.patch.yml`：关闭 `hmr`、关闭 `client-hmr`，并把 `workspace-controller.documentsDirectory` 设为 `/dsh/documents`。如果你的 `profile.patch` 里声明了相同 `id` 的行，例如为了专门测试热更新，则以你的 `patch` 为准。

如果某个实例的 `state.json` 损坏无法解析，演练场绝不会移动或删除它，加 `--reset` 也一样。命令会报错退出并在 `error.message` 中给出目录路径，请人工检查保留的证据后自行移走或删除该目录。

<a id="cli-contract"></a>
## ⌨️ 命令行契约

### 通用规则

- **带 `--json` 时**：标准输出只输出一行 JSON，参数错误也不例外。成功时退出码为 0，输出 `{ "ok": true, "command": "<name>", "data": ... }`；失败时输出 `{ "ok": false, "command": "<name>", "error": { "code", "message" } }`。处理失败响应时优先读取 `error.code` 和 `error.message` 了解原因，若响应里带有 `data` 则其中包含补充详情。
- **不带 `--json` 时**：标准输出打印可读文本，错误信息写到标准错误输出。
- **帮助与版本**：`--help` 和 `--version` 同时传 `--json` 时仍输出纯文本并以退出码 0 结束，所以解析标准输出 JSON 时不要把 `--help` 和 `--json` 一起传。不带子命令运行会向标准错误输出打印帮助，并以退出码 1 退出；把 `--json` 写在子命令之前会被判为未知参数，在标准输出返回一行 `USAGE` JSON。
- **参数位置**：所有子命令都接受 `--json`，除 `skill` 外还接受 `--config`，这两个选项都必须放在子命令之后。命令解析器在加载配置前检查未知参数、多余的位置参数和 `prepare --target` 缺失；`--port` 取值范围和 `stop` 的 `--target`/`--all` 二选一检查在加载配置后进行。

### 子命令

| 命令 | 必填参数 | 可选参数 | 作用 | `data` 内容 |
| --- | --- | --- | --- | --- |
| `doctor` | 无 | `--config` | 检查 Node 版本、容器命令行工具、宿主 `dsh --version` 以及镜像状态。没有配置文件也能运行，此时默认使用 `["docker"]`。当容器命令与 `dsh` 版本均读取成功时才会追加 `image` 检查项。 | `{ checks: [{ name, ok, detail }] }` |
| `image build` | 无 | `--config` | 按宿主 DSH 版本与机器架构构建镜像 `dsh-web-profile-playground:<版本>-<架构>`。没有配置文件也能运行。 | `{ image }` |
| `skill` | 无 | `--zh`、`--json` | 打印随包验证技能的路径，默认打印英文 `SKILL.md`，加 `--zh` 打印 `SKILL.zh.md`。不需要配置文件也不会启动 Docker，不带 `--json` 时只输出纯路径文本。 | `{ path }` |
| `list` | 无 | `--config` | 列出匹配到的场景和 `stateDir` 下已记录的工作实例，不返回配置文件里的目标列表。 | `{ scenarios: [{ id, file, targets }], workers: [...] }` |
| `prepare` | `--target <名称>` | `--scenario <id>`、`--reset`、`--port <1-65535>`、`--config` | 先校验种子配置，再启动实例并最长等待 120 秒直到网址可访问。省略 `--scenario` 用于手动预览或临时界面验证，已存在的实例需加 `--reset` 重建。 | 见下方 `prepare` 返回字段 |
| `stop` | `--target <名称>` 或 `--all` | `--scenario <id>`、`--config` | 停止并移除容器、标记为 `stopped` 并保留文件。不带 `--scenario` 时只停该目标的无场景实例；`--all` 停 `stateDir` 下记录的所有实例（共用同一 `stateDir` 的多份配置也会一并停掉），遇到个别失败会继续处理其余实例，最后以首个错误退出。重复停止不会报错。 | `{ stopped: [...] }` |

`list` 的 `workers` 每项在工作实例状态字段之外附带 `paths` 对象，里面是对应的宿主路径 `root`、`stateFile`、`logFile`、`home`、`dshHome`、`profileHome`、`documents`、`workspace`、`tmp` 和 `runtime`。`stop` 返回的 `stopped` 每项只包含状态字段：`version`、`key`、`target`、`scenario`、`status`（`preparing`、`running`、`stopped` 或 `failed`）、`containerName`、有值时的 `url` 与 `error`、`createdAt`、`updatedAt`。

### 错误码

| `error.code` | 退出码 | 常见原因 |
| --- | --- | --- |
| `USAGE` | 1 | 加载配置前由命令解析器发现的未知子命令、未知参数或多余位置参数；配置加载后发现的缺少 `stop` 的 `--target`/`--all`、非法 `--port` 值、目标名称不存在（报错信息会列出可用目标）、场景不适用于该目标、未加 `--reset` 重建已存在实例、实例被锁定、同时传 `--target` 和 `--all`，或 `stop` 指定的实例不存在。 |
| `CONFIG` | 1 | 配置文件缺失或校验失败；场景文件缺少默认导出、校验失败、`id` 不存在或重复、`targets` 写了未知目标；路径越界、路径重叠、写入保留文件、挂载冲突；插件包、素材或挂载源路径不存在；`env` 引用了未设置的 `${VAR}`；`state.json` 损坏。 |
| `ENVIRONMENT` | 2 | 容器命令不可运行、读不到 `dsh --version`、镜像缺失或不匹配、`doctor` 检查未通过、profile 初始化容器失败，或 `stop` 无法停止容器等系统级错误。 |
| `START_FAILED` | 2 | 容器在输出网址前退出，或网址在超时时间内没有响应 HTTP。 |
| `INTERNAL` | 1 | 其他未预期异常，完整堆栈信息会输出到标准错误输出。 |

### `prepare` 返回的 `data` 字段

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `key` | `string` | 由配置文件路径、目标和场景 id 计算出的哈希前 12 位十六进制。 |
| `url` | `string` | 宿主可直接访问的完整网址，附带 `?token=...` 访问令牌。 |
| `workspace` | `string` | 默认工作区的宿主路径。 |
| `dshHome` | `string` | 容器 `$DSH_HOME` 对应的宿主目录，里面包含 `profiles/`、`storages/` 和 `.env` 等。 |
| `home` | `string` | 容器操作系统家目录对应的宿主目录。 |
| `profileHome` | `string` | `$DSH_HOME/profiles/web` 对应的宿主目录。 |
| `documents` | `string` | 容器 `/dsh/documents` 挂载点对应的宿主目录。 |
| `stateFile` | `string` | `state.json` 的宿主路径，同目录下还有运行日志 `web.log`。 |
| `scenarioFile` | `string \| null` | 场景文件的绝对路径，不带 `--scenario` 启动的实例一律为 `null`。 |
| `warnings` | `string[]` | 从容器日志尽力收集的启动警告行。为空不代表所有 `patch` 都已生效。 |
| `archiveDir` | `string` | 仅当 `--reset` 归档了旧实例时出现，值为归档目录的路径。 |

<a id="examples"></a>
## 📦 示例

[示例总览](./examples/README.zh.md) 下提供四个可以直接运行的完整示例，每个子目录都可以单独作为一份配置运行：

| 示例 | 演示内容 | 需要模型密钥 | 需要先打包插件 |
| --- | --- | --- | --- |
| [示例 01：手动预览](./examples/01-manual-preview/README.zh.md) | 用 `clean` 和 `seeded` 两个目标对比手动预览效果，涵盖中文界面、权限预设和预置文件。 | 否 | 否 |
| [示例 02：场景基础](./examples/02-scenario-basics/README.zh.md) | 基础场景写法，演示步骤、评分标准、工作区文件预置、截图标记与设置页校验。 | 是 | 否 |
| [示例 03：插件沙箱](./examples/03-plugin-sandbox/README.zh.md) | 用 `profile.packages` 预装插件 `.tgz`，或者在运行中的页面里安装插件。 | 视步骤而定 | 预装时需要 |
| [示例 04：自定义配置](./examples/04-custom-profile/README.zh.md) | 自定义智能体预设、自研工具插件、团队技能只读挂载与插件侧汇总脚本。 | 是 | 是 |

<a id="containers-and-runtimes"></a>
## 🐳 容器与网络

- **运行隔离**：容器以 `--read-only` 只读根文件系统运行，并带有 `--init`、`--cap-drop ALL` 和 `no-new-privileges` 参数。只挂载工作实例自身的目录和你显式声明的 `mounts`，绝不挂载宿主机的 DSH 安装目录、`$DSH_HOME` 或用户家目录。在 Linux 上以宿主机当前用户的 UID 与 GID 运行。
- **网络模式**：
  - **`bridge` 桥接网络**：默认模式。容器 `8080` 端口映射到宿主的 `127.0.0.1:<宿主端口>`，并添加 `host.docker.internal` 指向宿主机。容器里要访问宿主机上的模型网关时写 `http://host.docker.internal:<端口>/v1`，因为容器里的 `127.0.0.1` 指向容器自身而不是宿主机。
  - **`host` 主机网络**：直接使用宿主机网络，`127.0.0.1` 直接指向宿主机。
- **Docker、Podman 与 nerdctl**：Docker 经过完整的端到端测试。Podman 和 nerdctl 可以通过 `runtime.containerCommand` 指定，但非 root 模式下的用户 ID 映射和部分参数与 Docker 不同，建议先运行 `doctor` 并试跑一个最简单的目标。
- **DSH 版本兼容**：`package.json` 中的 `engines.dsh` 只是开发与测试基线的声明，运行时不会拦截其他版本。镜像始终按宿主 `dsh --version` 的实际版本构建。在宿主机升级 `dsh` 后，重新运行一次 `pnpm exec dsh-wpp image build` 并试跑一个简单场景确认兼容性即可。

## 🔗 友情链接

- [LinuxDo - 新的理想型社区](https://linux.do/)
- [dsh-pstack](https://github.com/l246804/dsh-pstack)：把 pstack 的规划、实现、审查与验证工作流带进 DeepSeek Harness 的插件。
- [dsh-patch-pack](https://github.com/l246804/dsh-patch-pack)：面向 DeepSeek Harness 内置插件的集中补丁包，一站式修复兼容性问题并提供轻量优化。

## 🤝 参与贡献

开发环境、检查命令、提交规范与发版流程见[贡献指南](./CONTRIBUTING.zh.md)，内部模块划分见[架构说明](./docs/architecture.zh.md)。

## 📄 许可证

本项目代码与文档基于 [MIT](./LICENSE) 许可证开源 © [leiwang](https://github.com/l246804)。本项目是非官方社区作品，与 DeepSeek 无隶属关系。
