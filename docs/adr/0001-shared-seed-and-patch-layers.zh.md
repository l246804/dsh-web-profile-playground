# 0001 共享的种子配置与 patch 层

<p><a href="./0001-shared-seed-and-patch-layers.md">English</a> · 中文</p>

## 状态

已接受，2026-12-29。实现期间有细化：
- 种子根目录的命名和四个根目录（`workspace`、`dshHome`、`home`、`profileHome`）在 ADR 0002 中定稿。
- 第 3 条的归档目录名包含进程 id（`<key>-<timestamp>-<pid>`），`key` 以空场景 id 作为手动预览标记参与哈希（因此名为 `preview` 的场景绝不会与手动预览碰撞）。

## 背景

通用核心取代了 dsh-pstack 演练场的 `variant`、环境矩阵和专用辅助函数（`writePstackSettings`、`writeRoleFile`、`mountNativeTree`、`writeHomePatch`）。如果没有统一的数据形状，一个工作实例所预置的每样东西都需要一份目标副本和一份场景副本，而且每新增一种种子配置都会增加新的合并代码。

来自 DSH 的两个细节决定了其余设计。设置页读的是 profile 层（`$DSH_HOME/profiles/web/cordis.patch.yml`），不是 home 层。用户修改模型路由后，期望设置页与会话保持一致。隔离基线（关闭 `hmr`、关闭 `client-hmr`、设置 `workspace-controller` 的 `documentsDirectory`）必须适用于每个工作实例。

`prepare --reset` 以前会删除工作实例目录。这会丢掉验证智能体可能正在读的会话文件和日志。

## 决策

1. `Target` 和 `Scenario` 共用一个可选的 `Seed` 结构：`profile`、`workspace`、`home`、`env`、`mounts`。一个目标就是一个 `Seed`。一个场景是 `{ id, steps, rubric, targets? }` 再加上相同的字段。目标种子配置先应用，场景种子配置后应用。`packages` 无重复地拼接。在 `patch` 中，与目标行同 `id` 的场景行会替换目标行，没有 `id` 的行按顺序追加。两侧同时为 `files`、`assets` 或 `env` 声明同一个键是错误。
2. 用户的 `profile.patch` 行写入 profile 层（`$DSH_HOME/profiles/web/cordis.patch.yml`），即设置页读取的那一层。隔离基线是一个 home 层（`$DSH_HOME/cordis.patch.yml`）。同 id 的用户行优先，并把那一行从 home 基线中移除。
3. `prepare --reset` 在重建之前停止容器，并把旧的工作实例目录移到 `<stateDir>/archive/<key>-<timestamp>/`。`stop` 把文件留在原处。CLI 不删除任何工作实例证据。

## 后果

- 一套 schema、一条校验路径和一个 `mergeSeeds` 覆盖所有种子配置类型。目标不再需要为提供方、角色文件或原生技能树设专门的块；它们就是 `profile.patch` 行、`home.files` 和 `mounts`。
- 新的种子配置类型只是共享 `Seed` 结构上的一个字段，而不是目标独有的功能。
- 由 `profile.patch` 行设置的模型路由会同时出现在设置页和会话中。
- `--reset` 重试会保留旧证据供检查。归档会不断增长，直到有人清理它。
- 用户的 patch 行可以覆盖 `hmr`、`client-hmr` 或 `workspace-controller` 基线。这是把基线放在同一层栈中的代价。
