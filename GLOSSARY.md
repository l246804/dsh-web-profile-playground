# Web profile playground

一个准备隔离 DSH Web profile 环境的演练场，供插件作者按目标（Target）和场景（Scenario）安全演练与验证插件，而不影响本机 DSH 环境。

本文件也是全仓库中英文写作的统一术语标准。英文规范词写在 `**Term**:` 标题中，中文规范译名写在 `中文：` 行中。

## Language

**Playground**:
中文：演练场
准备隔离 DSH Web profile 工作实例的 npm CLI 包和文档。它只负责准备环境，不驱动浏览器，也不判定结果。
_Avoid_: 验证场, 游乐场, runner, harness

**Scenario**:
中文：场景
一项命名的检查。包含 `id`、步骤（`steps`）、评分标准（`rubric`），以及可选的适用目标（`targets`）和种子配置字段。
_Avoid_: case, test, 测试用例, 用例

**Target**:
中文：目标
一次运行使用的命名初始状态，由一组种子配置字段构成。例如插件安装前后的两个目标。
_Avoid_: variant, environment, 变体, 环境矩阵

**Worker**:
中文：工作实例
一个场景在一个目标下运行起来的隔离 DSH Web profile 实例，拥有自己的 `DSH_HOME`、系统家目录、工作区和访问 URL，运行在独立容器中。
_Avoid_: 把 sandbox、container 当作本词的同义词；散文中不写英文小写 worker（代码符号或输出标签除外）

**Verifying agent**:
中文：验证智能体
按验证技能操作页面、收集证据并逐项判定的执行者，可以是人，也可以是 AI 智能体。
_Avoid_: 验证员, verifying worker

**Report**:
中文：报告
插件侧可选的验证结果文件。格式和使用方式由插件自己决定，核心不定义也不读取。
_Avoid_: 结果单

**Manual preview**:
中文：手动预览
不带场景的 `prepare` 调用。只应用目标的种子配置、启动工作实例并输出 URL，供人直接操作页面。
_Avoid_: 自由预览, 手动测试模式

**Archive**:
中文：归档
`--reset` 重建工作实例前移走旧实例全部文件的目录，用于保留证据。
_Avoid_: backup, trash, 备份, 回收站

**Seed**:
中文：种子配置
工作实例启动前写入的初始文件、环境变量、`profile` 包与 `patch` 配置和挂载项。目标和场景都可以声明这些字段。
_Avoid_: 种子文件, 播种数据, 预置种子（作名词术语时统一叫种子配置）

## 写作用词约定

- 中文散文优先使用上表的中文规范译名。首次出现可括注英文，例如「工作实例（worker）」，后文直接写「工作实例」。
- 代码标识符始终保留英文并加反引号，例如 `targets`、`steps`、`rubric`、`path`、`--target`、`--scenario`、`state.json`。
- `profile` 与 `patch` 遵循 DSH 官方中文习惯保留英文：写「`web` profile」「patch 层」「patch 行」，不写「档案」「补丁行」。`patch` 单独作为普通词使用时不加反引号，字段名 `profile.patch` 必须加反引号。
- 常用词统一译法：agent → 智能体；agent preset → 智能体预设；skill → 技能；session → 会话；workspace → 工作区；plugin → 插件；prompt → 提示词；flag → 选项或参数；screenshot marker → 截图标记；complete screenshot → 完整截图；rubric item → `rubric` 项。
- 鉴权 `token` 译为「访问令牌」（例如「URL 自带的访问令牌」）；模型计费或长度语境的 token 保留 `token`。
