<div align="center">
  <img src="./docs/assets/logo/logo.svg" width="128" alt="dsh-web-profile-playground logo" />

  <h1>dsh-web-profile-playground</h1>

  <p><strong>在隔离、干净的容器里运行真实的 DeepSeek Harness web profile，不影响宿主机上的 DSH 环境。</strong></p>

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
    <a href="#containers-and-runtimes">🐳 容器与网络</a> ·
    <a href="#faq">❓ 常见问题</a>
  </p>
</div>

---

`dsh-web-profile-playground` 在隔离容器中启动真实的 DeepSeek Harness（`dsh`）`web` profile，按目标预置初始状态，也可以按场景驱动验证。演练场负责准备工作实例、查看记录、停止环境和清理磁盘，页面操作、取证与判定由你或你的智能体完成。

- **与宿主机 DSH 隔离**：插件安装、`patch` 修改和会话数据全部留在容器以及宿主机 `<stateDir>/workers/<slug>/` 目录里，宿主机正在使用的 `$DSH_HOME` 和已启用的 profile 不受影响。
- **截图干净、适合分享**：每个工作实例都从全新的用户目录、空白会话记录和独立工作区启动，宿主机的个人头像、昵称、密钥和历史会话不会出现在页面上。
- **版本与宿主一致**：工作实例镜像严格按宿主 `dsh --version` 的版本构建。
- **证据保留**：`stop` 保留磁盘上的全部工作实例文件，`prepare --reset` 在重建前先把旧实例目录归档到 `<stateDir>/archive/<slug>/<timestamp>/`。

> [!IMPORTANT]
> **装在项目里使用。** 用 `pnpm add -D dsh-web-profile-playground` 作为开发依赖安装，确保配置文件能解析到包导入。执行命令用 `pnpm exec dsh-wpp ...`（或完整名 `pnpm exec dsh-web-profile-playground ...`），运行项目安装锁定的版本。全局安装会让 `playground.config.ts` 找不到包导入。

<a id="overview"></a>
## ✨ 概览

| 概念 | 说明 |
| --- | --- |
| **目标**（`targets`） | 一组命名的种子配置：插件包（`profile.packages`）、`patch` 行（`profile.patch`）、文件和环境变量。 |
| **场景**（`defineScenario`） | 一项命名的检查，包含 `id`、`steps` 和 `rubric`，可加上适用的 `targets` 限制以及自身的种子配置字段。 |
| **工作实例** | 一次 `prepare` 启动的隔离容器实例，由配置文件、目标和场景共同确定。目录名和容器名使用可读的 `slug`；同一目标不带场景的运行与它的场景运行是不同的工作实例。 |
| **验证技能** | 随包提供的操作手册，教智能体定位或准备配置与目标、启动工作实例、操作页面、截完整图、读取会话证据并判定 `rubric`。 |

<a id="quick-start"></a>
## 🚀 快速开始

### 环境要求

| 依赖 | 要求 |
| --- | --- |
| Node.js | `^24.22.3` 或 `>=26.13.1` |
| DeepSeek Harness | 命令行中有 `dsh`（`dsh --version` 可执行），或 `DSH_BIN` 指向它的二进制路径 |
| 容器运行时 | 默认 Docker；也可以在 `runtime.containerCommand` 中指定 Podman 或 nerdctl |

只用命令行运行 `dsh-wpp`（`doctor`、`image build`、`prepare`、`list`、`stop`、`clean`）时，只需要以上三项，不需要浏览器工具。装好后运行 `pnpm exec dsh-wpp doctor` 可一次检查以上三项。

由智能体驱动界面验证或运行场景时，使用能在独立会话中打开工作实例、操作页面并截取图片的浏览器工具。检查确实需要时再读取页面结构或观察网络请求。本包要求宿主环境提供这类工具，不安装也不选择具体工具。没有浏览器工具时，改用手动预览：`prepare` 返回 `data.url`，交给你在自己的浏览器中打开。

工作实例默认只监听本机回环地址 `127.0.0.1`；若你的浏览器不在运行 Docker 的宿主机上（例如通过局域网 IP 访问 DSH Web），把 `runtime.publicHost` 设为宿主机的局域网 IP，返回的 `data.url` 即可从局域网其他机器直接打开。

下文示例用 `pnpm`；使用 npm 时把 `pnpm add -D` 换成 `npm install -D`，把 `pnpm exec` 换成 `npm exec --`。

### 1. 安装并建立 `playground/` 目录

把演练场的配置和密钥集中放在项目里的 `playground/` 目录。配置中的相对路径都相对于配置文件所在目录解析，因此状态目录（`.dsh-playground`）和 `.env` 都会留在 `playground/` 内，不会散落到项目根目录。

在项目根目录执行：

```sh
pnpm add -D dsh-web-profile-playground
```

使用 `.ts` 配置或场景文件时，在项目 `package.json` 中设置 `"type": "module"`，避免 Node 打印 `MODULE_TYPELESS_PACKAGE_JSON` 警告。

新建 `playground/playground.config.ts`（`manual` 和 `agent` 是示例目标名，可自行改名）：

```ts
import { defineConfig } from "dsh-web-profile-playground";

// Inject DEEPSEEK_API_KEY only when the host has it; UI-only previews still work without it.
const credential = process.env.DEEPSEEK_API_KEY
  ? { env: { DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY } }
  : {};
const workspace = { files: { "README.md": "# Playground workspace\n" } };

export default defineConfig({
  runtime: { containerCommand: ["docker"] },
  targets: {
    manual: {
      ...credential,
      workspace,
      profile: {
        patch: [
          { id: "locale", name: "@deepseek-ai/dsh-client-locale", config: { preference: "zh" } },
        ],
      },
    },
    agent: {
      ...credential,
      workspace,
      profile: {
        patch: [
          { id: "locale", name: "@deepseek-ai/dsh-client-locale", config: { preference: "zh" } },
          {
            id: "permission",
            name: "@deepseek-ai/dsh-permission-presets",
            config: {
              presets: { unattended: { sandbox: "workspace-write", approval: "never" } },
              defaultPreset: "unattended",
            },
          },
        ],
      },
    },
  },
});
```

