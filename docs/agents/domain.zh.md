# 领域文档

<p><a href="./domain.md">English</a> · 中文</p>

本仓库在根目录下只有一个领域上下文。术语集中在[术语表](../../GLOSSARY.md)（`GLOSSARY.md`），决策记录存放在 [ADR 目录](../adr/)。

<a id="glossary"></a>
## 术语表

以下三种情况先查术语表：给领域概念命名或重命名、撰写用户文档或测试、遇到缺失或有歧义的词。英文规范词写在 `**Term**:` 标题里，规范中文译名写在 `中文：` 行中。英文 `.md` 文件使用英文术语，中文 `.zh.md` 正文使用中文译名，代码标识符保留英文反引号。

新增或重命名术语时，在同一次改动里更新 `GLOSSARY.md`。遇到缺失或有歧义的术语时，先确认已有词条是否能表达该概念，再用 [domain-modeling 技能](../../.agents/skills/domain-modeling/SKILL.md)确定用词并写入术语表。该技能列在 `skills-lock.json` 中，安装在 `.agents/skills/domain-modeling` 下；全新克隆仓库后运行 `npx skills experimental_install` 从锁文件恢复，新旧版本的 `skills` CLI 都兼容此命令。

<a id="adrs"></a>
## 决策记录

改动模块边界、种子配置结构、patch 层拆分或其他已记录的取舍前，先读 `docs/adr/` 下相关的 ADR。提案与已记录的决策冲突时，用标题或文件名引用对应 ADR，并说明自它被采纳以来发生了什么变化。

如果一项改动确立了难以回退的取舍，或取代了部分已记录的决策，就写一份 ADR；保留原决策及其理由的重构不需要改动 ADR。某项取舍是否值得记录、如何起草，使用 `domain-modeling` 技能判断。

本仓库沿用 [ADR 0001](../adr/0001-shared-seed-and-patch-layers.zh.md) 的成对格式：

- 每个决策一对文件：英文 `docs/adr/NNNN-*.md`，中文 `docs/adr/NNNN-*.zh.md`。
- 标题为 `# 000X <title>`，随后是 `## Status`、`## Context`、`## Decision` 和 `## Consequences` 四节，中文文件对应写 `## 状态`、`## 背景`、`## 决策` 和 `## 后果`。
- 新决策取代旧 ADR 的部分内容时，新建 ADR 解释为什么替换旧方案，并在旧 ADR 中英文两份文件的 `Status` 或 `状态` 小节写指向新 ADR 的标注。旧记录保留在原处。

`domain-modeling` 的默认模板只保留最简段落和少量可选小节，并删除被取代的 ADR。本仓库保留完整的四节结构，也保留被取代的 ADR，让历史保持可读。
