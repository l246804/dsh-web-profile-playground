# Architecture

This repository extracts the generic runner from `dsh-pstack/playground`. It is the unofficial web profile playground for DeepSeek Harness plugin authors. The design direction is in [docs/design/playground-architecture.zh.md](./design/playground-architecture.zh.md).

## Current state

The repository is a single Vite+ package. `src/` holds the implementation, `tests/` the tests, and the repository root the configuration (`package.json`, `vite.config.ts`, `tsconfig.json`). `src/index.ts` is the library entry point; `src/cli.ts` is the `dsh-playground` bin.

## Modules

| Module | Files | Responsibility | Depends on |
| --- | --- | --- | --- |
| cli | src/cli.ts | citty commands: doctor, image build, list, prepare, stop. | config, scenario, container, image, prepare, worker |
| config | src/config.ts | c12 load and zod schema for PlaygroundConfig. | none |
| scenario | src/scenario.ts | Scenario schema, glob loading, target checks. | config |
| container | src/container.ts | containerSpec to dockerRunArgs; runCommand. | none |
| image | src/image.ts | dsh version, image tag, image checks and build. | container |
| worker | src/worker.ts | Worker state, key, paths, lock and transitions. | container |
| prepare | src/prepare.ts | Seed workspace and profile, start and stop a worker. | config, scenario, container, image, worker |

The dependency graph shows the call direction:

```mermaid
flowchart TD
    CLI --> config
    CLI --> scenario
    CLI --> worker
    CLI --> image
    CLI --> prepare
    prepare --> config
    prepare --> scenario
    prepare --> container
    prepare --> image
    prepare --> worker
    worker --> container
    image --> container
```
