# AGENTS.md

## Commands

This repository uses Vite+ (`vp`). Run `vp install` after pulling, and run `pnpm run ci` (`vp run build` + `vp check` + `vp run typecheck` + `vp test`) before finishing code changes. `bumpp` also runs `pnpm run ci` automatically via `preversion` before a release.

## Domain and architecture

- Follow [docs/agents/domain.md](docs/agents/domain.md) and [GLOSSARY.md](GLOSSARY.md) for canonical terms. Check whether a new or changed design trade-off warrants an ADR in [docs/adr/](docs/adr/).
- Before changing a module boundary, consult [docs/architecture.md](docs/architecture.md) and update its module table together with [docs/architecture.zh.md](docs/architecture.zh.md).

## Sync docs when `src/` changes

Whenever you change behavior, flags, JSON output, configuration rules, exit codes or shipped files under `src/`, update every affected doc and skill counterpart in the same change. Start from the changed source file and trace its callers rather than relying on memory.

| Changed files | Typical impact | Documents to review and sync in the same change |
| --- | --- | --- |
| `src/cli.ts` | Subcommands, flags, JSON envelopes, exit codes, error labels, `knownNames` | Root `README.md` + `README.zh.md` (`CLI contract` / `命令行契约` and Quick start commands); `SKILL.md` + `SKILL.zh.md` (`Workflow` commands and `CLI reference` / `命令行参考` tables); `examples/README.md` + `examples/README.zh.md` and example README pairs if command examples change; `docs/architecture.md` + `docs/architecture.zh.md` (`cli` row) |
| `src/config.ts`, `src/scenario.ts`, `src/seed.ts` | Config, scenario or seed fields, defaults, strict schema, merge rules, seed conflicts | Root `README.md` + `README.zh.md` (`Configuration` / `配置` tables and rules); `SKILL.md` + `SKILL.zh.md` (`Choose the mode` / `选择使用模式` checks and `CONFIG` error table); `examples/**/playground.config.ts` and scenario files plus their README pairs if any seed rules affect them |
| `src/prepare.ts`, `src/worker.ts`, `src/container.ts` | Worker lifecycle, `state.json` fields, `prepare` `data` fields, `stop` scope, archives, ports, mounts, network modes, runtime paths | Root `README.md` + `README.zh.md` (`Overview`, `Quick start`, `prepare` `data` fields, `stop` and `list` notes); `SKILL.md` + `SKILL.zh.md` (`Workflow` steps, `prepare` `data` table, `Session evidence` / `会话证据` paths); `docs/architecture.md` + `docs/architecture.zh.md` (`prepare`, `worker`, `container` rows and runtime layout) |
| `src/image.ts`, `docker/` | Image tag format, host `dsh --version` pinning, image build, `doctor` checks, container entrypoint | Root `README.md` + `README.zh.md` (`Requirements` / `环境要求`, `Containers and network` / `容器与网络`, `doctor` and `image build` rows); `SKILL.md` + `SKILL.zh.md` (`Workflow` environment check step and `doctor` / `image build` rows); `CONTRIBUTING.md` + `CONTRIBUTING.zh.md` if Docker setup changes |
| `src/skill.ts`, `skills/` | Skill file path resolution, skill workflow and rules, bundled skill files | `SKILL.md` + `SKILL.zh.md` together; root `README.md` + `README.zh.md` (`Verification skill` / `验证技能` section and `skill` command row); `docs/architecture.md` + `docs/architecture.zh.md` (`skill` row); `tests/smoke.test.ts` and `tests/cli.test.ts` if skill filenames or language options change |
| `src/package-meta.ts`, `package.json` | `engines.node` or `engines.dsh`, `bin` name, `files` published to npm, package name | Root `README.md` + `README.zh.md` (badges, `Requirements`, `Containers and network` DSH compatibility note); `CONTRIBUTING.md` + `CONTRIBUTING.zh.md` if setup or publishing steps change; `docker/Dockerfile` if `PNPM_VERSION` changes |

Also check all docs and skill files for removed or renamed CLI flags, `error.code` strings, JSON field names or paths by grepping the repository for the old name. After editing command examples or scripts in skills or READMEs, run them to verify they work.

## Documentation ownership and localization

Each fact has one canonical home; other files link to it instead of restating it:

- CLI contract and configuration reference live in `README.md` and `README.zh.md`.
- Agent verification workflow lives in `skills/dsh-web-profile-playground/SKILL.md` and `SKILL.zh.md`. The skill must stay self-contained and never refer agents to `README.md` or `GLOSSARY.md` for rules.
- Contribution prerequisites, checks, pull request and localization rules live in `CONTRIBUTING.md` and `CONTRIBUTING.zh.md`.
- Module boundaries and internal runtime mechanics live in `docs/architecture.md` and `docs/architecture.zh.md`.
- Each `examples/README.md` pair holds shared prerequisites and command entry points; each `examples/<name>/README.md` pair documents only that example's specifics.

Localization rules:

- English prose lives in `.md` files and Chinese translations in matching `.zh.md` files beside them, each with an `English · 中文` switcher near the top. Never mix Chinese paragraphs into English docs or leave untranslated English prose in Chinese docs. Keep code identifiers, flags, paths and error codes in backticks, and avoid unnecessary parenthetical asides or glosses.
- Keep paired files structurally aligned: matching headings, identical `<a id="...">` ids in READMEs, and for `SKILL.md` and `SKILL.zh.md` identical line count, line alignment, inline backtick sequences and character-identical code blocks.
- Follow [GLOSSARY.md](GLOSSARY.md) terms. Links in `.zh.md` files point to the `.zh.md` counterpart when one exists and to the `.md` file otherwise. Use short descriptive link text rather than raw paths.
- For `docs/adr/NNNN-*.md` and its `.zh.md` counterpart, keep historical decisions faithful in both when editing.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`. Release notes are generated by `changelogithub` from commit messages.
