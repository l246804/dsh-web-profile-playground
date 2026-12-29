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
  <a href="#examples">示例</a> ·
  <a href="#configuration">配置</a> ·
  <a href="#containers-and-runtimes">容器运行时</a> ·
  <a href="#development">开发</a> ·
  <a href="#releasing">发版</a>
</p>

</div>

---

## 概览

**dsh-web-profile-playground** 面向 DeepSeek Harness（`dsh`）插件作者，用于准备隔离的 `web` profile worker。每个 worker 运行在独立容器里，按命名的 target 和可选的 scenario 预置初始状态，最后交回一个可访问的 URL 和相关目录的宿主路径。

演练场只负责准备环境：它不操作浏览器、不给运行结果打分、也不规定报告格式。你（或你的 AI agent）用浏览器工具操作页面，并按场景里的 `rubric` 判定结果。

- **跑真实环境，不做 mock。** 每个 worker 都使用与宿主机 `dsh --version` 完全一致的镜像运行真实的 DSH `web` profile。
- **统一的 Seed 模型。** Target 和 Scenario 共用同一组字段来描述插件包、loader patch 行、文件、环境变量和只读挂载。
- **对 agent 友好。** 稳定的 `--json` CLI 输出格式加随包验证 skill，直接配合你已有的浏览器工具使用。
- **证据不丢。** `stop` 保留全部文件；`prepare --reset` 在重建前会把旧 worker 目录归档保留。

## 快速开始

前置条件：

- Node 版本满足本包的 `engines.node`（`dsh-playground doctor` 会自动检查）。
- `PATH` 上装有 `dsh`（版本 `>=0.4.0-rc.1`；worker 镜像会按检测到的 `dsh --version` 精确构建）。
- 装有 Docker 兼容 CLI（`docker`、`podman` 或 `nerdctl`）。

安装本包（全局安装获得 `dsh-playground` 命令，或者直接用 `npx dsh-playground` 免全局安装）：

```sh
npm install -g dsh-web-profile-playground
```

为当前宿主的 DSH 版本构建一次 worker 镜像：

```sh
dsh-playground doctor
dsh-playground image build
```

新建 `playground.config.ts`：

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

准备并启动 worker，用完后停止：

```sh
export DEEPSEEK_API_KEY=...
dsh-playground prepare --target dev --scenario hello --json
dsh-playground stop --target dev --scenario hello
```

手动预览（不需要 scenario）时省略 `--scenario` 即可。

所有命令都支持 `--json`，并在 stdout 只输出一行 JSON：

| 结果 | 输出信封 | 退出码 |
| --- | --- | --- |
| 成功 | `{ "ok": true, "command": "...", "data": { ... } }` | 0 |
| 用法或配置错误 | `{ "ok": false, "command": "...", "error": { "code": "USAGE" 或 "CONFIG", "message": "..." } }` | 1 |
| 环境或启动失败 | `{ "ok": false, "command": "...", "error": { "code": "ENVIRONMENT" 或 "START_FAILED", "message": "..." } }` | 2 |

`prepare --json` 返回 worker 的 `url`、`scenarioFile`（使用了 scenario 时）、`skillPath`（随包 skill 路径）、`warnings`（非致命启动告警，比如插件激活失败），以及各目录的宿主路径（`workspace`、`dshHome`、`home`、`profileHome`、`documents`）。`dsh-playground list --json` 列出已知场景和 worker。`prepare` 还支持 `--port <端口>` 和 `--reset`。

## 验证流程

