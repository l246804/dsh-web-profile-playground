# 0004 用 `prepare --reuse` 复用运行中的手动工作实例

<p><a href="./0004-reuse-running-manual-worker.md">English</a> · 中文</p>

## 状态

已接受，2027-01-01。取代 [ADR 0003](./0003-readable-slugs-script-configs-and-public-host.zh.md) 决策第 5 条的一部分及其隐含的已有工作实例规则：手动工作实例新增显式的只读复用路径，`prepare --json` 返回值新增 `reused` 字段。

## 背景

手动预览用户常把 `prepare --target manual` 封装成项目脚本，例如 `playground:open`。改动前只要该工作实例已存在，第二次运行就会以 `USAGE` 失败并提示加 `--reset`。而 `--reset` 会归档并重建旧实例目录，不符合用户只是想重新打开仍在运行的工作实例网址的意图。每次手动从 `state.json` 或 `list` 里找网址又太繁琐，而且机器或 Docker 重启后，记录中的 `status: "running"` 可能已经过期。

重新打开运行中的手动预览有两种备选方案：

1. 让不带参数的 `prepare` 在发现健康实例时静默复用。这会让默认命令失去明确的“重建还是重新打开”语义，让期待新种子配置或报错的调用方得到意外行为。
2. 增加显式的 `--reuse` 选项，只在通过存活检查后返回运行中的实例，且绝不自动重建。用户把 `--reuse` 写进 `playground:open` 脚本，需要重建时显式传 `--reset`。

## 决策

1. 新增 `prepare --reuse` 和 `PrepareWorkerOptions.reuse`：
   - 不带 `--reset` 时，`--reuse` 只适用于不带 `--scenario` 的手动运行；场景运行同时带 `--reuse` 且不带 `--reset` 时，在获取工作实例锁之前抛出 `UsageError`。
   - `prepareWorker` 先获取工作实例锁、读取 `state.json` 并检查 `configFile` 归属，再进入复用分支。`buildRunPlan` 和 `findFreePort` 移到复用分支之后，因此即使当前种子文件暂时缺失，只要已有实例健康运行仍可复用。
   - 只有记录中的 `status` 为 `"running"`、记录的 URL 带显式端口、传入的 `--port`（如有）与该端口一致、`docker inspect` 显示容器在运行且记录的 URL 在 5 秒内响应 HTTP 时才复用。任一检查不满足都抛出 `UsageError` 并提示使用 `--reset`。复用不停止、启动、重新 seed 或写入 `state.json`。
   - 不存在工作实例状态或目录时，`--reuse` 正常启动新实例。存在目录但没有 `state.json` 时，仍拒绝不带 `--reset` 的调用。
2. `--reset` 优先于 `--reuse`。两者同时传入时，`prepareWorker` 走正常的重置与归档流程，并在 `warnings` 最前面加入 `--reset takes precedence over --reuse`。这样像 `playground:open` 这样的脚本可以长期自带 `--reuse`，单次调用追加 `--reset` 即可覆盖，不会因选项冲突直接退出。
3. `prepare --json` 在 ADR 0003 列出的字段之外新增 `data.reused`（`boolean`，仅复用已有实例时为 `true`）。在导出的库类型 `PreparedWorker` 上，`reused` 是可选字段，避免破坏自行构造该对象的既有调用方。复用路径不注册停止容器的 `SIGINT`/`SIGTERM` 处理器，这些处理器只在启动或重置阶段注册。

## 后果

- `playground:open` 脚本可以反复运行以拿回当前可用的手动预览网址；修改配置、种子、凭据或端口后仍需显式加 `--reset`。
- 复用永远不会自动归档或删除用户文件。`stop` 或宿主机重启后，`prepare --reuse` 会以 `USAGE` 失败，不会静默重建。
- 每次 `prepare --json` 成功结果都会包含 `reused`。ADR 0003 的 `data` 字段清单因此扩展一个字段；其 slug、`configFile` 归属、磁盘布局和归档规则保持不变。
