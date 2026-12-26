# Web profile playground 设计方向

[English](./playground-direction.md) | 中文

状态：已过时的草稿，2026-12-26。请读 [playground-architecture.zh.md](./playground-architecture.zh.md)。

整合后的 v2 总览见 [playground-architecture.zh.md](./playground-architecture.zh.md)。

本稿记录仓库骨架的设计方向：一条 npm CLI，在隔离 worker 中启动真实的 DSH web profile，注入场景，再把 URL 与证据交给验证 agent。

## 入口是一条 CLI

playground 从外部启动 DSH web profile，因此不能做成 DSH 插件。DSH 插件只能运行在已经启动的实例里。

发布一个 npm 包，提供 `dsh-playground` bin。CLI 同时面向人类操作者和验证 agent。第一批命令是 `doctor`、`list`、`prepare`、`stop`。每个命令都接受 `--json`，返回 agent 能读的稳定数据结构。report 和分析属于插件侧，不在 core。

命令行开关只是覆盖项，不是第二套配置面。开头的 `--config`、`--scenario`、`--json` 足够。驱动整个循环的 `run` 命令放到后面，等手动流程在实战中跑顺。

## 容器命令是 Docker 兼容的 CLI

OCI 标准化了镜像格式、Distribution API，以及 Runtime Spec 的 bundle `config.json`
和生命周期操作。[Runtime Spec](https://github.com/opencontainers/runtime-spec/blob/main/runtime.md#runtime-operations)
写明这些 operation 不规定命令行 API。所以 OCI 不能证明 `docker`、`podman` 和
`nerdctl` 可以互换。Docker CLI 兼容是这几个工具自己维持的约定。[Podman 手册](https://docs.podman.io/en/latest/markdown/podman.1.html)
称它 Docker-CLI comparable，并说 `alias docker=podman` 可用。[nerdctl](https://github.com/containerd/nerdctl)
自称是 containerd 的 Docker-compatible CLI。

不要定义 `SandboxDriver` 接口。dsh-pstack playground 已有两个内部函数当接缝：`containerSpec()`
生成 spec 数据，`dockerRunArgs()` 翻译成 argv。保留它们。配置里有一个必填字段，没有默认值：

```ts
runtime: {
  containerCommand: ["docker"], // 必填；["podman"] 和 ["nerdctl"] 也适用
}
```

命令数组就是全部扩展点。用户写 `["podman"]` 或 `["nerdctl", "--namespace", "dsh-playground"]`。
`doctor` 用同一条 `run` 路径做 smoke test，并报告实际执行的命令。兼容性由该测试证明，不靠假设。
等到出现不是 CLI 的第二个后端，再抽真正的 driver 接口。

[`dockerode`](https://www.npmjs.com/package/dockerode) 是 Docker Engine API 的客户端，不是 OCI 层，而且用 Docker socket。
[`oci-distribution`](https://www.npmjs.com/package/oci-distribution) 是 OCI Distribution Spec 的 TypeScript 客户端，只管 registry 的 blob 和 manifest。
两者都替不了 CLI。npm 没有可用的 OCI runtime 客户端；规范仓库给的是 JSON Schema 文件，不是客户端库。

[`microsandbox`](https://github.com/superradcompany/microsandbox) 是不用 Docker 就能跑容器类负载的 npm 包。
它的 Node SDK 把 microVM 作为子进程拉起，能拉 OCI 镜像，也不需要 daemon。它的 README 列出
Linux KVM、macOS Apple Silicon 和 Windows WHP 的要求，并称项目为 beta。这台机器有 Docker
29.10.0，没有 `/dev/kvm`，所以 microsandbox 在这里替代不了 Docker。它是另一类后端，不是
container command。等 CLI 路径跑通后再考虑。

云端沙箱 SDK 不适合第一版，因为要账号和网络往返。bubblewrap 或 seatbelt 这类进程沙箱也不单列，
因为它们要各自的平台设置，并且仍共享宿主 OS 用户和网络。

host-process 后端用临时 DSH_HOME 直接拉起 `dsh --profile web`，是没有 Docker 的机器上最便宜的选择，
因为 DSH 是 Node 应用。它的隔离更弱，共用 OS 用户和网络，所以只做可选项，不做默认。

## Vite 架构值得借什么

Vite 的骨架是围绕有序插件管道的一套小核心。插件是带命名钩子的普通对象，配置里的插件数组就是组合入口。
钩子按数组顺序执行，可用 `enforce: "pre" | "post"` 改位置，每个钩子声明 sequential 或 parallel。
`config` 钩子在配置解析前改原始配置，`configResolved` 给出冻结后的结果。插件的 `apply` 按
`command` 和 `mode` 过滤，所以一份插件同时覆盖 serve 和 build。

借三条：配置分两段解析，对外只暴露冻结后的 `ResolvedPlaygroundConfig`。生命周期建模成命名 stage
（`validate`、`seed`、`start`、`ready`、`collect`、`stop`），不是事件总线。一个 stage 按配置顺序
运行贡献者，返回值传给下一个 stage。让每条命令都走同一条配置路径。

先不要做通用插件 API：没有第二次实现之前不要 `enforce`、钩子种类、environment API、第三方插件加载器。
Vite 需要这些支撑它的生态；这个 playground 没有插件生态。

## 配置就是场景格式

配置由两种文件承载：

- `playground.config.ts` 每个项目一份，放机器级选择：容器命令、模型和 provider 接线、输出目录、端口范围。
- `scenarios/<id>.ts` 放一个检查：`steps`、`rubric`、setup 文件和截图标记。配置文件用一个 glob 指向这个目录。

用 [`c12`](https://github.com/unjs/c12) 做加载器。它读 TypeScript、JavaScript、JSON、YAML 和 TOML，合并分层 `extends`，支持按环境取值的块，并在 `loadConfig({ schema })` 中接受 Standard Schema 完成一次校验。把 `loadConfig` 限定在项目配置文件上，关掉 rc 和 package.json 查找，让结果不依赖用户 home 目录。用 c12 的 `createDefineConfig` 提供 `defineConfig()` 辅助函数，让配置文件带类型。

`cosmiconfig` 和 `lilconfig` 搜配置文件很方便，但没有分层和 schema，还要另配 TypeScript 加载器。手写 `import()` 加载器省依赖，但丢掉 YAML、分层和校验。

合并后的配置只在边界校验一次，用 `zod` 或 `valibot` 这类 Standard Schema 库，再返回带类型的 `PlaygroundConfig`。内部代码信任这个类型。

CLI 本身用 [`citty`](https://github.com/unjs/citty)，它提供带类型的子命令、懒加载和帮助文本，代码不比一个 switch 语句多。配置文件是约定，命令行开关只选择要做什么。

## 场景预置是数据

场景在 worker 启动前注入初始状态：

- `workspace.files` 以目标路径为键，值是内联文本。`workspace.assets` 也以目标路径为键，值是指向仓库内源的相对路径，或 `{ source, root }`，其中 `root` 默认是 `workspace`，也可以是 `home`。文件在启动前写入，目标已存在时运行失败。
- `profile.install` 列出要装进 web profile 的包 spec。
- `profile.patch` 是 DSH loader patch 语义下的普通 `cordis.patch.yml` 行列表，包括按 id 改配置、`insert` 行和 `disabled`。DSH profile 是多层 patch 的栈：bundle 层、profile 的 `cordis.patch.yml`、worker 的 `$DSH_HOME/cordis.patch.yml`，然后是 `--patch` 覆盖层。要写明 seed 写在哪一层。dsh-pstack 把 seed 行写在 home 层。按 id 的 patch 会整段替换匹配行的 config，不要假设深度合并。这是设置 web profile 初始配置的通用方式：`agent-default-model`、`llm-*` provider 行、权限预设、`agent-team` 默认值和 `workspace-controller`。不要给每个 DSH setting 造一个配置字段。默认模型可以用一层小的语法糖覆盖。
- DSH 没有通用的按 profile 存储的 JSON 设置文件。不要发明 `profile.settings` 字段。设置以 patch 行持久化。`$DSH_HOME/pstack/settings.json` 这类插件专用文件是 worker home 里的普通文件，用 home 文件条目覆盖。
- `env` 传 worker 环境变量，`${VAR}` 引用在加载时从宿主解析。

## 唯一内置的证据是完整截图

playground 不做分析。它只准备 worker，由验证 agent 读 worker 的文件并判定。

唯一内置的捕获是完整截图。它必须包含每个可滚动区域的内容：展开 scrollHeight 大于
clientHeight 的元素（height 设为 auto，max-height 设为 none，overflow 设为 visible），
等一次绘制，截整页，再恢复样式。这条是 skill 的说明，不是包里的浏览器 driver。

场景 step 只带一个可选字段：

```ts
interface ScenarioStep {
  text: string;
  screenshot?: "before" | "after" | "both";
}
```

截图是验证 agent 读到的要求，不是 runner 的动作。runner 不操作浏览器。skill 告诉 agent 在那个边界
用自己的浏览器工具截完整截图。缺这张截图就是没有满足这项要求。
没写字段就不截图。这是唯一触发点。不要做定时器、事件订阅、分析器或通用 hook API：
runner 看不到 agent 何时完成一步。

会话文件在场景结束后已经在 worker home 里。playground 只打印路径，不解析也不转换。
检查需要其中的事实，由验证 agent 自己读。

## 浏览器操作与随包说明

不随包带浏览器 driver、选择器或 Playwright 依赖。验证 agent 用自己已有的浏览器工具。
包定义 URL、worker home 路径、场景文本和文件命名，不定义怎么点。

工作流写成随包的 skill：`skills/dsh-web-profile-playground/SKILL.md` 写清 CLI 命令、
完整截图规则、会话文件位置，以及验证 agent 要写回什么。CLI 打印这个 skill 的路径。

文档里给一小段 AGENTS.md 指针，供不加载 skill 的宿主使用。不要把规则复制进生成的
AGENTS.md：AGENTS.md 每次都会加载，而且属于宿主项目。skill 按需加载，随包一起变。

2026-12-26 审查发现的缺口见 [playground-direction-gaps.md](./playground-direction-gaps.md)。
