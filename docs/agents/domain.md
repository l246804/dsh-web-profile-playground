# Domain documents

<p>English · <a href="./domain.zh.md">中文</a></p>

This repository has one domain context at its root. Its glossary is [GLOSSARY.md](../../GLOSSARY.md) and its decision records live in [docs/adr/](../adr/).

Before exploring an area, read `GLOSSARY.md` and relevant ADRs in `docs/adr/`. If one of them does not exist yet, continue with the task.

Use the glossary's preferred terms in proposals, issues and tests. Each glossary entry lists its English term (`**Term**:`) and canonical Chinese translation (`中文：`). Use the English term in English `.md` files and the Chinese translation in `.zh.md` prose, keeping code identifiers in English backticks per the glossary's conventions.

When a term is missing or ambiguous, check whether an existing glossary term already expresses the concept. Use the `domain-modeling` skill for new or contested terms and for deciding whether a design trade-off warrants an ADR. It is installed locally in this repository under `.agents/skills/domain-modeling` (tracked in `skills-lock.json`); restore it with `npx skills install` when working from a fresh clone.

When proposing a change that conflicts with a recorded decision, cite the ADR by title or filename and explain what has changed since it was accepted.

Before finishing an implementation or review, check whether the work settled a new design trade-off or superseded a recorded decision. For a new ADR, create a pair `docs/adr/NNNN-*.md` in English and `docs/adr/NNNN-*.zh.md` in Chinese. When a new decision supersedes part of an old ADR, write a new ADR explaining why the old approach is being replaced and update the old ADR's `Status` section in both language files to point to the superseding ADR, keeping the historical record intact. A refactor that preserves the decision and its rationale does not need an ADR change.
