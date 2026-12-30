# AGENTS.md

<p>English · <a href="./AGENTS.zh.md">中文</a></p>

## Terms, decisions and module boundaries

- The [glossary](GLOSSARY.md) holds the canonical English terms and Chinese translations. Read the domain guide's [glossary rules](docs/agents/domain.md#glossary) before naming or renaming a concept or writing user-facing prose or tests.
- The domain guide's [decision records](docs/agents/domain.md#adrs) cover recorded decisions and the ADR process. Read them before changing a recorded trade-off, and write new ADRs in the [ADRs directory](docs/adr/).
- The architecture guide's [module map](docs/architecture.md#module-map) lists module boundaries and internal dependencies. Update the module table in both language versions when a boundary changes.

<a id="sync-docs-with-code"></a>
## Sync docs with code changes

Include doc and skill updates in the same change as the code they describe. Trace callers in the code to find the full impact before editing. The table maps each kind of change to the docs, skills and tests to review.

Docs and skills named in the table come in English and Chinese pairs. Update both files of a pair together.

| What changed | Docs, skills and tests to review |
| --- | --- |
| CLI commands, flags, `--json` output shape, `error.code` values or exit codes | Root README [CLI contract](README.md#cli-contract) (including `clean` and the `doctor` `config` check) and [quick start](README.md#quick-start) (including the `package.json` script templates); bundled skill workflow steps and CLI reference; command examples in example READMEs; the CLI row in the architecture guide |
| Configuration, scenario or seed fields, defaults, validation or merge rules | Root README [configuration](README.md#configuration) (including script-only config modules and `runtime.publicHost`) and [merge rules](README.md#merge-rules); bundled skill config and target preparation, mode selection, target and scenario preconditions and config error notes; config and scenario files under `examples/` and any affected example READMEs |
| Worker lifecycle, `state.json` fields, `prepare` return fields, `stop` and `clean` scope, archives, directory layout, mounts or network behavior | Root README [overview](README.md#overview), [quick start](README.md#quick-start), `prepare` fields and `list`/`stop`/`clean` notes; bundled skill workflow steps, `prepare` field table and session evidence scope; worker layout and runtime sections of the architecture guide |
| Worker image, version pinning, `doctor` checks or `Dockerfile` | Root README [quick start](README.md#quick-start) requirements, [containers and network](README.md#containers-and-runtimes) and related command rows; bundled skill environment check step; the contributor guide when development image setup changes |
| Skill instructions, workflow rules or skill path lookup logic | The [bundled skill](skills/dsh-web-profile-playground/SKILL.md); the [verification skill](README.md#how-verification-works) chapter of the root README; the skill row in the architecture guide; related tests when skill filenames or language options change |
| Version requirements for Node, DSH and pnpm, package name, binary name or published `files` | Badges and requirements in the root README; setup in the contributor guide; `Dockerfile` when the base-image pnpm version changes |

Two closing checks for every such change:

1. When a flag, field, error code or path is renamed or removed, grep the repository for the old name. Clean up docs, skills, comments and tests that still mention it.
2. Run every command example or script you edit in a README or skill and confirm it still works.

<a id="doc-ownership-and-i18n"></a>
## Documentation ownership and localization

Each fact has one authoritative place; link to it and state the fact only there:

- CLI contract and configuration reference: [root README](README.md). Read it before changing a command, flag, config field or error code.
- Examples: the [examples index](examples/README.md) covers shared prerequisites and CLI entry points. Each example README covers only that example's config, files, scripts and scenario steps. Read the index before running an example. Example READMEs link to the root README for CLI output schemas and error tables.
- Agent workflow for driving workers: the [bundled skill](skills/dsh-web-profile-playground/SKILL.md). Read it before starting a worker or running a scenario. The skill must be self-contained: write every rule it needs inline, keep pointers to `README.md` or `GLOSSARY.md` out of its rule instructions, and use only this project's commands and concepts.
- Contributor workflow, setup, checks and pull requests: [contributor guide](CONTRIBUTING.md). Read it before setting up a checkout or opening a pull request. It links here for sync, localization and commit rules.
- Module boundaries and internal runtime mechanics: [architecture guide](docs/architecture.md). Read it before changing a module boundary or internal runtime behavior.

Localization and writing rules:

- Translated prose docs live as pairs: English in `.md` and Chinese in `.zh.md` beside it, with an `English · 中文` switcher near the top. Term-mapping tables such as `GLOSSARY.md` live in one file that pairs English headwords with Chinese translations and definitions. English docs carry English prose and Chinese docs carry Chinese prose; write code identifiers, flags, paths and error codes in backticks.
- Write plain positive rules, and state exceptions only when a positive rule cannot cover the case. Link text is a short descriptive label; write a path in backticks when the path itself matters. Links in `.zh.md` files point to the `.zh.md` counterpart when one exists and to `.md` otherwise. The language switcher line is the one exception.
- Keep paired files structurally aligned: matching headings and identical `<a id="...">` ids across the pair. `SKILL.md` and `SKILL.zh.md` also keep identical line counts, line-by-line alignment, inline backtick sequences in the same order and character-identical code blocks.
- State general behavior rules. Point readers to `--help` and error messages for exact enumerations that are not a stable contract. Examples include the full error-code list and accepted file suffixes.
- Keep historical decisions in ADRs faithful in both `.md` and `.zh.md` when updating them.

<a id="commits"></a>
## Commits

Use Conventional Commits: `type(scope): subject`. `changelogithub` generates release notes from commit messages.
