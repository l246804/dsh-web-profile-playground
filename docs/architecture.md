# Architecture

This repository extracts the generic runner from `dsh-pstack/playground`. It is the unofficial web profile playground for DeepSeek Harness plugin authors.

## Current state

The repository is an initial skeleton and a single Vite+ package with no monorepo. `src/` holds the implementation, `tests/` the tests, and the repository root the configuration (`package.json`, `vite.config.ts`, `tsconfig.json`).

`src/index.ts` is the package entry point. It exports `PACKAGE_NAME` only, and `tests/smoke.test.ts` imports that export to prove `vp test` runs. No runner implementation exists yet.

## Planned module split

The runner is planned to split into five modules. None exists in code yet.

| Module | Responsibility | Depends on |
| --- | --- | --- |
| CLI | Command line entry points. | config, scenario, worker |
| config | Local configuration. | none |
| container | Docker worker container setup. | none |
| worker | Isolated DSH web profile worker lifecycle. | container |
| scenario | Scenario definitions and rubrics. | none |

The dependency graph shows the planned call direction:

```mermaid
flowchart TD
    CLI --> config
    CLI --> scenario
    CLI --> worker
    worker --> container
```
