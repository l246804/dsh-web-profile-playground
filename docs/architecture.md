# Architecture

This repository extracts the generic runner from `dsh-pstack/playground`.

## Planned shape for the initial skeleton

The target is a single Vite+ package with no monorepo: `src/` holds the
implementation, `tests/` the tests, and the repository root the configuration
(`package.json`, `vite.config.ts`, `tsconfig.json`).

This is a plan for the initial skeleton, not a description of shipped code.
`src/index.ts` only exports `PACKAGE_NAME`, and `tests/smoke.test.ts` proves
that `vp test` runs.

## Planned module split

The runner is planned to split into five modules:

| Module | Responsibility |
| --- | --- |
| CLI | Command line entry points. |
| config | Local configuration. |
| container | Docker worker container setup. |
| worker | Isolated DSH web profile worker lifecycle. |
| scenario | Scenario definitions and rubrics. |
