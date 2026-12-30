# 架构

<p><a href="./architecture.md">English</a> · 中文</p>

本包为插件验证准备隔离的 DSH `web` profile 工作实例。已记录的设计决策见 [docs/adr/](./adr/)、[0001 共享的种子配置与 patch 层](./adr/0001-shared-seed-and-patch-layers.zh.md) 和 [0002 四个互不相同且共用同一文件结构的种子根目录](./adr/0002-four-seed-roots.zh.md)。术语定义见 [GLOSSARY.md](../GLOSSARY.md)。

整个仓库是一个 Vite+ 包。`src/` 存放实现，`tests/` 存放测试，仓库根目录存放配置（`package.json`、`vite.config.ts`、`tsconfig.json`、`bump.config.ts`）。`src/index.ts` 是库的入口，`src/cli.ts` 是主名 `dsh-web-profile-playground`（别名 `dsh-wpp`）的 bin。可运行的示例位于 [examples/](../examples/README.zh.md)。

CLI 命令列表、选项、JSON 信封、退出码、`data` 字段和配置字段规则集中记录在 [README.zh.md](../README.zh.md#cli-contract) 和 [README.zh.md](../README.zh.md#configuration)。本文描述内部边界和运行时机制。

## 模块

`Depends on` 列出每个模块导入的内部 `src/` 模块。外部包（`commander`、`c12`、`zod`、`tinyglobby`、`semver`、`execa`、Node 内置模块）写在职责列中。

| Module | Files | Responsibility | Depends on |
| --- | --- | --- | --- |
| cli | src/cli.ts | 用 `commander` 定义命令（`doctor`、`image build`、`skill`、`list`、`prepare`、`stop`），使用 `.exitOverride()` 和 `configureOutput`，让 `--json` 在处理参数错误时不触发框架退出。非 `PlaygroundError` 异常映射为 `INTERNAL`（退出码 1），并在 stderr 打印堆栈跟踪。同时运行 `doctor` 的环境检查。 | config, container, errors, image, package-meta, prepare, scenario, skill, worker |
| index | src/index.ts | 公共库导出及其类型。 | config, container, errors, image, package-meta, prepare, scenario, seed, skill, worker |
| config | src/config.ts | `c12` 加载（`optional: true` 时为可选，给定 `configFile` 时为必填）、加载配置文件旁的 `.env`，以及 `PlaygroundConfig`（`runtime`、`targets`、`scenarios`）的严格 zod schema。提供用于类型标注的 `defineConfig()`。 | container, errors, seed |
| scenario | src/scenario.ts | `Scenario` schema（`id`、`steps`、`rubric`、`targets` 以及种子配置字段）、`defineScenario()`、相对 `configDir` 的 `tinyglobby` glob 匹配（支持 `!` 排除）、目标名检查、重复 `id` 检查、按 id 加载全部或单个场景。 | config (type-only), errors, seed |
| seed | src/seed.ts | 种子配置 schema（`SeedFields`，含 `profile`、`workspace`、`dshHome`、`home`、`profileHome`、`env`、`mounts`）、路径归一化（规范 POSIX 相对路径、禁止的文件、文件与目录重叠）、挂载目标与去重规则、`mergeSeeds`（跨目标与跨场景的冲突）、`patchLayersFor`、`CORE_PATCH`、`resolveSeedEnv`。 | container, errors |
| container | src/container.ts | `CONTAINER_LAYOUT`、`DEFAULT_CONTAINER_COMMAND`、把 `containerSpec` 转为 Docker 兼容规格并生成 `dockerRunArgs`、`runCommand`（基于 async `execa`，带 `timeout` 和 `killSignal: "SIGKILL"`，因此即使子进程捕获 `SIGTERM`，超时也总是返回 `ok: false`；另有 32 MiB 缓冲上限）。 | none |
| image | src/image.ts | 查找宿主 `dsh` 可执行文件（`DSH_BIN`）、`dsh --version` 探测、镜像 tag 与 Docker 构建上下文、镜像存在性、版本和 pnpm 的检查（`imageProblems`）、镜像构建（`buildImage`）。 | container, errors, package-meta |
| worker | src/worker.ts | `WorkerPaths`、`workerKey` 哈希、原子读写 `state.json`（`state.json` 错误会变成 `ConfigError`）、`listWorkerStates`、每个工作实例的 SQLite 锁、状态迁移和辅助函数（`startWorker`、`markRunning`、`markFailed`、`markStopped`）。 | container, errors |
| prepare | src/prepare.ts | 在停止或改动既有工作实例与目录前先做运行计划校验（目标与场景的适用性、`mergeSeeds`、`resolveSeedEnv`、资源、包与挂载源是否存在、镜像检查；镜像检查本身会运行 `--rm` 一次性探测容器）；文件预置（`seedWorkspace`，以及在 `seedProfile` 中写入 `profileHome`）、`seedProfile` 的一次性设置容器、启动与停止工作实例、就绪轮询、提取启动警告（`extractStartupWarnings`）、`archiveWorkerDir`。 | config, container, errors, image, scenario, seed, worker |
| skill | src/skill.ts | 随包 `SKILL.md`（传入 `"zh"` 时为 `SKILL.zh.md`）的绝对路径，由 `skillFilePath()` 返回，供 `skill` 子命令打印。 | none |
| package-meta | src/package-meta.ts | 读取 `src/` 或 `dist/` 旁的 `package.json`，取得 `PACKAGE_NAME`、`PACKAGE_VERSION`、`PACKAGE_DESCRIPTION`、`CLI_BIN_NAME` 和 `NODE_ENGINE_RANGE`（通过 `semver` 实现 `satisfiesNodeEngine`）。 | none |
| errors | src/errors.ts | `PlaygroundError` 及带退出码的子类：`UsageError`（`USAGE`，1）、`ConfigError`（`CONFIG`，1）、`ScenarioError`（`CONFIG`，1）、`EnvironmentError`（`ENVIRONMENT`，2）、`StartFailedError`（`START_FAILED`，2）。 | none |

## 种子数据流

一个目标就是一个 `Seed`。一个场景是 `{ id, steps, rubric, targets? }` 再加上同一组可选的种子配置字段。`prepareWorker` 会先构建并校验完整的运行计划，只有校验通过后才会停止或归档任何东西：

```text
loadPlaygroundConfig (zod strict schema + seed path rules)
  + loadScenarioById (zod strict scenario schema)
  -> buildRunPlan (target known? scenario allowed on target? mergeSeeds, resolveSeedEnv,
                   package/asset/mount sources exist? imageProblems empty?)
  -> acquireLock (SQLite lock file beside worker dir)
  -> stopContainer (stops and removes existing container with this key's name, if any)
  -> if --reset: archiveWorkerDir (rename to archive/<key>-<timestamp>-<pid>; EXDEV -> copy + remove)
  -> startWorker (create directories, write state.json as `preparing`)
  -> seedWorkspace (workspace, home and dshHome files and assets)
  -> seedProfile (stage tarballs, run one-shot setup container, write patch layers, then profileHome files)
  -> startContainer (docker run --detach, poll logs for `dsh web:` URL, poll URL over HTTP)
  -> markRunning (write state.json with `running` and `url`)
```

如果 `startWorker` 之后的准备阶段失败，目录会留在磁盘上，状态为 `failed` 并带 `error` 消息，本次尝试中启动的工作实例容器会被移除。如果现有的 `state.json` 无法解析，`readWorkerState` 会在停止容器或改动既有工作实例目录之前抛出 `ConfigError`，不过此时计划校验与锁获取已经执行过，`stateDir` 和 `<key>.lock` 可能已经存在；报错消息会提示用户先手动移走或删除 `<stateDir>/<key>`。`prepare` 和 `stop` 都会先加载并校验配置与运行计划，再检查 `stop` 的 `--target` 与 `--all` 组合或 `--port` 取值范围。工作实例锁被占用时会抛出 `UsageError`（`USAGE`，退出码 1），消息中指明目标与场景。`stop --all` 只考虑包含 `state.json` 的子目录（跳过 `archive/` 和无关目录），遇到个别实例停止失败会继续处理剩余实例，最后抛出首个错误。

- `profile.packages` 会拼接并去重。`profile.patch` 让每个 `id` 保留一行：与目标行同 `id` 的场景行会原地替换目标行；没有 `id` 的行（例如 `insert` 列表）按顺序追加。
- 四个根目录共享同一 `{ files, assets }` 结构：`workspace`、`dshHome`（`$DSH_HOME`）、`home`（操作系统 `HOME`）和 `profileHome`（`$DSH_HOME/profiles/web`）。目标键会归一化（对 `/` 分隔的路径调用 `posix.normalize`），因此 `./a` 与 `a` 视为冲突。冲突路径（包括文件与目录前缀重叠）和禁止的文件会抛出 `ConfigError`。
- 两侧的 `mounts` 合并；任何位置出现重复的 `target` 值，以及非顶层或保留的 `/dsh/...` 目标都会被拒绝。
- `MergedSeed.profile.patch` 只保存用户的 patch 行。`patchLayersFor(userPatch)` 只计算并返回两层数组而不写文件：用户行留给 `profileHome/cordis.patch.yml`，`CORE_PATCH`（禁用 `hmr` 和 `client-hmr`，把 `workspace-controller.documentsDirectory` 设为 `/dsh/documents`）去掉用户已按 `id` 覆盖的行后留给 `dshHome/cordis.patch.yml`。实际写盘由 `seedProfile` 完成，仅当 profile 层数组非空时才创建 `profileHome/cordis.patch.yml`。

`seedWorkspace` 把文件和资源复制到 `workspace`、`home` 和 `dshHome`。`seedProfile` 把每个 `profile.packages` 指定的 `.tgz` 安装包复制到 `<dshHome>/.playground-packages/`（命名为 `<basename>-<sha256-12>.tgz`，使相同的安装包去重，改过的安装包得到新路径），然后在工作实例镜像的一次性容器里运行 `dsh plugin --profile web install` 和 `dsh plugin --profile web add <container-path>`，该容器沿用工作实例的挂载和宿主的 UID/GID。设置容器还会收到解析后的 `seed.env` 和额外的 `mounts`（以便安装期间使用自定义软件源 registry 或证书），并会去掉 `--publish` 选项，因为它不提供 HTTP 端口。之后它写入 patch 层（profile 层为空时跳过）并为 `profileHome` 写入文件和资源。

资源复制（`copyDereferenced`）会显式解析符号链接，而不依赖 `fs.cpSync` 的 `dereference`，因为 Node 24 不会解引用目录里嵌套的符号链接。`readonly: true` 只对复制后的工作实例文件把目录设为 `0555`、文件设为 `0444`，从不改动源文件。执行 `--reset` 时，`archiveWorkerDir` 把 `<stateDir>/<key>` 重命名为 `<stateDir>/archive/<key>-<timestamp>-<pid>/`（同一文件系统上的重命名是原子的）。只有跨设备的 `EXDEV` 错误才触发先复制再删除的回退路径，该路径在删除旧目录树前会恢复目录的写权限位。

`resolveSeedEnv` 把 `seed.env` 中的每个 `${VAR}`（`[A-Za-z_][A-Za-z0-9_]*`）替换为宿主环境变量的值（只查自有属性）；缺失变量会抛出 `ConfigError`。保留的容器变量名（`DSH_HOME`、`HOME`、`XDG_RUNTIME_DIR`、`TMPDIR`、`DSH_PORT`、`DSH_HOST`）总会从 `extraEnv` 中静默滤除而不报错，由演练场自己设定。其中 `DSH_HOST` 仅在 `host` 网络模式下设为 `127.0.0.1`。

## 工作实例磁盘布局

```text
<stateDir>/
  <key>.lock                  SQLite 工作实例锁文件
  <key>/
    state.json
    web.log                   按日志时间戳排序的容器 stdout/stderr 合并输出
    dsh-home/                 ($DSH_HOME)
      profiles/
        web/                  ($DSH_HOME/profiles/web，即 profileHome)
      cordis.patch.yml        (home 层隔离层)
      sessions/               (如果该 DSH 版本把会话持久化在这里；0.4.x 用 storages/)
      storages/
    .playground-packages/   (暂存的 .tgz 安装包)
    home/                     ($HOME，操作系统家目录)
    documents/                (/dsh/documents)
      deepseek-harness/
        default-workspace/    (默认工作区)
    tmp/                      ($TMPDIR, /dsh/tmp)
    xdg-runtime/              ($XDG_RUNTIME_DIR, /dsh/runtime, 权限 0700)
  archive/
    <key>-<timestamp>-<pid>/
```

`key` 是 `resolve(configFile)`、一个 NUL 字节（`\0`）、`target`、`\0` 和 `scenarioId` 的 sha256 的前 12 个十六进制字符（手动预览用空字符串 `""`，绝不用字面量 `"preview"`）。固定的容器挂载是：`documents` 到 `/dsh/documents`、`dsh-home` 到 `/dsh/dsh-home`、`home` 到 `/dsh/home`、`tmp` 到 `/dsh/tmp`、`xdg-runtime` 到 `/dsh/runtime`。`profileHome` 位于 `dsh-home` 内，因此不需要单独挂载。`stateDir` 默认是配置文件旁的 `.dsh-playground`。

当 `networkMode: "bridge"` 时，容器在 `CONTAINER_PORT`（8080）上绑定其网桥地址，Docker 将其发布为 `127.0.0.1:<hostPort>:8080`，并添加 `--add-host host.docker.internal:host-gateway`。当 `networkMode: "host"` 时，使用 `--network host`，`DSH_PORT` 和 `DSH_HOST` 在 `127.0.0.1` 上绑定 `hostPort`。在 Linux 上，容器以宿主进程的 `--user <uid>:<gid>` 运行。

## 镜像与生命周期

`dsh-web-profile-playground image build` 从 `docker/` 构建镜像（路径相对 `image.ts` 或其打包后的 chunk 解析），tag 为 `dsh-web-profile-playground:<host-dsh-version>-<arch>`（`x64` 用 `amd64`，`arm64` 用 `arm64`），构建参数为 `DSH_VERSION`。基础镜像是 `node:24-slim`；Dockerfile 用 npm 全局安装 `pnpm`（`PNPM_VERSION` 参数，默认 `12.15.0`）和 `@deepseek-ai/dsh`，把 `docker/entrypoint.sh` 复制到 `/usr/local/bin/dsh-web-entrypoint` 并把它设为 `ENTRYPOINT`。

`entrypoint.sh` 导出 `DSH_HOME`、`HOME`、`XDG_RUNTIME_DIR`、`TMPDIR`、`DSH_PORT`，把绑定主机解析为 `DSH_HOST` 或 `hostname -I` 给出的第一个非回环 IP，并 `exec` `dsh web --port "$DSH_PORT" --host "$host" --no-open "$@"`。

工作实例状态机（`src/worker.ts` 中的 `ALLOWED_TRANSITIONS`）如下：

- `startWorker` 写入一条新的 `preparing` 记录（仅当没有 `state.json` 且没有工作实例目录时允许）。
- `preparing -> running`（`markRunning`，设置 `url`）和 `preparing -> failed`（`markFailed`，设置 `error`）。
- `preparing -> stopped`、`running -> stopped` 和 `failed -> stopped`（`markStopped`；`stop` 对已停止的工作实例是幂等的，并对任何非 `stopped` 状态停止并移除容器）。
- `stopped` 没有迁出路径：重建已存在的工作实例一律走 `prepare --reset`，它会先归档旧目录。

在 `prepare` 和 `prepare --reset` 期间，CLI 会监听 `SIGINT` 和 `SIGTERM`（直到本次尝试结束）：收到信号时，它停止并移除工作实例容器，在 `state.json` 仍可写时标记为 `failed`，释放锁并退出（`SIGINT` 为 130，`SIGTERM` 为 143）。

`prepare` 轮询 `docker logs --timestamps` 寻找 `dsh web: http://...` 行，然后反复请求改写后的回环 URL，直到收到任意 HTTP 响应，默认最长 120 秒。启动警告提取（`extractStartupWarnings`）会挑选以 `dsh: warning:` 开头的非缩进行，以及形状为 `<id> (<package>): failed...`、`Error...`、`pending...` 的插件条目结果行。日志和 CLI 输出中的容器挂载路径属于容器，不是宿主：读取宿主文件时请用 `data.dshHome`、`data.home` 和 `data.workspace`。
