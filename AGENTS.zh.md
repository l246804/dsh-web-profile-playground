# AGENTS.md

<p><a href="./AGENTS.md">English</a> · 中文</p>

## 术语、决策与模块边界

- [术语表](GLOSSARY.md)收录英文规范词与中文译名。命名或重命名概念、撰写面向用户的正文或测试前，先读领域文档指引的[术语表规则](docs/agents/domain.zh.md#glossary)。
- 领域文档指引的[决策记录](docs/agents/domain.zh.md#adrs)说明已记录的决策和 ADR 流程。改动已有取舍前先读它，新的 ADR 写在 [ADR 目录](docs/adr/) 中。
- 架构说明的[模块地图](docs/architecture.zh.md#module-map)列出模块边界与内部依赖关系。模块边界变化时同步更新中英文两份文档的模块表。

<a id="sync-docs-with-code"></a>
## 代码改动时同步文档

把文档和技能更新与对应的代码改动放在同一次改动里。先顺着代码的调用关系确认完整影响面，再动手修改。下表按发生变化的职责范围列出需要核对的文档、技能和测试。

表中提到的文档和技能都按英文和中文成对维护，成对文件一起更新。

| 改动类型 | 需要同步核对的内容 |
| --- | --- |
| 命令行命令、选项或参数、`--json` 输出结构、`error.code` 取值或退出码 | 根 README 的[命令行契约](README.zh.md#cli-contract)（含 `clean` 与 `doctor` 的 `config` 检查）和[快速开始](README.zh.md#quick-start)（含 `package.json` 脚本模板）；随包技能的工作流程步骤和命令行参考；示例 README 中的命令示例；架构说明里的命令行模块行 |
| 配置项、场景定义、种子配置字段、默认值、校验或合并规则 | 根 README 的[配置](README.zh.md#configuration)（含仅脚本配置模块限制与 `runtime.publicHost`）和[合并规则](README.zh.md#merge-rules)；随包技能里的配置与目标准备、模式选择、目标与场景前置条件和配置类错误说明；`examples/` 下的配置与场景文件以及受影响的示例 README |
| 工作实例生命周期、`state.json` 字段、`prepare` 返回字段、`stop` 与 `clean` 范围、归档、目录布局、挂载或网络行为 | 根 README 的[概览](README.zh.md#overview)、[快速开始](README.zh.md#quick-start)、`prepare` 字段和 `list`/`stop`/`clean` 说明；随包技能的工作流步骤、`prepare` 字段表和会话证据读取范围；架构说明的工作实例布局与运行环境章节 |
| 工作实例镜像、版本对齐规则、`doctor` 检查或 `Dockerfile` | 根 README 的[快速开始](README.zh.md#quick-start)环境要求、[容器与网络](README.zh.md#containers-and-runtimes)和相关命令行说明；随包技能的环境检查步骤；开发镜像的搭建方式变化时同步贡献指南 |
| 技能说明、工作流程规则或技能路径查找逻辑 | [随包技能](skills/dsh-web-profile-playground/SKILL.zh.md)；根 README 的[验证技能](README.zh.md#how-verification-works)章节；架构说明里的技能模块行；技能文件名或语言选项变化时同步相关测试 |
| Node、DSH、pnpm 的版本要求、包名、可执行文件名或发布打包范围 | 根 README 的徽标与环境要求；贡献指南的环境搭建部分；基础镜像 pnpm 版本变化时同步 `Dockerfile` |

每次此类改动都做两项收尾检查：

1. 选项或参数、字段、错误码或路径被改名或删除时，在仓库内全局搜索旧名字，清理文档、技能、注释和测试里的残留。
2. 实际运行你在 README 或技能里改过的每条命令示例和脚本，确认仍然可用。

<a id="doc-ownership-and-i18n"></a>
## 文档归属与本地化规则

每类事实只在一个地方维护；其他文档链接过去，不重复抄写：

- 命令行契约与配置说明：见[根 README](README.zh.md)。改动命令、选项或参数、配置字段或错误码前先读它。
- 示例文档：[示例总览](examples/README.zh.md)写共用前提与命令行入口。各示例 README 只写本示例的配置、文件、脚本与场景步骤。运行示例前先读示例总览。示例 README 的命令行输出结构和错误码表链接到根 README。
- 驱动工作实例的智能体流程：见[随包技能](skills/dsh-web-profile-playground/SKILL.zh.md)。启动工作实例或运行场景前先读它。技能必须自成一体：所需规则直接写进技能正文，规则指令里不放指向 `README.md` 或 `GLOSSARY.md` 的链接，并且只使用本项目的命令与概念。
- 贡献流程、环境搭建、检查与提交 PR 规则：见[贡献指南](CONTRIBUTING.zh.md)。搭建环境或提交 PR 前先读它。它链接回本文件获取同步、本地化和提交规则。
- 模块边界与内部运行机制：见[架构说明](docs/architecture.zh.md)。改动模块边界或内部运行行为前先读它。

本地化与写作约定：

- 需要翻译的自然语言文档成对维护：英文写在 `.md`，中文写在同目录的 `.zh.md`，文件顶部附近保留 `English · 中文` 切换链接。术语映射表如 `GLOSSARY.md` 采用单文件维护，以英文词条配对中文译名和中文释义。英文文档写英文正文，中文文档写中文正文；代码标识符、选项或参数、路径和错误码用英文反引号。
- 写正面的通用规则，只有正面规则无法表达时才列出例外。链接文字写简短说明；路径本身需要出现时用反引号写在正文里。中文文件中的链接在有 `.zh.md` 对应文件时指向中文版，否则指向 `.md`。顶部的语言切换行是唯一例外。
- 成对文件保持结构对应：标题层级一致，`<a id="...">` 显式锚点完全一致。`SKILL.md` 和 `SKILL.zh.md` 还要保持行数相同、逐行对齐、行内反引号片段顺序一致以及代码块逐字符相同。
- 写通用的行为规则。非稳定契约的精确枚举交给 `--help` 和报错信息说明。常见例子包括完整的错误码清单和支持的文件后缀。
- 修改 ADR 时保持 `.md` 和 `.zh.md` 中的历史结论原意不变。

<a id="commits"></a>
## 提交规范

使用 Conventional Commits 规范，格式为 `type(scope): subject`。`changelogithub` 根据提交信息生成发版说明。
