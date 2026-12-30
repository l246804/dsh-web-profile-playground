# Domain documents

<p>English · <a href="./domain.zh.md">中文</a></p>

This repository has one domain context at the root. Its terms live in [the glossary](../../GLOSSARY.md) (`GLOSSARY.md`) and its decision records live in the [ADRs directory](../adr/).

<a id="glossary"></a>
## Glossary

Reach for the glossary in three cases: naming or renaming a domain concept, writing user-facing prose or tests, and meeting a term that is missing or ambiguous. Preferred English terms sit in `**Term**:` headings and their canonical Chinese translations in `中文：` lines. Use the English term in English `.md` files and the Chinese translation in `.zh.md` prose, with code identifiers in English backticks.

Update `GLOSSARY.md` in the same change that introduces or renames a term. When a term is missing or ambiguous, check first whether an existing entry already expresses the concept, then use the [domain-modeling skill](../../.agents/skills/domain-modeling/SKILL.md) to resolve the term and update the glossary. The skill is listed in `skills-lock.json` and installed under `.agents/skills/domain-modeling`; on a fresh clone, restore it from the lock file with `npx skills experimental_install`, which works with both newer and older `skills` CLI versions.

<a id="adrs"></a>
## Decision records

Read the relevant ADRs in `docs/adr/` before changing a module boundary, a seed shape, the patch layer split or another recorded trade-off. When a proposal conflicts with a recorded decision, cite the ADR by title or filename and explain what has changed since it was accepted.

Write an ADR when a change settles a hard-to-reverse trade-off or supersedes part of a recorded decision; a refactor that preserves the decision and its rationale needs no ADR change. Use the `domain-modeling` skill to judge whether a trade-off warrants a record and to draft it.

This repository keeps the paired format of [ADR 0001](../adr/0001-shared-seed-and-patch-layers.md):

- One pair per decision: `docs/adr/NNNN-*.md` in English and `docs/adr/NNNN-*.zh.md` in Chinese.
- Heading `# 000X <title>` followed by `## Status`, `## Context`, `## Decision` and `## Consequences`; Chinese files use `## 状态`, `## 背景`, `## 决策` and `## 后果`.
- When a new decision supersedes part of an old ADR, write a new ADR explaining why the old approach is replaced, and update the old ADR's `Status` section, `状态` in Chinese files, in both language files with a pointer to the superseding ADR. Keep the old record in place.

This differs from the `domain-modeling` default template, which keeps optional sections to a minimum and deletes replaced ADRs. This repository keeps the full four-section structure and retains superseded ADRs so the history stays readable.
