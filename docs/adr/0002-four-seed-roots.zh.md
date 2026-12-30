# 0002 四个互不相同且共用同一文件结构的种子根目录

<p><a href="./0002-four-seed-roots.md">English</a> · 中文</p>

## 状态

已接受，2026-12-29。

## 背景

容器里 `DSH_HOME=/dsh/home` 和 `HOME=/dsh/home` 指向同一个目录。结果 `home.files` 混淆了两个不同的 DSH 概念。`$DSH_HOME` 是 DSH 读取 profile、会话、`cordis.patch.yml`、`.env` 和全局 `$DSH_HOME/AGENTS.md` 的地方。操作系统 `HOME`（`os.homedir()`、`~`）是 shell rc 文件和默认 `$DSH_AGENTS_HOME`（`~/.agents`）所在的位置。一个 web profile 还有自己的文件夹 `$DSH_HOME/profiles/web`，用于存放 profile 本地文件。

`home.assets` 以前还有一个 `root` 字段，允许一个配置节写入两个不同的根目录，这既重复了目标位置的选择，又掩盖了冲突。

## 决策

1. 在容器中把 `DSH_HOME`（`/dsh/dsh-home`）和操作系统 `HOME`（`/dsh/home`）分开。
2. 提供四个种子根目录，共用完全相同的 `{ files, assets }` 结构：`workspace`、`dshHome`、`home` 和 `profileHome`（最后一个位于 `dshHome` 内，不需要额外挂载）。`profileHome` 文件在 profile 设置之后写入，这样设置不会把它们清掉。
3. 从 `assets` 中移除 `root`：所属的根目录是资源唯一落盘的位置。
4. `cordis.patch.yml`（`dshHome` 和 `profileHome`）和 `package.json`（`profileHome`）不能直接作为文件预置；它们归 `profile.patch` 和 `profile.packages` 管理。
5. 把 `PACKAGE_NAME`、`PACKAGE_VERSION` 和 `CLI` 元数据保留在 `src/package-meta.ts`，从 `package.json` 读取。

## 后果

- 调用方必须知道文件属于哪个根目录，但每个根目录的行为完全相同，跨根目录的文件冲突从结构上就不可能发生。
- 在宿主上读取 DSH 状态的脚本和智能体应使用 `data.dshHome`（用于会话和 `.env`），而不是 `data.home`。
- 包名、版本、可执行文件名和最低 Node 版本不再在 `package.json` 与源码常量之间出现不一致。
