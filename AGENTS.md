# AGENTS.md

## Project documentation

- Before changing a module boundary, consult [the architecture guide](docs/architecture.md) and update its module table.
- At the start of a task, follow [the domain guide](docs/agents/domain.md) to find relevant terms and decisions. Before finishing, check whether any new or changed decision warrants an ADR.

## Commands

This repository uses Vite+ (`vp`):

- `vp install` after pulling
- `vp run build`
- `vp check`
- `vp test`

Run `pnpm run ci` for the full check chain (`build` + `check` + `typecheck` + `test`); it runs automatically before `bumpp` bumps a version.

## Docs

Keep each kind of information in one maintained place and update its counterparts in the same change:

- Internationalization convention: English prose lives in `.md` files and Chinese translations live beside them in `.zh.md` files with a matching heading structure and an `English · 中文` switcher at the top. Never mix Chinese paragraphs into English documents or leave untranslated English prose in Chinese documents (code identifiers, CLI flags, paths and error codes stay in English with backticks). Follow the canonical bilingual terms in [GLOSSARY.md](./GLOSSARY.md). Internal links in `.zh.md` files point to the `.zh.md` counterpart whenever one exists, and to the `.md` file otherwise.
- User-facing CLI contract and configuration reference: [README.md](./README.md) and [README.zh.md](./README.zh.md) (always edit both together, keeping the `<a id="...">` anchor ids identical). Internal module architecture links to them instead of duplicating them.
- Development and release guide: [CONTRIBUTING.md](./CONTRIBUTING.md) and [CONTRIBUTING.zh.md](./CONTRIBUTING.zh.md) (always edit both together).
- Internal architecture: [docs/architecture.md](./docs/architecture.md) and [docs/architecture.zh.md](./docs/architecture.zh.md) (always edit both together).
- Design decisions: each `docs/adr/NNNN-*.md` has a `.zh.md` counterpart beside it (always edit both together; keep historical decisions faithful in both).
- Agent verification workflow (browser driving, screenshots, session evidence, `rubric` verdicts): [skills/dsh-web-profile-playground/SKILL.md](./skills/dsh-web-profile-playground/SKILL.md) and [SKILL.zh.md](./skills/dsh-web-profile-playground/SKILL.zh.md) (always edit both together with matching line-by-line structure and identical code blocks; skill loaders and `dsh-playground skill` use `SKILL.md`). Example READMEs link to `SKILL.md` rather than restating its steps.
- Examples index and shared prerequisites: [examples/README.md](./examples/README.md) and [examples/README.zh.md](./examples/README.zh.md); each `examples/*/README.md` has a `README.zh.md` counterpart and documents only what is specific to that example (always edit each pair together).

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`.
