# 架构

<p><a href="./architecture.md">English</a> · 中文</p>

本包为插件验证准备隔离的 DSH `web` profile 工作实例。面向用户的规则由根 README 统一维护：[命令行契约](../README.zh.md#cli-contract)、[配置](../README.zh.md#configuration)、[合并规则](../README.zh.md#merge-rules)和[容器与网络](../README.zh.md#containers-and-runtimes)。本文描述内部模块边界与运行时机制。已记录的设计决策见 [ADR 目录](./adr/)，规范术语见[术语表](../GLOSSARY.md)。

<a id="module-map"></a>
## 模块地图

“依赖”列列出每个模块导入的内部 `src/` 模块。职责列同时标明所用的外部包：`commander`、`c12`、`zod`、`tinyglobby`、`semver`、`execa`、`yaml`。

| 模块 | 文件 | 职责 | 依赖 |
| --- | --- | --- | --- |
| `cli` | `src/cli.ts` | `commander` 命令树，配合 `.exitOverride()` 和 `configureOutput` 让 `--json` 能处理参数错误；包含 `clean` 子命令和 `doctor` 检查（找到或加载到配置文件时追加 `config` 检查项），并把失败映射为退出码和 JSON 信封，失败时透传 `PlaygroundError.data`。 | `config`、`container`、`errors`、`image`、`package-meta`、`prepare`、`scenario`、`skill`、`worker` |
| `index` | `src/index.ts` | 公共库导出及其类型。 | `config`、`container`、`errors`、`image`、`package-meta`、`prepare`、`scenario`、`seed`、`skill`、`worker` |
| `config` | `src/config.ts` | `c12` 配置加载：`SCRIPT_EXTENSIONS` 常量限定脚本模块扩展名，`extend: false` 关闭 `extends`；支持可选查找和读取配置文件旁的 `.env`；`PlaygroundConfig` 与 `Target` 的严格 zod schema（含 `runtime.publicHost`）；解析 `configFile`、`configDir` 和 `stateDir`。 | `container`、`errors`、`seed` |
| `scenario` | `src/scenario.ts` | `Scenario` zod schema、相对 `configDir` 的 `tinyglobby` 文件匹配（匹配到的非脚本扩展名报 `ScenarioError`）、场景导入、目标名与重复 `id` 检查，以及按 id 加载全部或单个场景。 | `config`、`errors`、`seed` |
| `seed` | `src/seed.ts` | 种子配置 zod schema、路径归一化与冲突检查、`mergeSeeds`、`patchLayersFor`、`CORE_PATCH`、`resolveSeedEnv`。 | `container`、`errors` |
| `container` | `src/container.ts` | `CONTAINER_LAYOUT`、`CONTAINER_PORT`、`containerName`、`isLoopbackHost`、`containerSpec` 与 `dockerRunArgs` 的翻译（含 `publishHost`、`bindHost` 与镜像名之后的 `webArgs`），以及基于 `execa` 的 `runCommand`，带超时、超时后 `SIGKILL` 使捕获 `SIGTERM` 的子进程也不会被当作成功，32 MiB 缓冲上限，`timedOut` 结果标记，以及可选的 `onOutput` 回调：实时推送标准输出和标准错误的输出块，同时完整输出仍保留在结果里。 | 无 |
| `image` | `src/image.ts` | 通过 `DSH_BIN` 查询宿主 `dsh` 版本、解析镜像 tag 与 `../docker` 构建上下文、`imageProblems` 探测、`buildImage` 和 `DEFAULT_IMAGE_BUILD_TIMEOUT_SECONDS`。 | `container`、`errors`、`package-meta` |
| `worker` | `src/worker.ts` | `workerSlug`、`WorkerPaths`（`workers/<slug>` 目录树与 `.locks/<slug>.lock`）、带 zod 解析的 `state.json` 读取、经临时文件重命名原子写入 `state.json`、`listWorkerSlugs`、`listWorkerStates`、`listArchivedWorkers`、每工作实例的 SQLite 锁，以及状态迁移函数 `startWorker`、`markRunning`、`markFailed`、`markStopped` 和 `markArchived`。 | `container`、`errors` |
| `prepare` | `src/prepare.ts` | 运行计划校验 `buildRunPlan` 与静态校验 `validateTargetSeed`、`prepareWorker`（含只读复用分支 `reuseWorker`）、`stopWorker` 与 `cleanWorkers`、文件预置 `seedWorkspace` 与 `seedProfile`（用 `yaml` 的 `stringify` 写 patch 层）、设置容器、URL 与 HTTP 就绪轮询、`extractStartupWarnings`、`archiveWorkerDir`（归档前用 `markArchived` 写入 `stopped` 与 `archivedAt`）。 | `config`（仅类型）、`container`、`errors`、`image`、`scenario`（仅类型）、`seed`、`worker` |
| `skill` | `src/skill.ts` | 通过 `skillFilePath()` 返回随包 `SKILL.md` 或 `SKILL.zh.md` 的绝对路径。 | 无 |
| `package-meta` | `src/package-meta.ts` | 读取 `src/` 或 `dist/` 旁的 `package.json`，取得 `PACKAGE_NAME`、`PACKAGE_VERSION`、`PACKAGE_DESCRIPTION`、`CLI_BIN_NAME` 和 `NODE_ENGINE_RANGE`；用 `semver` 检查 Node 引擎范围。 | 无 |
| `errors` | `src/errors.ts` | 携带 `code`、`exitCode` 和可选 `data` 字段的 `PlaygroundError`，以及 `UsageError`、`ConfigError`、`ScenarioError`、`EnvironmentError` 和 `StartFailedError` 子类。 | 无 |

<a id="prepare-lifecycle"></a>
## 准备生命周期

`prepareWorker` 先获取工作实例锁并检查已有工作实例。带 `--reuse` 且不带 `--reset` 时，健康运行中的实例不经过运行计划校验就直接返回；其余情况先校验并快照完整的运行计划，然后才停止容器或移动工作实例目录。启动阶段直接信任计划中的值。

```text
acquireLock       <stateDir>/.locks/<slug>.lock，SQLite BEGIN IMMEDIATE
readWorkerState   损坏的 state.json 在这里失败
                  同一 slug 已属于另一个 configFile 时在这里报 USAGE
reuseWorker       仅 --reuse 且未加 --reset 时：核对 status 为 running、记录的 url 与 --port、
                  docker inspect 确认容器运行、URL 在最多 5 秒内响应 HTTP；
                  满足则直接返回 reused: true，不写 state.json、不重新 seed、不停容器
buildRunPlan      目标存在吗？场景允许该目标吗？mergeSeeds + resolveSeedEnv？
                  package、asset 和 mount 源是否存在？imageProblems 是否为空？
findFreePort      省略 --port 时在 publicHost 上查找空闲端口
stopContainer     对工作实例容器名执行 stop -t 10 与 rm -f
archiveWorkerDir  仅 --reset 时执行：归档副本写为 stopped 并记录 archivedAt，
                  移到 archive/<slug>/<timestamp>
startWorker       创建目录并把 state.json 写为 preparing
seedWorkspace     写入 workspace、home 和 dshHome 的文件与资源
seedProfile       暂存安装包、运行设置容器、写入 patch 层、预置 profileHome
startContainer    docker run --detach，轮询日志中的 dsh web 网址，再轮询网址的 HTTP 响应
markRunning       把 state.json 写为 running 并记录宿主网址
```

`prepare` 在加载场景之前先在 CLI 里校验 `--port`。`buildRunPlan` 调用 `validateTargetSeed`，相对 `configDir` 解析源路径、展开 `seed.env` 中的引用，并要求 `imageProblems` 为空。`validateTargetSeed` 与 `doctor` 的 `config` 检查共用同一套校验：目标存在、场景允许该目标、种子配置可合并且无冲突、`${VAR}` 可解析，以及每个 `profile.packages` 文件、`assets` 源和 `mounts.source` 存在。锁被占用时抛出 `UsageError`，消息中指明目标与场景，在 `stop` 时指明工作实例标识，此时不会操作任何容器或工作实例目录。

已有状态文件或工作实例目录时，除非 `--reuse` 或 `--reset` 生效，否则抛出 `UsageError`。指定场景时，不带 `--reset` 的 `--reuse` 在获取锁之前直接抛出 `UsageError`。已有实例可复用时，`reuseWorker` 检查记录的 `status: "running"`、记录网址的端口、可选的 `--port` 一致、`docker inspect -f '{{.State.Running}}'` 输出 `true` 以及最多 5 秒的 `waitForHttpReady`，返回 `reused: true` 并从 `web.log` 重新提取警告，不修改 `state.json` 或文件。不带 `--reset` 的其余已有实例情况，包括状态非运行、网址无响应、端口不一致或场景复用，都会以 `UsageError` 失败并提示 `--reset`。没有状态文件时，`--reuse` 回退为正常启动并返回 `reused: false`，但仍拒绝没有状态文件的已有目录。已有 `state.json` 中的 `configFile` 与当前配置不同时，无论是否带 `--reset` 或 `--reuse` 都先抛出 `UsageError`。同时传入 `--reuse` 与 `--reset` 时以 `--reset` 为准，并在 `warnings` 最前面加入 `--reset takes precedence over --reuse`。`--reset` 在 `stopContainer` 之后调用 `archiveWorkerDir`；`archiveWorkerDir` 先通过 `markArchived` 把工作实例状态的副本写为 `stopped` 并记录 `archivedAt`，再把 `<stateDir>/workers/<slug>` 重命名到 `<stateDir>/archive/<slug>/<timestamp>/`，时间戳冲突时追加进程标识和后缀；只有跨设备的 `EXDEV` 重命名才回退到 `copyDereferenced`、`makeTreeWritable` 再删除。损坏的 `state.json` 会让 `readWorkerState` 在任何停止或归档动作之前抛出 `ConfigError`。此时锁获取已经执行，因此 `stateDir` 和 `.locks/<slug>.lock` 可能已经存在；计划校验移到复用检查之后、`stopContainer` 之前执行。

`startWorker` 之后若准备失败，`markFailed` 记录 `failed` 状态和错误消息。设置容器在其 `finally` 中移除，`startContainer` 在工作实例启动失败时移除容器。

`prepare` 在启动或重置期间注册的 `SIGINT` 和 `SIGTERM` 处理器会停止工作实例容器，在状态文件存在时把状态标记为 `failed`，并以 130 或 143 退出。这些处理器在复用分支之后才注册，复用探测不会停止不属于自己的实例。锁在 `finally` 中释放，进程退出时 SQLite 也会释放它。

`ALLOWED_TRANSITIONS` 定义的工作实例状态机如下：

- `startWorker` 写入 `preparing`，已有状态文件或目录时拒绝创建。
- `preparing` 可进入 `running`，`markRunning` 会设置 `url` 并清除 `error`；也可进入 `failed`，`markFailed` 会设置 `error`。
- `preparing`、`running` 和 `failed` 都可进入 `stopped`，由 `markStopped` 标记；`stopWorker` 对已停止的工作实例返回原状态，否则停止容器并标记为 `stopped`。
- `stopped` 没有迁出路径。重建必须先走 `prepare --reset`，它会先归档旧目录。`markArchived` 在移动前把归档副本的状态直接改写为 `stopped` 并写入 `archivedAt`，归档记录不会显示仍在运行。
- `clean` 不做状态迁移，只删除目录：`--archived` 删除 `archive/` 下的每个 `<slug>` 归档桶目录（连同其中的时间戳子目录），`data.removed` 返回这些桶目录的绝对路径；`--stopped` 逐个读取工作实例状态，跳过损坏或缺失的 `state.json`、`running` 和 `preparing` 实例，对其余实例先 `acquireLock` 再删除 `<stateDir>/workers/<slug>`，保留 `.locks/<slug>.lock` 锁文件；锁被占用时报错且不删除。

`startContainer` 运行 `dockerRunArgs` 后，`waitForUrl` 每 250 毫秒轮询一次 `docker logs --timestamps`，直到出现 `dsh web: http://...`；它通过 `combineLogStreams` 合并 stdout 与 stderr 并写入 `web.log`。容器在打印网址前退出或超过截止时间时抛出 `StartFailedError`。`normalizeDshUrl` 把上报的网址主机改写为 `publicHost`、端口改写为 `hostPort`，`waitForHttpReady` 在 120 秒截止前接受任意 HTTP 响应，重定向或 404 也算就绪。之后 `extractStartupWarnings` 读取 `web.log`，保留不缩进的 `dsh: warning:` 行，以及详情以 `failed` 或 `pending` 开头、或详情首词以 `Error` 结尾的 `<id> (<name>):` 行。`web.log` 只保存启动阶段抓回的日志；运行期日志由容器自身的日志驱动保留。

<a id="worker-layout"></a>
## 工作实例磁盘布局

```text
<stateDir>/
  workers/
    <slug>/
      state.json                state record, written through a temporary file and rename
      web.log                   combined container stdout and stderr in timestamp order
      home/                     OS HOME, mounted at /dsh/home
      dsh-home/                 DSH_HOME, mounted at /dsh/dsh-home
        profiles/
          web/                  $DSH_HOME/profiles/web, the profileHome seed root
        cordis.patch.yml        home-layer patch rows
        .playground-packages/   staged plugin tarballs
      documents/                mounted at /dsh/documents
        deepseek-harness/
          default-workspace/    default workspace and container workdir
      tmp/                      TMPDIR, mounted at /dsh/tmp
      xdg-runtime/              XDG_RUNTIME_DIR, mounted at /dsh/runtime, mode 0700
  .locks/
    <slug>.lock                 SQLite lock held while a command works on this worker
  archive/
    <slug>/
      <timestamp>/
```

`workerSlug(target, scenarioId)` 在无场景时返回 `target`，带场景时返回 `${target}--${scenarioId}`。候选值本身匹配 `^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$`，且 `target` 与 `scenarioId` 都不含 `--` 时直接使用；否则把不安全字符折叠为 `-`、合并连续 `-`、去掉首部非字母数字字符和尾部 `.-`、截断后追加 `-` 加 `sha256(target + "\0" + (scenarioId ?? ""))` 的前 8 位十六进制，保证确定性且不碰撞。`containerName` 在 `slug` 前加 `dsh-playground-` 前缀，设置容器名为 `<containerName>-setup`。`stateDir` 相对 `configDir` 解析，默认为 `.dsh-playground`。

`state.json` 不带版本号字段，字段是 `slug`、`configFile`、`target`、`scenario`、`status`、`containerName`，可选的 `url`、`error` 与 `archivedAt`，以及 `createdAt` 和 `updatedAt`。`configFile` 记录创建该目录的配置文件绝对路径，`prepare` 用它拒绝跨配置覆盖同一个 `slug`。`readWorkerState` 用严格 zod schema 只按当前形状解析状态文件，不做迁移或向上兼容；损坏或形状不符时抛出带目录路径的 `ConfigError`。

`listWorkerSlugs` 与 `listWorkerStates` 只读取 `workers/` 的直接子目录；`stop --all` 走同一条路径，`archive/` 与 `.locks/` 从不在扫描范围内。`listArchivedWorkers` 单独列出 `archive/` 下的归档桶目录，供 `clean --archived` 使用。

`WorkerPaths` 把树中的五个固定挂载、作为 `workdir` 的默认工作区，以及种子配置里的 `mounts` 项传给 `containerSpec`，同时携带 `slug` 与 `.locks/<slug>.lock` 路径。`profileHome` 位于 `dsh-home` 内，不需要单独挂载。`cordis.patch.yml` 与 `.playground-packages` 由 `seedProfile` 写入。

DSH 在 `web.log` 中打印的是容器路径；对应的宿主路径取自 `prepare --json` 返回的 `data.dshHome`、`data.home`、`data.profileHome` 和 `data.workspace`。

<a id="seed-and-patch-layers"></a>
## 种子配置与 patch 层

`mergeSeeds` 生成 `MergedSeed`，`buildRunPlan` 从中快照启动阶段使用的值。`seedWorkspace` 写入 `workspace`、`home` 和 `dshHome` 的文件与资源；`profileHome` 的文件等设置容器结束后再写，因为 profile 初始化会清掉提前写入的文件。

`seedProfile` 把每个 `profile.packages` 安装包复制到 `<dshHome>/.playground-packages/`，文件名为 `<去掉 .tgz 的基名>-<sha256-12>.tgz`，内容相同的安装包共用一个路径。随后它在一次性设置容器里执行 `dsh plugin --profile web install` 和每个安装包对应的 `dsh plugin --profile web add <容器内路径>`，命令用 `&&` 连接。设置容器沿用工作实例镜像、工作实例路径、解析后的 `seed.env`、种子配置的 `mounts` 和网络模式，名称为 `<containerName>-setup`；`dockerRunArgs` 会过滤掉 `--detach` 与 `--publish`，入口替换为 `sh -c` 且不追加 Web 参数，超时 300 秒，并在 `finally` 中执行 `rm -f`。

`patchLayersFor(userPatch)` 把 patch 行分到两个文件。用户行进入 `profileHome/cordis.patch.yml`，`seedProfile` 仅在该层有行时创建它。`CORE_PATCH` 中没有被用户 patch 以相同 `id` 覆盖的行进入 `dshHome/cordis.patch.yml`，`seedProfile` 每次都会写入该文件。两个文件都用 `yaml` 的 `stringify` 写成标准块级 YAML 序列（`- id: ...`；空数组写 `[]`），便于人阅读，也能和按文本处理块级列表的工具配合。`seedProfile` 在写入 patch 层之后预置 `profileHome` 的文件与资源。

`applyFileSeed` 在写入前用 `destinationInside` 校验每个目标路径。`copyDereferenced` 显式解析符号链接，因为 Node 24 的 `cpSync` 会忽略目录内嵌套符号链接的 `dereference` 选项；遇到符号链接环时抛出 `ConfigError`。`readonly: true` 把复制后的目录设为 `0555`、文件设为 `0444`，跳过符号链接，不改源文件。`resolveSeedEnv` 把每个 `${VAR}` 替换为宿主环境变量的自有属性值，变量未设置时抛出 `ConfigError`。

<a id="cli-error-boundaries"></a>
## CLI 与错误边界

`errors.ts` 定义带 `code`、`exitCode` 和可选 `data` 字段的 `PlaygroundError`，前两个字段由子类固定。`config.ts` 与 `seed.ts` 抛出 `ConfigError`，`scenario.ts` 抛出 `ScenarioError`，两者都是 `CONFIG`、退出码 1。选项缺失、目标不存在、场景不适用、工作实例已存在、`slug` 归属另一个配置文件、锁被占用以及 `stop`/`clean` 选项组合不对抛出 `UsageError`，错误码 `USAGE`、退出码 1。镜像与容器相关失败抛出 `EnvironmentError`，错误码 `ENVIRONMENT`、退出码 2。容器启动与就绪失败抛出 `StartFailedError`，错误码 `START_FAILED`、退出码 2。

`cli.ts` 用 `runSafely` 包裹每个动作：`PlaygroundError` 按自身的 `code` 与 `exitCode` 输出，其他异常映射为 `INTERNAL`、退出码 1，并在标准错误打印堆栈。带 `--json` 时，失败在标准输出打印一行 `{ ok: false, command, error: { code, message } }`，当 `PlaygroundError.data` 存在时一并附带 `data` 字段；不带时把 `<command>: <message>` 写到标准错误。`main` 捕获 `CommanderError`：完全不带参数运行时把帮助写到标准错误并以退出码 1 结束；`--help` 和 `--version` 输出纯文本并以退出码 0 结束（跟在子命令后并带 `--json` 时也一样）；根命令后的 `--json` 等未知选项转为 `UsageError`，在标准输出报告 `USAGE` JSON。

`stop` 先加载配置，再把同时传入 `--target` 与 `--all` 判为 `UsageError`。`stop --all` 只扫描 `workers/` 下的直接子目录，遇到个别失败继续处理其余实例，最后把首个错误包成携带 `data: { stopped }` 的 `PlaygroundError` 抛出。`clean` 必须二选一传入 `--archived` 或 `--stopped`，两个选项都不传或同时传都抛 `UsageError`；成功时返回排序后的绝对路径列表。

<a id="image-and-runtime"></a>
## 镜像与运行环境

`dshVersion()` 用 `DSH_BIN` 或 `dsh` 在宿主上执行 `--version` 并取输出的第一行，失败时抛出 `EnvironmentError`。`imageTag` 生成 `<CLI_BIN_NAME>:<宿主 dsh 版本>-<arch>`，当前仓库名称为 `dsh-web-profile-playground`，`x64` 映射为 `amd64`，`arm64` 映射为 `arm64`，其他架构直接报错。`buildImage(containerCommand, options)` 传入 `--build-arg DSH_VERSION=<version> -t <tag>`，并从 `import.meta.url` 解析 `../docker` 上下文，因此 `src/` 和打包后的 `dist/` chunk 都能找到 `docker/`。默认等待 `DEFAULT_IMAGE_BUILD_TIMEOUT_SECONDS`（1800 秒），可用 `options.timeoutSeconds` 覆盖；它把 `options.onOutput` 转给 `runCommand`，在保留完整输出缓冲的同时实时推送构建输出。构建失败时抛出 `EnvironmentError`，消息为 `image build failed with status <status>: ...`；超过时限时的消息以 `image build timed out after <seconds>s: ` 开头。`image build` 在 CLI 边界把 `--timeout <seconds>` 解析为 1..86400 的整数，然后才读取配置或开始构建，并把每个输出块写到标准错误，`--json` 下标准输出仍是一行 JSON。`imageProblems` 依次用 `image inspect`、`run --rm --entrypoint dsh <tag> --version` 比对宿主版本、`run --rm --entrypoint pnpm <tag> --version` 检查镜像，前一步失败即返回。

`doctor` 依次检查 Node 是否满足 `NODE_ENGINE_RANGE`、容器命令行版本、宿主 `dshVersion()` 和 `imageProblems`；容器命令行或宿主 `dsh` 检查失败时跳过镜像检查。找到或加载到配置文件时，`doctor` 追加 `config` 检查：加载全部匹配场景，对每个目标调用 `validateTargetSeed(config, target, null)`，再对每个场景在其允许的每个目标上调用 `validateTargetSeed(config, target, scenario)`，全程不启动容器、不写工作目录。没有配置文件时，`doctor` 和 `image build` 使用 `["docker"]`。

`docker/Dockerfile` 基于 `node:24-slim`，接收 `DSH_VERSION` 和 `PNPM_VERSION` 两个构建参数，后者默认 `12.15.0`；用 npm 全局安装 `pnpm` 与 `@deepseek-ai/dsh`，把 `entrypoint.sh` 复制为 `/usr/local/bin/dsh-web-entrypoint` 并设为 `ENTRYPOINT`。入口脚本为 `DSH_HOME`、`HOME`、`XDG_RUNTIME_DIR`、`TMPDIR` 和 `DSH_PORT` 填入默认值，绑定地址取 `DSH_HOST` 或 `hostname -I` 输出的第一个 IP，然后 exec `dsh web --port "$DSH_PORT" --host "$host" --no-open "$@"`；末尾的 `"$@"` 把 `docker run` 在镜像名之后追加的参数原样传给 `dsh web`。

`containerSpec` 把工作实例翻译成 Docker 兼容规格：固定挂载、作为 `workdir` 的默认工作区、Linux 上的用户 `<uid>:<gid>`、核心变量 `DSH_HOME`、`HOME`、`XDG_RUNTIME_DIR`、`TMPDIR` 和 `DSH_PORT`，以及 `publishHost`、`bindHost` 和镜像名后的 `webArgs`。`seed.env` 中与核心变量同名的条目会被丢弃。`bridge` 模式下容器端口为 8080，`dockerRunArgs` 发布 `<publishHost>:<hostPort>:8080` 并添加 `--add-host host.docker.internal:host-gateway`；`host` 模式下容器用 `--network host` 绑定 `hostPort`，并把 `DSH_HOST` 设为 `bindHost`。`dockerRunArgs` 还输出只读根文件系统、`--init`、上限 512 MiB 的 `/tmp` tmpfs、`--cap-drop ALL`、`no-new-privileges`、挂载和环境变量，最后在镜像名之后追加 `webArgs`。

`runtime.publicHost` 默认为 `127.0.0.1`。`isLoopbackHost(publicHost)` 为真时，`bridge` 发布 `127.0.0.1:<hostPort>:8080`，`host` 模式使用 `DSH_HOST=127.0.0.1`，不追加 Web 参数。`publicHost` 为非回环地址时，`bridge` 发布 `publicHost:<hostPort>:8080` 只绑定该网卡地址；`host` 模式把 `DSH_HOST` 设为 `publicHost`；两种模式都在镜像名后追加 `--public-url http://<publicHost>:<hostPort>/ --trusted-host <publicHost>`，借助入口脚本的 `"$@"` 透传给 `dsh web`。`normalizeDshUrl` 用 `publicHost` 改写上报网址的主机，`waitForHttpReady` 与 `findFreePort` 也在 `publicHost` 上工作。设置容器不传 `webArgs` 和 `bindHost`，保持 `sh -c` 入口。

`publicHost` 的值由 `config.ts` 校验，只接受不带协议、端口、路径、空白和 `@` 的主机名或 IPv4 字面量。
