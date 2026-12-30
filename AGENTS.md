# AGENTS.md

<p>English · <a href="./AGENTS.zh.md">中文</a></p>

## Commands

This repository uses Vite+ (`vp`). Run `vp install` after pulling, and run `pnpm run ci` (build, lint/format checks, typecheck and tests) before committing code changes. `bumpp` also runs this check chain automatically via `preversion` before a release.

## Terms, decisions and module boundaries

- Follow the [glossary](GLOSSARY.md) for canonical terms. Follow the [domain guide](docs/agents/domain.md) for recorded decisions, and add an ADR in the [ADRs directory](docs/adr/) when a new trade-off warrants a record.
- Module boundaries and dependencies are maintained in [architecture](docs/architecture.md). Before changing a module boundary, read it and update the module tables in both its English and Chinese versions.

<a id="sync-docs-with-code"></a>
## Sync docs when `src/` changes

When you change behavior, flags, JSON output or validation rules in `src/`, update every affected doc and bundled skill in the same change. Trace callers in the code to find the impact instead of editing only the first place you notice.

Check by the responsibility that changed:

| What changed | Documents and skills to review and sync |
| --- | --- |
| CLI commands, flags, `--json` output shape, `error.code` values or exit codes | Both root READMEs (CLI contract and quick-start commands); both bundled skills (workflow steps and CLI reference); command examples in the examples READMEs; the CLI row in `docs/architecture.md` and `.zh.md` |
| Config, scenario or seed fields, defaults, validation or merge rules | Both root READMEs (Configuration chapter); both bundled skills (mode selection, target/scenario preconditions and config error notes); config and scenario files under `examples/` plus any affected example READMEs |
| Worker lifecycle, `state.json` fields, `prepare` return fields, `stop` scope, archives, mounts or network behavior | Both root READMEs (Overview, Quick start, `prepare` fields and `list`/`stop` notes); both bundled skills (workflow steps, `prepare` field table and session evidence scope); runtime and layout sections in `docs/architecture.md` and `.zh.md` |
| Worker image, version pinning, `doctor` checks or `Dockerfile` | Both root READMEs (Requirements, Containers and network, and the related command rows); both bundled skills (environment check step); both `CONTRIBUTING` files if local development image setup changes |
| Skill instructions, workflow rules, or skill path lookup logic | Both `SKILL.md` and `SKILL.zh.md` together; the Verification skill chapter in both root READMEs; the skill row in `docs/architecture.md` and `.zh.md`; related tests if skill filenames or language options change |
| Version requirements (Node, DSH, pnpm), package name, binary name or published `files` | Badges and Requirements in both root READMEs; Setup in both `CONTRIBUTING` files; `Dockerfile` if the base-image pnpm version changes |

Two final checks for any such change:

1. If a flag, field, error code or path was renamed or removed, grep the repository for the old name and clean up docs, skills, comments and tests.
2. After editing command examples or scripts in READMEs or skills, run them to confirm they still work.

<a id="doc-ownership-and-i18n"></a>
## Documentation ownership and localization

Each fact has one canonical home; link to it instead of restating it:

- User-facing CLI contract and configuration reference: [English README](README.md), paired with `README.zh.md`.
- Agent workflow for driving workers: [English bundled skill](skills/dsh-web-profile-playground/SKILL.md), paired with `SKILL.zh.md`. Skills must be self-contained: never send the agent to `README.md` or `GLOSSARY.md` for rules, and never mention other projects' commands or concepts.
- Contributor workflow, checks and PR rules: [English CONTRIBUTING](CONTRIBUTING.md), paired with `CONTRIBUTING.zh.md`; both link here for sync, localization and commit rules rather than duplicating them.
- Module boundaries and internal runtime mechanics: [English architecture guide](docs/architecture.md), paired with `docs/architecture.zh.md`.
- This guide (`AGENTS.md` and `AGENTS.zh.md`) and the domain guide follow the same document pair rules.
- Examples: the examples index covers shared prerequisites and CLI entry points; each example README covers only that example's own config, files, scripts and scenario steps. Example READMEs must not repeat CLI output schemas or error tables.

Localization and writing rules:

- Translated prose docs live as pairs: English in `.md` and Chinese in `.zh.md` beside it, with an `English · 中文` switcher near the top. Term-mapping tables like `GLOSSARY.md` live in one file pairing English headwords with Chinese translations and Chinese definitions. Never mix Chinese prose into English docs or leave untranslated English prose in Chinese docs. Code identifiers, flags, paths and error codes stay in backticks.
- Use plain positive rules rather than long lists of exceptions and parenthetical asides. Keep link text short and descriptive rather than raw paths. Links in `.zh.md` files point to the `.zh.md` counterpart whenever one exists, and to `.md` otherwise (except the language switcher line itself).
- Keep paired files structurally aligned: matching headings and identical `<a id="...">` ids across the pair. `SKILL.md` and `SKILL.zh.md` must also have identical line counts, line-by-line alignment, inline backtick sequences and character-identical code blocks.
- Prefer general behavior rules over volatile details like exhaustive error-code-to-flag lists or parser suffix lists. Point readers to `--help` and error messages for exact enumeration when it is not a stable contract, rather than singling out one command with "except" clauses.
- Keep historical decisions in ADRs faithful in both `.md` and `.zh.md` when updating them.

<a id="commits"></a>
## Commits

Use Conventional Commits: `type(scope): subject`. Release notes are generated by `changelogithub` from commit messages.
