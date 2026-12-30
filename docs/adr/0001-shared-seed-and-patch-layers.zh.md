# 0001 共享的种子配置与 patch 层

<p><a href="./0001-shared-seed-and-patch-layers.md">English</a> · 中文</p>

## 状态

已接受，2026-12-29，并包含下文记录的两处实现期细化（根目录命名与归档命名分别在 ADR 0002 和 `src/` 中定稿）。决策第 3 条中的哈希键与归档路径格式已由 [ADR 0003](./0003-readable-slugs-script-configs-and-public-host.zh.md) 取代。

## 背景

通用核心取代了 dsh-pstack 演练场的 `variant`、环境矩阵和专用辅助函数（`writePstackSettings`、`writeRoleFile`、`mountNativeTree`、`writeHomePatch`）。如果没有统一的数据形状，工作实例的每类输入都要同时定义目标字段和独立的场景字段，每新增一种种子配置都会增加一套合并代码。

DSH 的两个行为决定了设计方向。第一，设置页读取的是 profile 层（`$DSH_HOME/profiles/web/cordis.patch.yml`）而非 home 层，所以修改模型路由必须同时到达设置页和会话。第二，隔离基线（关闭 `hmr` 和 `client-hmr`、设置 `workspace-controller.documentsDirectory`）必须应用到每个工作实例。

早先 `prepare --reset` 会直接删除工作实例目录，丢掉验证智能体可能还在阅读的会话文件和日志。

## 决策

1. `Target` 和 `Scenario` 共用一个可选的 `Seed` 结构（后续在 ADR 0002 扩展为四个根目录：`profile`、`workspace`、`dshHome`、`home`、`profileHome`、`env`、`mounts`）。目标就是一个 `Seed`，场景是 `{ id, steps, rubric, targets? }` 加上同一组种子配置字段。先应用目标种子配置，再叠加合并场景种子配置。`packages` 拼接并去重；`patch` 中 `id` 相同的场景行原位替换目标行，没有 `id` 的行按顺序追加。两侧同时声明同一个 `files`、`assets` 或 `env` 键会报错。
2. 用户的 `profile.patch` 行写入设置页读取的 profile 层（`$DSH_HOME/profiles/web/cordis.patch.yml`），隔离基线写入 home 层（`$DSH_HOME/cordis.patch.yml`）。`id` 相同的用户行优先，并把对应的基线行从 home 层移除。
3. `prepare --reset` 在重建前先停止容器，把旧工作实例目录移到 `<stateDir>/archive/<key>-<timestamp>-<pid>/`。`<key>` 由配置文件路径、目标和场景 id 计算哈希，手动预览使用空场景 id（`""`）参与哈希，因此名为 `preview` 的场景不会与同目标的手动预览碰撞。`stop` 把文件留在原处，CLI 绝不删除工作实例证据。

## 后果

- 一套 schema、一条校验路径和一个 `mergeSeeds` 覆盖所有种子配置类型。目标不需要为模型提供方、角色文件或原生技能树设专门的配置块，它们就是 `profile.patch` 行、`home.files` 和 `mounts`。
- 新增种子配置类型只需在共享的 `Seed` 结构上加一个字段，而不是做目标独有的功能。
- 通过 `profile.patch` 行设置的模型路由会同时出现在设置页和会话里。
- `--reset` 重试会保留旧证据供检查，归档目录会一直增长直到有人清理。
- 用户 patch 行可以覆盖 `hmr`、`client-hmr` 或 `workspace-controller` 基线，这是把基线放在同一层栈中的代价。