1. **准备环境。** `prepare --json` 返回 `url`、`scenarioFile` 和 `skillPath`。开始操作前先检查 `data.warnings`：插件激活失败并不会阻止页面打开。
2. **读取场景与 skill。** 验证 agent 读 `scenarioFile` 获取 `steps` 和 `rubric`，并按照 `skillPath` 指向的随包 `SKILL.md` 的说明操作页面、截完整截图、读取会话事件。
3. **基于证据判定。** 按 `rubric` 每一项对应的证据类型取证：UI 表现看页面与完整截图，模型路由与工具调用看会话事件，`rubric` 要求两边对照时同时核对。证据不足的项目记为 `unverified`（待判定）。`rubric` 绝不发给被测会话。
4. **停止环境。** `dsh-playground stop ...` 停止容器并保留磁盘上的文件。

如果希望 AI agent 在你自己的项目里自动找到随包 skill，在项目的 `AGENTS.md` 里加一句简短指引：

```md
验证 DSH web profile 场景前，先运行 `dsh-playground list --json` 并读取返回的 `data.skillPath`。
```

## 示例

四个完整可运行的项目位于 [examples/](./examples/README.md) 下（每个目录都有独立的 `playground.config.ts`）：

- [01-manual-preview](./examples/01-manual-preview/README.md) — 无 scenario 的手动预览；`clean` 与 `seeded` 两个 target。
- [02-scenario-basics](./examples/02-scenario-basics/README.md) — 自然语言场景，包含 `steps`、`rubric`、workspace 预置与截图标记。
- [03-plugin-sandbox](./examples/03-plugin-sandbox/README.md) — 在 target 里预装插件 tarball，并在运行中的页面里继续安装插件。
- [04-custom-profile](./examples/04-custom-profile/README.md) — 在不改 core 的前提下组装自定义 preset、自定义工具与 skill 的组合工作台。

## 配置

所有配置对象都采用严格校验：拼错或多写字段会直接报错并给出字段路径。

- **`playground.config.ts`** 使用 `defineConfig()` 导出配置：
  - `runtime`：必填的 `containerCommand`（如 `["docker"]`），以及可选的 `stateDir` 和 `networkMode`（默认 `"bridge"`，也可设为 `"host"`）。
  - `targets`：命名的初始状态，传给 `--target`。
  - `scenarios`：场景文件的 glob 规则数组（使用 `tinyglobby`，支持 `!` 排除模式）。
- **Target 与 Scenario 共享的 Seed 字段**（target 先应用，scenario 后叠加）：
  - `profile.packages`（插件 `.tgz` 包路径）和 `profile.patch`（Cordis loader patch 行）。
  - 四个根目录下的 `files` 和 `assets`：`workspace`（默认工作区）、`dshHome`（`DSH_HOME`）、`home`（操作系统用户家目录）、`profileHome`（`web` profile 目录）。`assets` 从相对配置文件的路径复制文件或目录到它所在的根目录。
  - `env`（传给容器的环境变量，`"${VAR}"` 从宿主环境解析）和 `mounts`（额外的只读挂载）。
  - target 和 scenario 不能声明同一个文件路径或 `env` 键。
- **`scenarios/*.ts`** 使用 `defineScenario()` 导出场景：`id`、`steps`（每项含 `text` 和可选的 `screenshot: "before" | "after" | "both"`）、`rubric` 和可选的 `targets` 适用范围。

完整的字段类型、默认值和约束请以导出的 TypeScript 类型（`PlaygroundConfig`、`Target`、`Scenario`）和编辑器提示为准（`defineConfig()` / `defineScenario()` 会自动给出字段补全和错误提示），也可以直接参考 [examples/](./examples/README.md) 里可运行的配置。

配置模型时注意两点：

- API key 用 `env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" }` 传入，或通过 `dshHome.files` 写入 `$DSH_HOME/.env`；不要在 `.env` 里写 `DSH_HOME` 本身。
- `networkMode: "bridge"` 下，容器里的 `127.0.0.1` 指容器自己。访问宿主机上的本地网关请写 `http://host.docker.internal:<端口>`；`"host"` 网络模式下直接用 `127.0.0.1` 即可。

## 容器运行时

