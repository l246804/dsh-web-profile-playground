# 架构

<p><a href="./architecture.md">English</a> · 中文</p>

本包为插件验证准备隔离的 DSH `web` profile 工作实例。面向用户的规则由根 README 统一维护：[命令行契约](../README.zh.md#cli-contract)、[配置](../README.zh.md#configuration)、[合并规则](../README.zh.md#merge-rules)和[容器与网络](../README.zh.md#containers-and-runtimes)。本文描述内部模块边界与运行时机制。已记录的设计决策见 [ADR 目录](./adr/)，规范术语见[术语表](../GLOSSARY.md)。

<a id="module-map"></a>
## 模块地图

“依赖”列列出每个模块导入的内部 `src/` 模块。职责列同时标明所用的外部包：`commander`、`c12`、`zod`、`tinyglobby`、`semver`、`execa`。

| 模块 | 文件 | 职责 | 依赖 |
| --- | --- | --- | --- |
| `cli` | `src/cli.ts` | `commander` 命令树，配合 `.exitOverride()` 和 `configureOutput` 让 `--json` 能处理参数错误；同时运行 `doctor` 检查，并把失败映射为退出码和 JSON 信封。 | `config`、`container`、`errors`、`image`、`package-meta`、`prepare`、`scenario`、`skill`、`worker` |
| `index` | `src/index.ts` | 公共库导出及其类型。 | `config`、`container`、`errors`、`image`、`package-meta`、`prepare`、`scenario`、`seed`、`skill`、`worker` |
| `config` | `src/config.ts` | `c12` 配置加载，支持可选查找和读取配置文件旁的 `.env`；`PlaygroundConfig` 与 `Target` 的严格 zod schema；解析 `configFile`、`configDir` 和 `stateDir`。 | `container`、`errors`、`seed` |
| `scenario` | `src/scenario.ts` | `Scenario` zod schema、相对 `configDir` 的 `tinyglobby` 文件匹配、场景导入、目标名与重复 `id` 检查，以及按 id 加载全部或单个场景。 | `config`（仅类型）、`errors`、`seed` |
| `seed` | `src/seed.ts` | 种子配置 zod schema、路径归一化与冲突检查、`mergeSeeds`、`patchLayersFor`、`CORE_PATCH`、`resolveSeedEnv`。 | `container`、`errors` |
| `container` | `src/container.ts` | `CONTAINER_LAYOUT`、`CONTAINER_PORT`、`containerName`、`containerSpec` 与 `dockerRunArgs` 的翻译，以及基于 `execa` 的 `runCommand`，带超时、超时后 `SIGKILL` 使捕获 `SIGTERM` 的子进程也不会被当作成功，以及 32 MiB 缓冲上限。 | 无 |
| `image` | `src/image.ts` | 通过 `DSH_BIN` 查询宿主 `dsh` 版本、解析镜像 tag 与 `../docker` 构建上下文、`imageProblems` 探测、`buildImage`。 | `container`、`errors`、`package-meta` |
| `worker` | `src/worker.ts` | `workerKey`、`WorkerPaths`、带 zod 解析的 `state.json` 读取、经临时文件重命名原子写入 `state.json`、`listWorkerStates`、每工作实例的 SQLite 锁，以及状态迁移函数 `startWorker`、`markRunning`、`markFailed` 和 `markStopped`。 | `container`、`errors` |
| `prepare` | `src/prepare.ts` | 运行计划校验 `buildRunPlan`、`prepareWorker` 与 `stopWorker`、文件预置 `seedWorkspace` 与 `seedProfile`、设置容器、URL 与 HTTP 就绪轮询、`extractStartupWarnings`、`archiveWorkerDir`。 | `config`（仅类型）、`container`、`errors`、`image`、`scenario`（仅类型）、`seed`、`worker` |
| `skill` | `src/skill.ts` | 通过 `skillFilePath()` 返回随包 `SKILL.md` 或 `SKILL.zh.md` 的绝对路径。 | 无 |
| `package-meta` | `src/package-meta.ts` | 读取 `src/` 或 `dist/` 旁的 `package.json`，取得 `PACKAGE_NAME`、`PACKAGE_VERSION`、`PACKAGE_DESCRIPTION`、`CLI_BIN_NAME` 和 `NODE_ENGINE_RANGE`；用 `semver` 检查 Node 引擎范围。 | 无 |
| `errors` | `src/errors.ts` | 携带 `code` 与 `exitCode` 字段的 `PlaygroundError`，以及 `UsageError`、`ConfigError`、`ScenarioError`、`EnvironmentError` 和 `StartFailedError` 子类。 | 无 |

<a id="prepare-lifecycle"></a>
## 准备生命周期

`prepareWorker` 先校验并快照完整的运行计划，然后才停止容器或移动工作实例目录。启动阶段直接信任计划中的值。

```text
buildRunPlan      目标存在吗？场景允许该目标吗？mergeSeeds + resolveSeedEnv？
                  package、asset 和 mount 源是否存在？imageProblems 是否为空？
findFreePort      省略 --port 时查找空闲端口
acquireLock       <stateDir>/<key>.lock，SQLite BEGIN IMMEDIATE
readWorkerState   损坏的 state.json 在这里失败
stopContainer     对工作实例容器名执行 stop -t 10 与 rm -f
archiveWorkerDir  仅 --reset 时执行：把 <stateDir>/<key> 移到 archive/<key>-<timestamp>-<pid>
startWorker       创建目录并把 state.json 写为 preparing
seedWorkspace     写入 workspace、home 和 dshHome 的文件与资源
seedProfile       暂存安装包、运行设置容器、写入 patch 层、预置 profileHome
startContainer    docker run --detach，轮询日志中的 dsh web 网址，再轮询网址的 HTTP 响应
markRunning       把 state.json 写为 running 并记录宿主网址
```

`prepare` 在加载场景之前先在 CLI 里校验 `--port`。`buildRunPlan` 相对 `configDir` 解析源路径、展开 `seed.env` 中的引用，并要求 `imageProblems` 为空。锁被占用时抛出 `UsageError`，消息中指明目标与场景，在 `stop` 时指明工作实例键，此时不会操作任何容器或工作实例目录。

已有状态文件或工作实例目录时，不带 `--reset` 的调用抛出 `UsageError`。`--reset` 在 `stopContainer` 之后调用 `archiveWorkerDir`；`archiveWorkerDir` 把 `<stateDir>/<key>` 重命名到 `<stateDir>/archive/<key>-<timestamp>-<pid>/`，只有跨设备的 `EXDEV` 重命名才回退到 `copyDereferenced`、`makeTreeWritable` 再删除。损坏的 `state.json` 会让 `readWorkerState` 在任何停止或归档动作之前抛出 `ConfigError`。此时计划校验和锁获取已经执行，因此 `stateDir` 和 `<key>.lock` 可能已经存在；错误消息提示用户先自行移走或删除 `<stateDir>/<key>`。

`startWorker` 之后若准备失败，`markFailed` 记录 `failed` 状态和错误消息。设置容器在其 `finally` 中移除，`startContainer` 在工作实例启动失败时移除容器。

`prepare` 期间，`SIGINT` 和 `SIGTERM` 处理器停止工作实例容器，在状态文件存在时把状态标记为 `failed`，并以 130 或 143 退出。锁在 `finally` 中释放，进程退出时 SQLite 也会释放它。

`ALLOWED_TRANSITIONS` 定义的工作实例状态机如下：

- `startWorker` 写入 `preparing`，已有状态文件或目录时拒绝创建。
- `preparing` 可进入 `running`，`markRunning` 会设置 `url` 并清除 `error`；也可进入 `failed`，`markFailed` 会设置 `error`。
- `preparing`、`running` 和 `failed` 都可进入 `stopped`，由 `markStopped` 标记；`stopWorker` 对已停止的工作实例返回原状态，否则停止容器并标记为 `stopped`。
- `stopped` 没有迁出路径。重建必须先走 `prepare --reset`，它会先归档旧目录。

`startContainer` 运行 `dockerRunArgs` 后，`waitForUrl` 每 250 毫秒轮询一次 `docker logs --timestamps`，直到出现 `dsh web: http://...`；它通过 `combineLogStreams` 合并 stdout 与 stderr 并写入 `web.log`。容器在打印网址前退出或超过截止时间时抛出 `StartFailedError`。`normalizeDshUrl` 把上报的网址改写为 `127.0.0.1:<hostPort>`，`waitForHttpReady` 在 120 秒截止前接受任意 HTTP 响应，重定向或 404 也算就绪。之后 `extractStartupWarnings` 读取 `web.log`，保留不缩进的 `dsh: warning:` 行，以及详情以 `failed` 或 `pending` 开头、或详情首词以 `Error` 结尾的 `<id> (<name>):` 行。

<a id="worker-layout"></a>
## 工作实例磁盘布局

```text
<stateDir>/
  <key>.lock                  SQLite 锁，命令操作该工作实例期间持有
  <key>/
    state.json                状态记录，先写临时文件再重命名，原子替换
    web.log                   按时间戳合并的容器 stdout 与 stderr
    home/                     操作系统 HOME，挂载到 /dsh/home
    dsh-home/                 DSH_HOME，挂载到 /dsh/dsh-home
      profiles/
        web/                  $DSH_HOME/profiles/web，即 profileHome 种子根目录
      cordis.patch.yml        home 层 patch 行
      .playground-packages/   暂存的插件安装包
    documents/                挂载到 /dsh/documents
      deepseek-harness/
        default-workspace/    默认工作区与容器工作目录
    tmp/                      TMPDIR，挂载到 /dsh/tmp
    xdg-runtime/              XDG_RUNTIME_DIR，挂载到 /dsh/runtime，权限 0700
  archive/
    <key>-<timestamp>-<pid>/
```

`workerKey(configFile, target, scenarioId)` 对 `resolve(configFile)`、NUL 字节、`target`、NUL 字节和 `scenarioId` 做哈希并保留前 12 个十六进制字符。手动预览传入 `""`，因此名为 `preview` 的场景会落到不同的工作实例。`containerName` 在键前加 `dsh-playground-` 前缀，设置容器名为 `<containerName>-setup`。`stateDir` 相对 `configDir` 解析，默认为 `.dsh-playground`。

`WorkerPaths` 把树中的五个固定挂载、作为 `workdir` 的默认工作区，以及种子配置里的 `mounts` 项传给 `containerSpec`。`profileHome` 位于 `dsh-home` 内，不需要单独挂载。`cordis.patch.yml` 与 `.playground-packages` 由 `seedProfile` 写入。

DSH 在 `web.log` 中打印的是容器路径；对应的宿主路径取自 `prepare --json` 返回的 `data.dshHome`、`data.home`、`data.profileHome` 和 `data.workspace`。

<a id="seed-and-patch-layers"></a>
## 种子配置与 patch 层

`mergeSeeds` 生成 `MergedSeed`，`buildRunPlan` 从中快照启动阶段使用的值。`seedWorkspace` 写入 `workspace`、`home` 和 `dshHome` 的文件与资源；`profileHome` 的文件等设置容器结束后再写，因为 profile 初始化会清掉提前写入的文件。

`seedProfile` 把每个 `profile.packages` 安装包复制到 `<dshHome>/.playground-packages/`，文件名为 `<去掉 .tgz 的基名>-<sha256-12>.tgz`，内容相同的安装包共用一个路径。随后它在一次性设置容器里执行 `dsh plugin --profile web install` 和每个安装包对应的 `dsh plugin --profile web add <容器内路径>`，命令用 `&&` 连接。设置容器沿用工作实例镜像、工作实例路径、解析后的 `seed.env`、种子配置的 `mounts` 和网络模式，名称为 `<containerName>-setup`；`dockerRunArgs` 会过滤掉 `--detach` 与 `--publish`，入口替换为 `sh -c`，超时 300 秒，并在 `finally` 中执行 `rm -f`。

`patchLayersFor(userPatch)` 把 patch 行分到两个文件。用户行进入 `profileHome/cordis.patch.yml`，`seedProfile` 仅在该层有行时创建它。`CORE_PATCH` 中没有被用户 patch 以相同 `id` 覆盖的行进入 `dshHome/cordis.patch.yml`，`seedProfile` 每次都会写入该文件。两个文件都写成 JSON 数组，YAML 可直接解析。`seedProfile` 在写入 patch 层之后预置 `profileHome` 的文件与资源。

`applyFileSeed` 在写入前用 `destinationInside` 校验每个目标路径。`copyDereferenced` 显式解析符号链接，因为 Node 24 的 `cpSync` 会忽略目录内嵌套符号链接的 `dereference` 选项；遇到符号链接环时抛出 `ConfigError`。`readonly: true` 把复制后的目录设为 `0555`、文件设为 `0444`，跳过符号链接，不改源文件。`resolveSeedEnv` 把每个 `${VAR}` 替换为宿主环境变量的自有属性值，变量未设置时抛出 `ConfigError`。

<a id="cli-error-boundaries"></a>
## CLI 与错误边界

`errors.ts` 定义带 `code` 与 `exitCode` 字段的 `PlaygroundError`，两个字段由子类固定。`config.ts` 与 `seed.ts` 抛出 `ConfigError`，`scenario.ts` 抛出 `ScenarioError`，两者都是 `CONFIG`、退出码 1。选项缺失、目标不存在、场景不适用、工作实例已存在和锁被占用抛出 `UsageError`，错误码 `USAGE`、退出码 1。镜像与容器相关失败抛出 `EnvironmentError`，错误码 `ENVIRONMENT`、退出码 2。容器启动与就绪失败抛出 `StartFailedError`，错误码 `START_FAILED`、退出码 2。

`cli.ts` 用 `runSafely` 包裹每个动作：`PlaygroundError` 按自身的 `code` 与 `exitCode` 输出，其他异常映射为 `INTERNAL`、退出码 1，并在标准错误打印堆栈。带 `--json` 时，失败在标准输出打印一行 `{ ok: false, command, error: { code, message } }`；不带时把 `<command>: <message>` 写到标准错误。`main` 捕获 `CommanderError`：完全不带参数运行时把帮助写到标准错误并以退出码 1 结束；`--help` 和 `--version` 输出纯文本并以退出码 0 结束（跟在子命令后并带 `--json` 时也一样）；根命令后的 `--json` 等未知选项转为 `UsageError`，在标准输出报告 `USAGE` JSON。`doctor` 任一项检查失败时设置退出码 2 和 `ENVIRONMENT` 错误码，并带上 `data.checks`。

`stop` 先加载配置，再把同时传入 `--target` 与 `--all` 判为 `UsageError`。`stop --all` 只扫描除 `archive` 外包含 `state.json` 的子目录，遇到个别失败继续处理其余实例，最后抛出首个错误。

<a id="image-and-runtime"></a>
## 镜像与运行环境

`dshVersion()` 用 `DSH_BIN` 或 `dsh` 在宿主上执行 `--version` 并取输出的第一行，失败时抛出 `EnvironmentError`。`imageTag` 生成 `<CLI_BIN_NAME>:<宿主 dsh 版本>-<arch>`，当前仓库名称为 `dsh-web-profile-playground`，`x64` 映射为 `amd64`，`arm64` 映射为 `arm64`，其他架构直接报错。`buildImage` 传入 `--build-arg DSH_VERSION=<version> -t <tag>`，超时 600 秒，并从 `import.meta.url` 解析 `../docker` 上下文，因此 `src/` 和打包后的 `dist/` chunk 都能找到 `docker/`。`imageProblems` 依次用 `image inspect`、`run --rm --entrypoint dsh <tag> --version` 比对宿主版本、`run --rm --entrypoint pnpm <tag> --version` 检查镜像，前一步失败即返回。

`doctor` 依次检查 Node 是否满足 `NODE_ENGINE_RANGE`、容器命令行版本、宿主 `dshVersion()` 和 `imageProblems`；容器命令行或宿主 `dsh` 检查失败时跳过镜像检查。没有配置文件时，`doctor` 和 `image build` 使用 `["docker"]`。

`docker/Dockerfile` 基于 `node:24-slim`，接收 `DSH_VERSION` 和 `PNPM_VERSION` 两个构建参数，后者默认 `12.15.0`；用 npm 全局安装 `pnpm` 与 `@deepseek-ai/dsh`，把 `entrypoint.sh` 复制为 `/usr/local/bin/dsh-web-entrypoint` 并设为 `ENTRYPOINT`。入口脚本为 `DSH_HOME`、`HOME`、`XDG_RUNTIME_DIR`、`TMPDIR` 和 `DSH_PORT` 填入默认值，绑定地址取 `DSH_HOST` 或 `hostname -I` 输出的第一个 IP，然后 exec `dsh web --port "$DSH_PORT" --host "$host" --no-open "$@"`。

`containerSpec` 把工作实例翻译成 Docker 兼容规格：固定挂载、作为 `workdir` 的默认工作区、Linux 上的用户 `<uid>:<gid>`、核心变量 `DSH_HOME`、`HOME`、`XDG_RUNTIME_DIR`、`TMPDIR` 和 `DSH_PORT`，以及 `host` 模式下的 `DSH_HOST=127.0.0.1`。`seed.env` 中与这些核心变量同名的条目会被丢弃。`bridge` 模式下容器端口为 8080，`dockerRunArgs` 发布 `127.0.0.1:<hostPort>:8080` 并添加 `--add-host host.docker.internal:host-gateway`；`host` 模式下容器用 `--network host` 绑定 `hostPort`。`dockerRunArgs` 还输出只读根文件系统、`--init`、上限 512 MiB 的 `/tmp` tmpfs、`--cap-drop ALL`、`no-new-privileges`、挂载和环境变量。
