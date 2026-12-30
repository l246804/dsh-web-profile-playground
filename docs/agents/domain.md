# Domain documents

This repository has one domain context at the repository root. Its glossary is `GLOSSARY.md`. Its decisions live in `docs/adr/`.

Before exploring an area, read the root `GLOSSARY.md`. Read relevant decisions in `docs/adr/`. If these documents do not yet exist, continue with the task.

Use the glossary's preferred terms in proposals, issues, and tests. Each glossary entry lists its English term (`**Term**:`) and canonical Chinese translation (`中文：`); use the English term in English `.md` files and the Chinese translation in prose in `.zh.md` files (keeping code identifiers in English backticks per the glossary's writing conventions). When a word is missing, check whether an existing term already expresses the concept. Bring genuinely new or ambiguous language to `domain-modeling` during design. It creates a glossary when a term is settled and an ADR directory when a decision warrants a record. New ADRs must be written in English `docs/adr/NNNN-*.md` with a matching `docs/adr/NNNN-*.zh.md` Chinese counterpart.

If a proposal conflicts with a recorded choice, identify the record by its title or filename and explain what warrants reconsidering it.

Before finishing an implementation or review, check whether the work settled a new design trade-off or changed a recorded decision. For a new choice, use `domain-modeling` to decide whether to propose an ADR. When a new decision supersedes an old one, follow the skill's ADR format to replace the old record and explain why the old approach was dropped. A refactor that preserves the choice and its rationale needs no ADR edit.
