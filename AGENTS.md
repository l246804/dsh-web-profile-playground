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

- User-facing CLI contract and configuration reference: [README.md](./README.md) and [README.zh.md](./README.zh.md) (always edit both together). Internal module architecture links to them instead of duplicating them.
- Development and release guide: [CONTRIBUTING.md](./CONTRIBUTING.md).
- Agent verification workflow (browser driving, screenshots, session evidence, `rubric` verdicts): [skills/dsh-web-profile-playground/SKILL.md](./skills/dsh-web-profile-playground/SKILL.md). Example READMEs link to it rather than restating its steps.
- Examples index and shared prerequisites: [examples/README.md](./examples/README.md); per-example READMEs document only what is specific to that example.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`.
