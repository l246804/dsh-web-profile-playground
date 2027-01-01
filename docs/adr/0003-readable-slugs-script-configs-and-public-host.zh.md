# 0003 可读工作实例标识、仅脚本配置与可控对外访问地址

<p><a href="./0003-readable-slugs-script-configs-and-public-host.md">English</a> · 中文</p>

## 状态

已接受，2026-12-30。取代 [ADR 0001](./0001-shared-seed-and-patch-layers.zh.md) 决策第 3 条中的哈希键与归档路径格式；本版本不兼容旧的磁盘状态布局，也不提供自动迁移。决策第 5 条的一部分（`prepare --json` 字段清单）已被 [ADR 0004](./0004-reuse-running-manual-worker.zh.md) 取代。

## 背景

首次真实接入演练场暴露了几个相互关联的问题：

1. 工作实例目录以配置文件、目标和场景拼接后的 12 位哈希命名，与 `archive/` 和同级 `.lock` 文件混在一层。不看 `state.json` 就无法判断目录属于哪个目标，`list` 纯文本输出也不打印目标名。归档目录的 `state.json` 保留 `running` 状态和失效旧端口，归档只增不减。
2. `profile.patch` 用 `JSON.stringify` 写成 flow 数组 `cordis.patch.yml`。JSON 虽然是合法 YAML 子集，但 DSH 生态中的工具和用户习惯读写块级 YAML 序列（`- id: ...`），按文本追加块级列表项的工具会在闭合的 `]` 后拼出非法 YAML。
3. 配置加载交给 `c12` 默认支持的 12 种扩展名并开启 `extends`，`README` 和 `SKILL` 宣称支持静态 JSON/YAML 配置。静态配置无法 import、无法按条件组合种子，容易诱导照抄固定脚手架。根 README 快速开始默认带 `clean: {}` 基线和 `hello` 场景，导致只想加手动预览和智能体预览目标的用户也被加上了基线和场景。
4. `normalizeDshUrl` 写死 `127.0.0.1` 且 Docker 只把端口发布到 `127.0.0.1`，浏览器不在 Docker 所在宿主机时无法直接打开 `data.url`。DSH `web` 又拒绝 `--host 0.0.0.0` 通配绑定，且 `/api` 有 Host/Origin 信任栅栏，单纯改 Docker 发布地址会导致页面加载后 API 返回 403。

## 决策

1. 用可读 `slug` 取代哈希键作为工作实例标识，磁盘分三层存放，`state.json` 不带版本号字段，只按当前形状校验：
   - `workerSlug(target, scenarioId)`：无场景时取 `target`，有场景时取 `${target}--${scenarioId}`。若该字符串只含 `[a-zA-Z0-9_.-]`、首字符为字母或数字、长度不超过 80，且 `target` 与 `scenarioId` 都不含 `--`，直接作为 `slug`；否则把不安全字符折叠为 `-`、去掉首部非字母数字字符、截断后追加 `-` 加 `sha256(target + "\0" + (scenarioId ?? ""))` 的前 8 位十六进制，保证确定性且不碰撞。
   - 磁盘布局为 `<stateDir>/workers/<slug>/`（工作实例文件）、`<stateDir>/.locks/<slug>.lock`（SQLite 锁）和 `<stateDir>/archive/<slug>/<timestamp>/`（归档）。`list` 与 `stop --all` 只扫描 `workers/` 的直接子目录。
   - `WorkerState` 字段为 `slug`、`configFile`、`target`、`scenario`、`status`、`containerName`、`createdAt`、`updatedAt`，以及可选的 `url`、`error`、`archivedAt`。`containerName` 为 `dsh-playground-<slug>`。`state.json` 不记录格式版本号，也不做迁移或向上兼容；字段形状变化后按不匹配当前 schema 处理，使用者清理或重建即可。
   - 共用 `stateDir` 的多份配置若解析到同一个 `slug` 但 `configFile` 不同，`prepare` 报 `USAGE` 并指出目录归属的配置文件，要求改用不同 `stateDir`，不做跨配置覆盖。
   - `archiveWorkerDir` 在移动前把归档副本的 `state.json` 写为 `status: "stopped"` 并写入 `archivedAt`，再移到 `archive/<slug>/<timestamp>/`。
   - `stopWorker(config, target, scenarioId?)` 与 `prepareWorker` 的参数语义对称：都不带 `--scenario` 时只操作该目标的无场景工作实例。
   - 新增 `clean` 子命令，必须二选一传入 `--archived`（删除全部归档目录）或 `--stopped`（移除状态为 `stopped` 或 `failed` 的工作实例目录，保留锁文件，不碰 `running` 和 `preparing` 实例，不删除 `state.json` 损坏的目录）。`clean` 返回 `{ removed: string[] }`。