两个目标都预置同名工作区 `README.md`，并在宿主设置了 `DEEPSEEK_API_KEY` 时才把密钥传进容器；没有设置密钥时页面照样打开，只是会话缺少模型凭据。`manual` 给手动预览用，把界面切换为中文。`agent` 给智能体自动验证用，额外把权限预设设为 `unattended`，减少会话里等待审批的阻塞。

只声明你需要的 `targets` 和 `scenarios`：上面两个目标只是示例，名称和内容都可以按你的需要增删或修改。`scenarios` 字段省略时默认为 `[]`，有场景需求时再加上。

### 2. 手动预览

不带 `--scenario` 的 `prepare` 只应用目标的种子配置，并在 `data.url` 中返回带访问令牌的网址。它只准备环境、不执行场景步骤，方便你自己点页面走流程。

在项目根目录执行：

```sh
# Build the worker image for your host dsh version (the first build downloads packages and can take several minutes; re-run after upgrading dsh)
pnpm exec dsh-wpp image build

# Check environment, image and config seed readiness
pnpm exec dsh-wpp doctor --config playground/playground.config.ts --json

# Start a manual preview on the manual target
pnpm exec dsh-wpp prepare --target manual --config playground/playground.config.ts --json
```

在浏览器里打开返回的 `data.url` 操作，用完后停止工作实例：

```sh
pnpm exec dsh-wpp stop --target manual --config playground/playground.config.ts
```

日常使用的注意点：

- 需要在会话里对话时，先设置 `DEEPSEEK_API_KEY`（`export DEEPSEEK_API_KEY=...` 或写进 `playground/.env`）。配置在加载时读取宿主环境变量，因此设置好密钥后需要用 `--reset` 重建。纯界面点击不需要密钥。
- 重建已存在的工作实例需要加 `--reset`，它会把旧实例目录归档到 `<stateDir>/archive/<slug>/<timestamp>/`。用 `prepare --reuse` 可以不重启、不重新写入种子配置，直接返回正在健康运行的手动实例的网址。既不带 `--reuse` 也不带 `--reset` 时，已有实例会以 `USAGE` 失败。配置、种子或环境变量变化后需要 `--reset`，因为复用会保留旧实例。把 `playground/.dsh-playground/` 和 `playground/.env` 加进项目的 `.gitignore`。
- 同时传入 `--reuse` 和 `--reset` 时以 `--reset` 为准，响应会在 `warnings` 中带一条警告。`--reuse` 只适用于不带 `--scenario` 的手动运行。
- 不传 `--config` 时，CLI 只在当前工作目录查找名为 `playground.config` 的脚本模块，不向上级目录也不向子目录查找；配置在 `playground/` 下时，用 `--config playground/playground.config.ts` 或下一节的 `package.json` 脚本指定。

### 3. 在项目脚本里封装启停

可以把 `prepare` 和 `stop` 封装成成对的项目脚本，避免每次重复敲 `--config`。下面以 `package.json` 中的 `scripts` 为例演示写法；在你的项目里，任务或脚本具体定义在哪里、用哪个命令运行，以项目实际的工程配置和任务运行器约定为准。

添加一组成对、接收相同参数的启动与停止脚本：

```json
{
  "scripts": {
    "playground:image": "dsh-wpp image build",
    "playground:doctor": "dsh-wpp doctor --config playground/playground.config.ts",
    "playground:prepare": "dsh-wpp prepare --config playground/playground.config.ts",
    "playground:stop": "dsh-wpp stop --config playground/playground.config.ts"
  }
}
```

上面示例通过 `pnpm run` 运行时会把项目的 `node_modules/.bin` 加入 `PATH`，脚本里可直接调用 `dsh-wpp`。启动和停止传同样的参数成对使用：

```sh
# Manual preview: start manual and stop manual
pnpm run playground:prepare --target manual
pnpm run playground:stop --target manual

# Scenario run: start and stop with the same --scenario
pnpm run playground:prepare --target agent --scenario hello
pnpm run playground:stop --target agent --scenario hello

# Stop every worker in stateDir
pnpm run playground:stop --all
```

也可以为常用目标再写一组快捷脚本，让启动和停止共用同一个固定的 `--target`：

```json
{
  "scripts": {
    "playground:manual": "dsh-wpp prepare --target manual --config playground/playground.config.ts",
    "playground:open": "dsh-wpp prepare --target manual --reuse --config playground/playground.config.ts",
    "playground:manual:stop": "dsh-wpp stop --target manual --config playground/playground.config.ts",
    "playground:agent": "dsh-wpp prepare --target agent --config playground/playground.config.ts",
    "playground:agent:stop": "dsh-wpp stop --target agent --config playground/playground.config.ts",
    "playground:stop": "dsh-wpp stop --all --config playground/playground.config.ts"
  }
}
```

`playground:open` 复用正在健康运行的手动实例并再次打印网址。需要重建时传 `--reset`，例如 `pnpm run playground:open --reset`；同时传入时 `--reset` 优先于 `--reuse`。

通用的 `playground:prepare` 和 `playground:stop` 不写死 `--target`，由调用方按次传入。调用固定了 `--target` 的快捷脚本时，按脚本设定的目标使用，避免跨运行器依赖重复传参覆盖行为。

使用脚本时的注意事项：