playground 调用的是 Docker 兼容 CLI 的标准子命令（`build`、`run`、`logs`、`inspect`、`image inspect`、`stop`、`rm`），可执行文件和前缀参数来自 `runtime.containerCommand`。`docker/Dockerfile` 基于 `node:24-slim`，使用标准 OCI 语法，通过 `npm install -g` 安装指定版本的 DSH（`DSH_VERSION`）和 pnpm。

- **Docker**：已经过测试与端到端示例完整验证。
- **Podman 和 nerdctl**：使用相同的 CLI 接口，可以通过 `containerCommand` 指定（如 `["podman"]` 或 `["nerdctl", "--namespace", "pg"]`）。Rootless Podman 的 UID 映射规则与 Docker 不同，建议先运行 `dsh-playground doctor` 并用一个最小 target 试跑一次 `prepare` 确认挂载权限正常。

worker 容器以只读根文件系统和 `--cap-drop ALL` 运行，只挂载 worker 自己的目录（绝不挂载仓库根目录或宿主机 home）。core 的隔离设置（关闭 `hmr` 和 `client-hmr`、设置 documents 目录）写入 `$DSH_HOME` 的 patch 层；你的 `profile.patch` 写入 profile 自己的 patch 层，因此设置页显示的模型配置与实际运行一致。

## 开发

```sh
vp install
vp check
vp test
vp run build
```

- 模块边界与数据流：[docs/architecture.md](./docs/architecture.md)
- 设计决策记录：[docs/adr/](./docs/adr/)
- 项目术语与规范：[GLOSSARY.md](./GLOSSARY.md) 和 [docs/agents/domain.md](./docs/agents/domain.md)

## 发版

维护者在本地用 `bumpp` 创建发版提交，再由 GitHub Actions 完成发布：

1. 执行 `pnpm release`（也可以指定版本，如 `pnpm release 0.2.0`）。`preversion` 会先运行 `pnpm run ci` 做全量检查；通过后 `bumpp` 按 `bump.config.ts` 更新 `package.json`、生成 `chore(release): vX.Y.Z` 提交和 `vX.Y.Z` tag（不会自动推送）。
2. 确认无误后推送提交和 tag：`git push --follow-tags`。
3. 推送 `v*` tag 会触发 [`.github/workflows/release.yml`](./.github/workflows/release.yml)：自动跑 CI，通过 **npm Trusted Publishing（OIDC）** 免 token 发布到 npm（预发布版本自动使用对应的 npm dist-tag），并用 [`changelogithub`](https://github.com/antfu/changelogithub) 按 Conventional Commits 自动生成 GitHub Release 说明。

**首次接入 npm 的一次性设置。** npm 要求包在 registry 上存在之后才能绑定 Trusted Publisher：

1. 在你本机终端运行 `npm login`（账号需开启 2FA），在干净的 checkout 上用 `pnpm publish --access public` 发出首个版本（这里用 `pnpm publish` 是因为本仓库 `package.json` 的 `devEngines` 要求包管理器为 pnpm）。
2. 用 npm CLI >= 11.15.0 把 GitHub Actions 绑定为可信发布方：
   `npm trust github dsh-web-profile-playground --repo l246804/dsh-web-profile-playground --file release.yml --allow-publish -y`
   （或者在 npmjs.com 的 **Package settings → Trusted Publisher** 页面手动填写 workflow 文件名 `release.yml`，并勾选允许 `npm publish` 权限。）

完成后，后续每次发版只需执行 `pnpm release` 和 `git push --follow-tags`。注意不要在 release job 里设置 `NODE_AUTH_TOKEN` 或 `NPM_TOKEN`（workflow 中已将 `NODE_AUTH_TOKEN` 置空），确保 npm 走 OIDC 认证。

---

> [!NOTE]
> dsh-web-profile-playground 是非官方社区项目，与 DeepSeek 无隶属关系。基于 [MIT](./LICENSE) 许可证开源。