2. 配置和场景文件只支持脚本模块（`.js`、`.mjs`、`.cjs`、`.ts`、`.mts`、`.cts`）：
   - 在 `src/config.ts` 定义并导出唯一的 `SCRIPT_EXTENSIONS` 列表，`loadPlaygroundConfig` 用它限制加载扩展名、关闭 `extends`（`extend: false`）并校验最终解析到的配置文件扩展名。非脚本配置文件抛 `ConfigError`。
   - `scenarios` 匹配到的文件扩展名不在 `SCRIPT_EXTENSIONS` 内时抛 `ScenarioError`。
   - 种子和环境变量规则不变，但文档教用脚本表达式做可选凭据注入（如 `...(process.env.DEEPSEEK_API_KEY ? { env: { DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY } } : {})`），不再把可选密钥写成强制 `${DEEPSEEK_API_KEY}`。
3. 序列化 `cordis.patch.yml` 使用 `yaml` 包的 `stringify` 输出标准块级 YAML 序列（空数组写 `[]\n`），不再使用 `JSON.stringify`。
4. 新增 `runtime.publicHost` 支持局域网直接访问，默认 `"127.0.0.1"`：
   - `publicHost` 是返回给浏览器的访问主机名或本机网卡 IP。默认 `127.0.0.1` 时行为与现在完全一致（bridge 发布到 `127.0.0.1`，容器内监听地址沿用入口脚本默认值）。
   - `publicHost` 设为非回环地址（如宿主机局域网 IPv4）时：`bridge` 模式发布 `publicHost:<hostPort>:8080`（只绑定该网卡 IP 而非全网卡）；`host` 模式把容器内监听地址 `DSH_HOST` 设为 `publicHost`（容器内监听端口为 `hostPort`）；两种模式都在 `docker run` 参数末尾（镜像名之后）追加 `--public-url http://<publicHost>:<hostPort>/ --trusted-host <publicHost>`，由现有 `entrypoint.sh` 末尾的 `"$@"` 透传给 `dsh web`。这样同时满足 DSH 的 Host/Origin 信任栅栏和公告地址要求，且不需要改镜像构建。`prepare` 时把 `--public-url` 的端口设为最终确定的 `hostPort`，`data.url` 直接使用容器日志打印的 `dsh web` URL（`--public-url` 已让日志打印的就是对外 URL）。设置容器 `runSetupContainer` 追加参数时保持默认 `sh -c` 行为，不透传 Web 参数。空闲端口探测监听 `publicHost`。
5. 命令与检查契约：
   - `prepare --json` 的 `data` 返回 `slug`、`target`、`scenario`、`url`、`home`、`dshHome`、`profileHome`、`workspace`、`documents`、`stateFile`、`scenarioFile`、`warnings` 以及可选的 `archiveDir`（移除 `key`）。
   - `list --json` 的 `workers` 每项为 `WorkerState` 加 `paths`（含 `slug`、`lockFile` 和全部原有路径字段）。
   - `PlaygroundError` 支持可选 `data` 字段，`reportFailure` 在带 `--json` 时透传 `data`。`stop --all` 遇到个别实例失败时继续停止其余实例，最后抛出携带已成功停止列表 `data: { stopped }` 的错误。
   - `doctor` 在加载到配置文件时增加 `config` 检查项：加载全部匹配场景，并静态校验每个目标种子的安装包路径、素材路径、挂载源路径和 `${VAR}` 环境变量引用（不启动容器、不改动目录）。若 `config` 检查失败且其余检查全部通过，`doctor` 返回 `CONFIG`（退出码 1）并带 `data.checks`；其余检查失败仍返回 `ENVIRONMENT`（退出码 2）。

## 后果

- 直接看磁盘目录、`docker ps` 或 `dsh-wpp list` 即可认出目标与场景，无需打开每个 `state.json` 反查哈希。
- 锁文件和归档不再与工作实例目录混杂；归档记录不再谎称实例仍在运行；`clean` 给用户提供受控的磁盘清理出口。
- 配置只能写脚本模块，可以使用 import、常量与条件表达式复用配置；静态 JSON/YAML 配置和 `extends` 不再可用。
- `cordis.patch.yml` 与 DSH 原生 patch 文件同为块级 YAML，方便人阅读，也避免按文本处理块列表的工具产生格式冲突。
- 需要跨机器打开预览链接时只需设置 `runtime.publicHost` 为本机局域网 IP，`data.url` 即可直接在局域网浏览器中打开并完成 API 鉴权；默认仍只绑定 `127.0.0.1`。
- 旧的 `<stateDir>/<key>` 目录不会被新代码识别或自动删除，升级前运行的旧容器需用户手动 `docker rm -f` 清理（详见根 README 常见问题）。