- **按运行器的约定透传参数。** 上面示例用的 `pnpm` 在脚本名后直接追加参数即可（`pnpm run playground:prepare --target manual`）；多传一层 `--` 分隔符会把字面 `--` 交给 `dsh-wpp` 并报 `USAGE`。使用其他任务运行器时，按其文档的参数透传约定执行。
- **引用本地源码打出的安装包时先打包。** 当 `profile.packages` 指向从源码构建出的 `.tgz` 时，在脚本里把项目的构建或打包命令串在 `dsh-wpp prepare` 前面。`prepare` 只检查 `.tgz` 文件存在，不比较它是否比源码新；改了代码后重新打包并用 `--reset` 重跑。
- **通过脚本调用时正确读取 JSON 输出。** 任务运行器可能在脚本输出 JSON 之前，先往标准输出打印自己的命令回显或提示信息。程序解析 `--json` 时提取其中的 JSON 对象行，或直接用 `pnpm exec dsh-wpp ... --json` 调用。

### 4. 让智能体做临时界面验证

刚改完插件界面、还没写场景时，可以让智能体在临时工作实例里直接验证。智能体会从配置的 `targets` 中挑选目标，需要新增目标时先征得你的同意。

给智能体发一段这样的提示词：

> 读一下 playground/playground.config.ts 确认目标，用 agent 目标起一个独立的演练场实例，不带场景。在插件管理页安装并验证我的插件界面是否正常，截图保存证据，验证完把实例停掉。

