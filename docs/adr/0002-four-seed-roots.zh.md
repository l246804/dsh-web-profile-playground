# 0002 四个互不相同且共用同一文件结构的种子根目录

<p><a href="./0002-four-seed-roots.md">English</a> · 中文</p>

## 状态

已接受，2026-12-29。

## 背景

容器里 `DSH_HOME=/dsh/home` 和 `HOME=/dsh/home` 原本指向同一个目录，导致 `home.files` 混淆了两个不同的概念。`$DSH_HOME` 存放 DSH 数据：profile、会话、`cordis.patch.yml`、`.env` 和全局 `$DSH_HOME/AGENTS.md`；操作系统 `HOME`（`os.homedir()`、`~`）存放 shell rc 文件和默认的 `$DSH_AGENTS_HOME`（`~/.agents`）。`web` profile 还有自己的目录 `$DSH_HOME/profiles/web`，用来放 profile 专属文件。

此外，`home.assets` 原先带一个 `root` 字段，允许同一节配置写入不同的根目录，既重复了目标位置的选择，又掩盖了路径冲突。

## 决策

1. 在容器里把 `DSH_HOME`（`/dsh/dsh-home`）与操作系统 `HOME`（`/dsh/home`）分开。
2. 提供四个种子根目录，统一使用 `{ files, assets }` 结构：`workspace`、`dshHome`、`home` 和 `profileHome`（`profileHome` 位于 `dshHome` 内部，无需额外挂载）。`profileHome` 文件在 profile 初始化完成后写入，避免初始化把它们覆盖掉。
3. 从 `assets` 中移除 `root` 字段，资源只落在所属根目录下。
4. `dshHome` 和 `profileHome` 下的 `cordis.patch.yml` 保留给 `profile.patch` 管理，`profileHome` 下的 `package.json` 保留给 `profile.packages` 管理，拒绝直接用文件种子写入这些文件名。
5. `PACKAGE_NAME`、`PACKAGE_VERSION` 和 CLI 元数据统一放在 `src/package-meta.ts`，从 `package.json` 读取。

## 后果

- 调用方需要明确文件属于哪个根目录；四个根目录行为完全一致，跨根目录文件冲突在结构上不会发生。
- 在宿主机上读取本工作实例 DSH 目录的脚本和智能体用 `data.dshHome` 而非 `data.home`（后者只是容器操作系统家目录）。读取会话记录本身则通过当前运行版本的 DSH 接口，不直接解析磁盘原始文件。
- 包名、版本、命令名和最低 Node 版本统一以 `package.json` 为来源，不再与源码常量各自漂移。