智能体会按[验证技能](#how-verification-works)的临时界面验证模式执行：用自己的浏览器会话驱动页面、截完整图、核对会话里的实际工具调用，并在结束时停止它启动的这个工作实例。

### 5. 按场景验证（按需）

场景是可选的扩展。需要按固定步骤和判定标准验证时，先建 `playground/scenarios/` 目录：

```sh
mkdir -p playground/scenarios
```

新建 `playground/scenarios/hello.ts` 定义一个场景：

```ts
import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "hello",
  steps: [
    {
      text: "Open the Web UI and confirm README.md is present in the workspace.",
      screenshot: "after",
    },
  ],
  rubric: "Pass when README.md appears in the default workspace.",
  targets: ["agent"],
});
```

场景的 `targets` 列表限定它允许在哪些目标上运行。这里写 `["agent"]` 把 `hello` 绑定到预置了 `README.md` 和无人值守权限的目标；省略 `targets` 则允许在任意目标上运行。

再在 `playground/playground.config.ts` 的 `defineConfig({...})` 里加一行 `scenarios: ["./scenarios/*.ts"]`。`scenarios` 匹配脚本模块文件，每个场景文件默认导出 `defineScenario({...})`。

场景已经写好 `steps` 和 `rubric` 时，直接交给智能体执行：

> 使用 dsh-web-profile-playground 技能在 agent 目标上运行 hello 场景，结合会话证据和界面证据逐项判定 rubric，并附上截图汇报结论。

智能体会运行 `prepare --target agent --scenario hello --config playground/playground.config.ts --json` 启动实例，从 `data.scenarioFile` 读取 `steps` 和 `rubric`，把步骤提示词发给被测会话（`rubric` 只留在验证智能体手里），在停止工作实例前给每一项 `rubric` 判 `pass`、`fail` 或 `unverified`。`hello` 跑在 `agent` 上，运行前需要配好 `DEEPSEEK_API_KEY`。

<a id="how-verification-works"></a>
## 🧪 验证技能

随包附带的验证技能是一份自包含的操作手册，涵盖定位或准备配置与目标、临时界面验证、场景运行和手动预览四种入口，以及完整截图、读取当前运行 DSH 版本的会话证据和 `pass`、`fail`、`unverified` 判定结论的方法。完整内容见[验证技能](./skills/dsh-web-profile-playground/SKILL.zh.md)。

验证技能随 `dsh-web-profile-playground` npm 包一起分发。你可以用通用的 [`skills` CLI](https://www.npmjs.com/package/skills) 安装受管理的副本，也可以直接从已安装的包里读取随包文件。

| 方式 | 做法 | 适合场景 |
| --- | --- | --- |
| **用 `skills` CLI 安装** | 用 [`skills` CLI](https://www.npmjs.com/package/skills) 安装到项目的 `.agents/skills/` 目录，来源记录在 `skills-lock.json` 中。 | 希望智能体按技能名称调用，并通过锁文件统一升级的团队。 |
| **用 `read` 工具读取** | 运行 `pnpm exec dsh-wpp skill` 打印随包技能文件路径，让智能体读取该文件。 | 兼容各类智能体环境，且不往技能目录写文件。 |

在**项目根目录**执行以下命令，用 `skills` CLI 安装：

```sh
# Option 1 (recommended): sync from the npm package installed in project dependencies
# --copy writes real files so links survive cleaning node_modules
npx skills sync --copy -a universal -y

# Option 2: install from the GitHub repository
npx skills add l246804/dsh-web-profile-playground --skill dsh-web-profile-playground -a universal -y
```

用 `skills` CLI 安装时，`-a universal` 指向项目根目录下通用的 `.agents/skills/` 目录。`skills sync` 扫描已安装依赖中的随包技能并复制到位，来源记录在 `skills-lock.json` 里；升级 `dsh-web-profile-playground` 后，重跑 `npx skills sync --copy -a universal -y` 即可更新副本。不想维护副本时，用 `dsh-wpp skill` 定位包内文件直接读取，读到的内容始终与当前安装的包版本一致。

`dsh-wpp skill` 默认打印英文 `SKILL.md` 的路径，加 `--zh` 打印中文 `SKILL.zh.md` 的路径；默认输出纯文本路径，加 `--json` 输出 JSON。

要让项目里的智能体主动用上这份技能，在项目 `AGENTS.md` 里加一条上下文指针：

> 初始化或修改演练场配置、运行场景、验证插件界面或打开手动预览前，先调用 `dsh-web-profile-playground` 技能；也可以用 `dsh-wpp skill` 获取路径并用 read 工具读取该文件。

<a id="configuration"></a>
## ⚙️ 配置

### 路径与查找规则

- 配置文件写成脚本模块，默认导出 `defineConfig({...})`，可直接使用 `import` 和条件表达式组织种子配置。可加载的脚本扩展名列表可通过 `dsh-wpp --help` 或配置报错提示查看。
- 不传 `--config` 时，CLI 只在当前工作目录查找名为 `playground.config` 的脚本模块，不向上级目录也不向子目录查找。配置文件在别处时，在子命令后传 `--config <path>`。
- `.env` 分两次读取：先读配置文件旁边的 `.env`，再由配置加载器读当前工作目录的 `.env`。两次都只补齐尚未设置的环境变量，保留已存在的值。
- 配置里的相对路径（`runtime.stateDir`、`scenarios`、`profile.packages`、`assets` 源路径、`mounts.source`）都相对于配置文件所在目录解析。
- 配置、目标、场景以及路径与挂载对象遇到未知字段时报 `CONFIG` 并指出字段路径。每条 `profile.patch` 行需包含 `id` 或非空 `insert` 列表；`config`、`disabled`、`name` 等其余条目字段原样透传给加载器条目。

### 顶层字段

在脚本配置文件里默认导出 `defineConfig({...})`：

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `runtime.containerCommand` | `string[]` | 必填 | Docker 兼容的命令数组，如 `["docker"]`、`["podman"]` 或 `["nerdctl", "--namespace", "pg"]`。 |
| `runtime.stateDir` | `string` | `".dsh-playground"` | 存放工作实例、锁文件和历史归档的宿主目录。 |
| `runtime.networkMode` | `"bridge" \| "host"` | `"bridge"` | 容器网络模式，见[容器与网络](#containers-and-runtimes)。 |
| `runtime.publicHost` | `string` | `"127.0.0.1"` | 返回给浏览器的访问地址主机名或本机网卡 IP，不带端口、协议或路径，见[局域网直接访问](#public-host)。 |
| `targets` | `Record<string, Target>` | 必填 | 目标名称到目标种子配置的映射，目标名不能为空字符串。 |
| `scenarios` | `string[]` | `[]` | 匹配场景脚本模块的通配符规则（支持用 `!` 排除），相对于配置文件目录解析。 |

### 目标与场景结构

场景脚本模块默认导出 `defineScenario({...})` 对象（`defineScenario()` 提供类型提示）：

- **目标**：一组可选的种子配置字段，`{}` 即空种子配置。
- **场景**：`defineScenario({ id, steps, rubric, targets?, ...seed })`。
  - `id`：由小写字母、数字和连字符组成（`^[a-z0-9-]+$`），在所有匹配到的场景之间唯一。
  - `steps`：非空数组，每项为 `{ text, screenshot? }`。`text` 是给验证智能体的界面操作说明或发给被测会话的消息；`screenshot` 可选 `"before"`、`"after"` 或 `"both"`。
  - `rubric`：非空字符串，写明判定通过或失败的证据标准。
  - `targets`：可选的目标名列表，限定本场景允许在哪些目标上运行，省略时允许全部目标。

### 种子配置字段

目标与场景接受同一组可选种子配置字段：

| 字段 | 结构 | 作用 |
| --- | --- | --- |
| `profile.packages` | `string[]` | 预装进 profile 的插件 `.tgz` 安装包，使用已存在的绝对路径或相对配置文件目录的路径。 |
| `profile.patch` | `PatchRow[]` | 加载器 `patch` 行，含 `id` 或 `insert` 列表，以及 `name`、`disabled`、`config` 等覆盖字段。写入 profile patch 层，使设置页与会话读取一致。 |
| `workspace` | `{ files?, assets? }` | 默认工作区文件（容器内为 `/dsh/documents/deepseek-harness/default-workspace`）。 |
| `dshHome` | `{ files?, assets? }` | DSH 数据目录 `$DSH_HOME` 下的文件（容器内为 `/dsh/dsh-home`），如 `.env` 或 `AGENTS.md`。 |
| `home` | `{ files?, assets? }` | 容器操作系统家目录 `HOME` 下的文件（容器内为 `/dsh/home`）。 |
| `profileHome` | `{ files?, assets? }` | `web` profile 目录 `$DSH_HOME/profiles/web` 下的文件，在 profile 初始化完成后写入。 |
| `env` | `Record<string, string>` | 传给容器的环境变量。值里的 `${VAR}` 由宿主环境变量替换，宿主未设置该变量时报 `CONFIG`；只想在宿主设置了凭据时才传入时，在脚本配置里按环境变量是否设置条件写入对应 `env` 键（参照[快速开始](#quick-start)示例）。 |
| `mounts` | `{ source, target, readonly? }[]` | 额外绑定挂载，`readonly` 默认为 `true`。 |

以下校验在启动任何容器之前完成：

- `files` 把相对路径映射为 UTF-8 文本。`assets` 把相对目标路径映射为源路径字符串或 `{ source, readonly }`，其中 `readonly` 默认为 `false`，设为 `true` 时把复制进工作实例的文件设为磁盘只读。符号链接按真实内容复制为普通文件或目录；要测试软链接预览，在 `prepare` 之后用会话命令或容器内 `ln -s` 创建。
- 写入的目标路径留在所属种子根目录内；同一路径归一化后相同（如 `./a` 与 `a`）、文件与父目录互相嵌套，或在目标和场景的 `files` 与 `assets` 之间重复声明，都会报错。
- `cordis.patch.yml`（在 `dshHome` 和 `profileHome` 下）请用 `profile.patch` 配置，`package.json`（在 `profileHome` 下）请用 `profile.packages` 管理；直接通过 `files` 或 `assets` 写这些保留文件名会被拒绝。
- `mounts.target` 是 `/dsh` 下新建的顶级目录，如 `/dsh/team-skills`，不与内置挂载（`/dsh/documents`、`/dsh/dsh-home`、`/dsh/home`、`/dsh/tmp`、`/dsh/runtime`）重名，且不含子路径段、`.`、`..`、`:` 和 `\`。`mounts.source` 与 `assets` 源路径是已存在的相对路径，且不等于 `.`（配置目录本身）或 `/`。
- 容器运行环境变量（`DSH_HOME`、`HOME`、`XDG_RUNTIME_DIR`、`TMPDIR`、`DSH_PORT`、`DSH_HOST`）归演练场管理：`env` 中同名项会被静默忽略，`prepare` 会写入自己的值（其中 `DSH_HOST` 只在 `host` 网络模式写入）。

<a id="merge-rules"></a>
### 合并规则

场景跑在某个目标上时，先应用目标的种子配置，再叠加合并场景的种子配置：

| 字段 | 合并规则 | 冲突（报 `CONFIG`）条件 |
| --- | --- | --- |
| `profile.packages` | 拼接并去重。 | — |
| `profile.patch` | 场景行 `id` 与目标行相同时原位替换，无 `id` 的行按顺序追加。 | — |
| `files` / `assets` | 同一根目录下互不重叠的路径合并。 | 两侧声明了归一化后相同的路径或文件与目录重叠的路径。 |
| `env` | 互不相同的键合并。 | 两侧声明了同一个键。 |
| `mounts` | 不同 `target` 值合并。 | 两侧声明了同一个 `target`。 |

演练场把隔离基线写入全局层 `$DSH_HOME/cordis.patch.yml`：禁用 `hmr` 和 `client-hmr`，并把 `workspace-controller.documentsDirectory` 指向 `/dsh/documents`。当你的 `profile.patch` 声明了相同 `id` 的行（例如专门测试热更新）时，你的行会替换对应的那条基线。

<a id="cli-contract"></a>
## ⌨️ 命令行契约

### 通用规则

- **带 `--json` 时**：标准输出为一行 JSON，参数错误也一样。成功返回 `{ "ok": true, "command": "<name>", "data": ... }`，退出码为 0；失败返回 `{ "ok": false, "command": "<name>", "error": { "code", "message" } }`，携带附加信息的失败会额外带 `data` 字段，例如 `doctor` 失败的 `data.checks` 和 `stop --all` 部分失败的 `data.stopped`。
- **不带 `--json` 时**：标准输出打印可读文本，错误信息写到标准错误。
- **`--help`、`--version` 与无参数运行**：`--help` 和 `--version` 即使与 `--json` 同传也输出纯文本并以退出码 0 结束。不带子命令运行时把帮助写到标准错误并以退出码 1 结束。把 `--json` 和 `--config` 放在子命令之后，因为写在子命令前会被当成根选项解析（`--json` 写在子命令前会报未知参数，返回 `USAGE` JSON）。
- **选项支持范围**：所有子命令都支持 `--json`，除 `skill` 外的子命令支持 `--config`。每个子命令的确切选项可运行 `<子命令> --help` 查看。

### 子命令

| 命令 | 必填参数 | 可选参数 | 作用 | `data` 内容 |
| --- | --- | --- | --- | --- |
| `doctor` | — | `--config` | 检查 Node（`engines.node`）、容器命令行、宿主 `dsh --version` 和镜像就绪状态；找到或加载到配置文件时额外检查 `config` 项：加载全部匹配场景，并静态校验每个目标与场景种子（含合并场景后）的 `profile.packages` 文件、`assets` 源、`mounts.source` 和 `env` 中的 `${VAR}` 是否就绪，不启动容器、不写工作目录。没有配置时用 `["docker"]` 运行。容器命令和 `dsh --version` 都成功后再执行 `image` 检查。 | `{ checks: [{ name, ok, detail }] }` |
| `image build` | — | `--timeout <seconds>`、`--config` | 按宿主 `dsh --version` 构建镜像 `dsh-web-profile-playground:<host-dsh-version>-<arch>`。不需要配置文件即可运行。构建输出实时写到标准错误，带 `--json` 时也一样，标准输出仍是一行 JSON。`--timeout` 默认 30 分钟（首次构建要下载系统包和 npm 包，可能耗时很久）；构建超过时限时以 `ENVIRONMENT` 失败，`error.message` 以 `image build timed out after <n>s` 开头。 | `{ image }` |
| `skill` | — | `--zh`、`--json` | 打印随包技能路径（默认 `SKILL.md`，加 `--zh` 为 `SKILL.zh.md`），默认输出纯文本，加 `--json` 输出 `{ path }`。不需要配置文件或容器运行时。 | `{ path }` |
| `list` | — | `--config` | 列出匹配到的场景和 `workers/` 下记录的工作实例。配置的目标列表在配置文件 `targets` 里查看。 | `{ scenarios: [{ id, file, targets }], workers: [...] }` |
| `prepare` | `--target <name>` | `--scenario <id>`、`--reuse`、`--reset`、`--port <1-65535>`、`--config` | 校验种子配置、启动工作实例，最长等待 120 秒直到 HTTP 可访问。临时界面检查或手动预览省略 `--scenario`。加 `--reuse` 时，记录为运行中的手动实例若容器确实在运行且记录的网址能响应 HTTP，命令直接返回同一网址，不重启也不重新写入种子；`--reuse` 只适用于不带 `--scenario` 的运行，实例不可复用或 `--port` 与网址端口不一致时以 `USAGE` 失败。重建已存在的实例需加 `--reset`：它先停止旧容器，再把旧目录归档到 `<stateDir>/archive/<slug>/<timestamp>/`；同时传入 `--reuse` 和 `--reset` 时以 `--reset` 为准，并在 `warnings` 中加入一条警告。同一 `slug` 已属于另一个配置文件时报 `USAGE`，需要给两份配置改用不同的 `stateDir`。 | 见下方 `prepare` 字段表 |
| `stop` | `--target <name>` 或 `--all` | `--scenario <id>`、`--config` | 停止并移除容器、标记为 `stopped` 并保留磁盘文件，重复执行也成功。`--target` 不带 `--scenario` 时只停该目标的无场景实例。`--all` 停止 `workers/` 下记录的所有实例（共用同一 `stateDir` 的多份配置共享 `--all`），个别失败时继续处理其余实例，最后以首个错误退出，`--json` 的失败输出附带已成功停止的 `data.stopped`。 | `{ stopped: [...] }` |
| `clean` | `--archived` 或 `--stopped` | `--config` | `--archived` 删除 `<stateDir>/archive/` 下的每个 `<slug>` 归档桶目录并在 `removed` 中返回其路径；`--stopped` 移除 `workers/` 下状态为 `stopped` 或 `failed` 的工作实例目录，跳过 `running`、`preparing` 实例和损坏的 `state.json`，保留 `.locks/` 下的锁文件。两个选项必须二选一。 | `{ removed: string[] }` |

`prepare` 创建的工作实例使用可读的 `slug`：不带场景时是 `<target>`，带场景时是 `<target>--<scenarioId>`，目标名或场景 id 含特殊字符时会被清洗并追加短哈希后缀防碰撞。磁盘目录是 `<stateDir>/workers/<slug>/`，容器名是 `dsh-playground-<slug>`，`docker ps` 和 `state.json` 都能直接看出目标和场景。

`list` 返回的 `workers` 每项在状态字段外附带 `paths`（宿主路径 `slug`、`root`、`stateFile`、`logFile`、`home`、`dshHome`、`profileHome`、`documents`、`workspace`、`tmp`、`runtime`、`lockFile`），且只扫描 `workers/` 下的目录。记录里的 `status` 为 `"running"` 只代表上次检查时还在运行，容器之后可能已经退出。`stop` 返回的 `stopped` 每项只含状态字段：`slug`、`configFile`、`target`、`scenario`、`status`（`preparing`、`running`、`stopped` 或 `failed`）、`containerName`、可选的 `url`、`error` 与 `archivedAt`、`createdAt` 和 `updatedAt`。归档目录里的 `state.json` 写为 `stopped` 并记录 `archivedAt`。`state.json` 不含版本号字段，也不做旧格式迁移：形状不符时按损坏状态报错，清理该目录或重新 `prepare --reset` 即可。

`doctor` 失败时 `error.message` 形如 `doctor checks failed: ...`，响应总是带 `data.checks`：只有 `config` 项失败时 `error.code` 为 `CONFIG`、退出码 1；其他环境检查有失败时 `error.code` 为 `ENVIRONMENT`、退出码 2。

损坏的 `state.json` 永远不会被移动或删除，加 `--reset` 也一样：命令以 `CONFIG` 报错退出，并在 `error.message` 中给出目录路径。请先检查保留的证据，再自行移走或删除该目录。

### 错误码

用 `error.code` 决定处理方式，具体涉及的参数、字段或路径看 `error.message`。

| `error.code` | 退出码 | 发生阶段与处理方法 |
| --- | --- | --- |
| `USAGE` | 1 | 命令参数解析失败，或已加载的配置拒绝了这次请求（选项或取值错误、缺少 `--target`、目标名不存在、场景不允许在该目标运行、实例已存在但未加 `--reuse` 或 `--reset`、无法复用如 `--reuse` 与 `--scenario` 同传、实例已停止或网址无响应、`--port` 与现有网址端口不一致、同一 `slug` 已属于另一个配置文件、实例被锁定，或 `stop`/`clean` 的选项组合不对）。`error.message` 说明具体原因，并在相关时列出合法目标；修正参数或与用户确认目标后重试。 |
| `CONFIG` | 1 | 配置、场景脚本模块或 `state.json` 加载或校验失败，种子引用（插件包、素材、挂载源或 `${VAR}`）解析不到，或 `doctor` 的 `config` 检查项失败。按 `error.message` 指出的文件或变量修复，或询问用户；损坏的 `state.json` 按上文规则处理。 |
| `ENVIRONMENT` | 2 | 容器命令行、宿主 `dsh --version`、工作实例镜像、profile 初始化或停止容器失败。先运行 `doctor --json` 看哪一项检查未通过；镜像缺失或版本不匹配时运行 `image build`。 |
| `START_FAILED` | 2 | 容器在输出网址前退出，或网址在超时时间内未响应 HTTP。`web.log` 记录启动阶段日志；运行期错误看页面会话或用容器 CLI 的 `logs <containerName>`。 |
| `INTERNAL` | 1 | 未预期异常。把 `error.message` 和标准错误上的堆栈信息报告给用户。 |

### `prepare` 返回的 `data` 字段

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `slug` | `string` | 工作实例的可读标识：不带场景时为 `<target>`，带场景时为 `<target>--<scenarioId>`；特殊字符会被清洗并追加短哈希后缀。 |
| `target` | `string` | 目标名称。 |
| `scenario` | `string \| null` | 场景 id；不带场景运行时为 `null`。 |
| `url` | `string` | 宿主可访问的完整网址，含 `?token=...` 访问令牌。 |
| `home` | `string` | 容器操作系统家目录对应的宿主目录。 |
| `dshHome` | `string` | 容器 `$DSH_HOME` 对应的宿主目录。 |
| `profileHome` | `string` | `$DSH_HOME/profiles/web` 对应的宿主目录。 |
| `workspace` | `string` | 默认工作区的宿主路径。 |
| `documents` | `string` | 挂载到容器 `/dsh/documents` 的宿主目录。 |
| `stateFile` | `string` | `state.json` 的宿主路径（同目录下有 `web.log`）。 |
| `scenarioFile` | `string \| null` | 场景文件的绝对路径；不带场景运行时为 `null`。 |
| `reused` | `boolean` | 通过 `--reuse` 复用已有运行中手动实例时为 `true`；启动或重建实例时为 `false`。 |
| `warnings` | `string[]` | 从容器日志尽力收集的启动警告行，以及选项优先级警告，例如同时传入 `--reuse` 和 `--reset`。列表为空时，仍建议在页面或会话里确认 `patch` 已生效。 |
| `archiveDir` | `string` | 仅当 `--reset` 归档了旧实例目录时出现。 |

<a id="examples"></a>
## 📦 示例

[示例总览](./examples/README.zh.md)下有四个可以直接运行的完整项目，每个目录都是一份独立配置：

| 示例 | 演示内容 | 需要模型密钥 | 需要先打包插件 |
| --- | --- | --- | --- |
| [示例 01：手动预览](./examples/01-manual-preview/README.zh.md) | 用 `clean` 和 `seeded` 目标做手动预览（中文界面、权限预设、预置文件），演示对称的 `prepare` 与 `stop` 及脚本封装。 | 对话时需要 | 否 |
| [示例 02：场景基础](./examples/02-scenario-basics/README.zh.md) | 基础场景写法：步骤、rubric、工作区种子配置、截图标记与设置页检查。 | 是 | 否 |
| [示例 03：插件沙箱](./examples/03-plugin-sandbox/README.zh.md) | 通过 `profile.packages` 预装插件 `.tgz`，或在运行中的页面里安装插件。 | 视步骤而定 | 预装时需要 |
| [示例 04：自定义 profile](./examples/04-custom-profile/README.zh.md) | 自定义智能体预设、自研工具插件、团队技能只读挂载与插件侧报告脚本。 | 是 | 是 |

<a id="containers-and-runtimes"></a>
## 🐳 容器与网络

- **隔离**：容器以只读根文件系统运行（`--read-only`），带 `--init`、`--cap-drop ALL` 和 `no-new-privileges` 参数，在 Linux 上以宿主机当前用户的 UID/GID 运行。挂载仅限工作实例自身的目录和你显式声明的 `mounts`，宿主机的 DSH 安装目录、`$DSH_HOME` 和用户家目录都在容器之外。
- **网络模式**：
  - `bridge`（默认）：把容器 `8080` 端口映射到 `127.0.0.1:<宿主端口>`，并添加指向宿主机的 `host.docker.internal`。容器要访问监听在宿主机端口上的模型网关时，在 `profile.patch` 里写 `http://host.docker.internal:<端口>/v1`，因为容器里的 `127.0.0.1` 指向容器自身。
  - `host`：使用宿主机网络，`127.0.0.1` 直接指向宿主机。
- **Docker、Podman 与 nerdctl**：Docker 经过端到端测试。可以在 `runtime.containerCommand` 中指定 Podman 或 nerdctl；非 root 用户 ID 映射和部分参数与 Docker 不同，建议先运行 `doctor` 并试跑一个最简目标。
- **DSH 版本兼容**：`package.json` 里的 `engines.dsh` 记录开发与测试使用的基线版本，运行时不会拦截其他版本。镜像始终与宿主 `dsh --version` 保持一致。升级宿主 `dsh` 后，执行一次 `pnpm exec dsh-wpp image build` 并试跑一个简单场景确认兼容性。

<a id="public-host"></a>
### 局域网直接访问

默认 `runtime.publicHost` 是 `127.0.0.1`，容器只发布到运行 Docker 的宿主机的回环地址，所以只有那台宿主机上的浏览器能打开 `data.url`。

把 `runtime.publicHost` 设为宿主机的局域网 IP（例如 `192.168.1.10`，只接受主机名或 IP 字面量，不带端口、协议或路径）后：

- `bridge` 模式把端口发布为 `192.168.1.10:<宿主端口>:8080`，只绑定这块网卡，不绑 `0.0.0.0`。
- `host` 模式把容器内监听地址设为 `publicHost`，监听宿主端口。
- `docker run` 额外传入 `--public-url http://192.168.1.10:<宿主端口>/` 和 `--trusted-host 192.168.1.10`，由容器入口透传给 `dsh web`；`prepare` 返回的 `data.url` 直接可用，页面与 `/api` 请求都通过 DSH 的 Host/Origin 信任检查。

改完配置后用 `prepare --reset` 重建工作实例，让新的监听地址和端口发布生效。

这是把带访问令牌的页面通过普通 HTTP 暴露到局域网：只在可信网络上开启，不要把 `data.url` 分享给不可信的人，用完立即 `stop`。

<a id="faq"></a>
## ❓ 常见问题

<details>
<summary><strong>浏览器在其他机器上打不开 `data.url`（链接是 `127.0.0.1`）</strong></summary>

参见[局域网直接访问](#public-host)。把 `runtime.publicHost` 设为宿主机局域网 IP，再执行：

```sh
pnpm exec dsh-wpp prepare --target manual --config playground/playground.config.ts --reset --json
```

新网址可从同一局域网打开；浏览器与宿主机不在同一网络时需要自行转发端口。这是明文 HTTP 加访问令牌，只在可信网络上使用，不要分享给不可信的人，用完停止工作实例。

</details>

<details>
<summary><strong>`prepare` 报找不到插件安装包，或 `doctor` 的 `config` 项失败</strong></summary>

种子引用校验见[配置](#configuration)。先生成 `profile.packages` 所需的 `.tgz`，再运行 `pnpm exec dsh-wpp doctor --config playground/playground.config.ts --json`；可选 `${VAR}` 只在宿主变量存在时写入，必填值放在宿主环境或配置旁的 `.env`。

不要把密钥写进提交到版本库的配置、输出、日志、截图或回复，也不要读取 `$DSH_HOME/.credentials.yaml` 获取密钥。把宿主凭据或个人网关地址传入工作实例前先征得同意，个人路径不要写进共享配置。

</details>

<details>
<summary><strong>`image build` 报 `~/.docker/buildx` 只读，或 `pnpm install` 报 `ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK` 只读</strong></summary>

这是运行环境（容器或沙箱）把 `$HOME/.docker` 或 `XDG_RUNTIME_DIR`（`/run/user/...`）挂成只读造成的。演练场不修改宿主权限；在受限 shell 里手动运行时，把 `DOCKER_CONFIG` 和 `XDG_RUNTIME_DIR` 指向可写目录，或在普通宿主机终端里执行这些命令：

```sh
mkdir -p .tmp/xdg-runtime && chmod 700 .tmp/xdg-runtime
export XDG_RUNTIME_DIR="$PWD/.tmp/xdg-runtime"
export DOCKER_CONFIG="$PWD/.tmp/docker-config"
pnpm exec dsh-wpp image build
```

</details>

<details>
<summary><strong>容器内报权限错误（如 <code>EACCES</code> 无法创建目录）或修改工作区后容器里看不到变化</strong></summary>

演练场把工作实例的宿主目录通过 Docker 绑定挂载（`-v`）挂进容器，Docker 守护进程按它所在环境的文件系统路径去解析挂载源。

当 `stateDir`（或项目本身）位于每次命令独立的私有临时目录（例如某些沙箱隔离的 `/tmp`）时，Docker 守护进程看不到你刚写入的目录，会自动创建一个属主为 root 的空目录挂进去，容器内以普通用户运行时就会报 `EACCES` 或读不到预置文件。

默认 `stateDir` 位于项目 `playground/.dsh-playground`，只要项目目录在宿主机与 Docker 守护进程之间共享可见，就不会有这个问题。需要自定义 `stateDir` 时，把它指向宿主机持久可见的项目内目录，不要指向一次性沙箱临时目录。

</details>

<details>
<summary><strong>智能体自动验证时浏览器工具起不来或找不到浏览器</strong></summary>

演练场不负责安装浏览器。浏览器自动化能力由宿主环境安装和提供，需要能独立打开会话上下文、读取页面可访问性结构或元素定位、执行页面 JavaScript、捕获网络请求并截取 PNG 图片。

当前智能体环境没有这类工具，或浏览器无法启动时，改用手动预览模式：把 `prepare` 返回的 `data.url` 交给用户自己打开操作。Linux 上没有用户命名空间时，Chrome 可能需要 `--no-sandbox` 之类的启动参数，由宿主环境的浏览器工具配置，演练场不绑定具体工具。

</details>

<details>
<summary><strong>升级包后项目里的技能副本没有更新</strong></summary>

`skills sync` 只更新 `skills-lock.json` 中记录的副本；由其他方式放进来的文件不会被它更新。要更新受管理的副本，按[验证技能](#how-verification-works)一节说明，在项目根目录运行 `npx skills sync --copy -a universal -y`。如果想不维护副本、每次都读与当前安装的 npm 包一致的文件，运行 `pnpm exec dsh-wpp skill --zh` 并读取打印出的文件即可。

</details>

<details>
<summary><strong>提示工作实例已存在，或不同配置共用 `stateDir` 冲突</strong></summary>

参见[命令行契约中的 `prepare` 与工作实例标识](#cli-contract)。想重新打开运行中的手动预览用 `prepare --reuse`，重建已有实例用 `--reset`；如果 slug 属于另一个 `configFile`，为两份配置分别设置 `runtime.stateDir`，不要覆盖它。

</details>

<details>
<summary><strong>`.dsh-playground` 占用磁盘越来越大，想清理历史文件</strong></summary>

`stop` 保留工作实例文件供取证，不会自动删除；`--reset` 归档旧目录也会继续占用空间。按需清理：

```sh
# Remove stopped and failed worker directories (running workers and lock files stay)
pnpm exec dsh-wpp clean --stopped --config playground/playground.config.ts

# Delete every archived worker directory under archive/
pnpm exec dsh-wpp clean --archived --config playground/playground.config.ts
```

`clean --stopped` 不碰 `running` 和 `preparing` 实例，也不删 `.locks/` 下的锁文件；`clean --archived` 清空 `archive/` 下的归档。清理后磁盘空间回收。

</details>

<details>
<summary><strong>想测试符号链接预览，但种子配置写入的软链接变成了普通文件</strong></summary>

`assets` 和 `files` 写入时会把符号链接解引用为真实内容，复制成普通文件或目录。要测试软链接相关的预览或插件行为，在 `prepare` 之后用会话命令或容器内 `ln -s` 创建符号链接。

</details>

## 🤝 参与贡献

开发环境、检查命令、提交规范与发版流程见[贡献指南](./CONTRIBUTING.zh.md)，内部模块划分见[架构说明](./docs/architecture.zh.md)。

## 📄 许可证

本项目代码与文档基于 [MIT](./LICENSE) 许可证开源 © [leiwang](https://github.com/l246804)。本项目是非官方社区作品，与 DeepSeek 无隶属关系。
