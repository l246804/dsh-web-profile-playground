# Web profile playground design direction

[中文](./playground-direction.zh.md) | English

Status: superseded draft, 2026-12-26. Read [playground-architecture.zh.md](./playground-architecture.zh.md) instead.

The consolidated v2 overview is [playground-architecture.zh.md](./playground-architecture.zh.md).

This note records a direction for the repository skeleton: an npm CLI that runs a real DSH
web profile in an isolated worker, seeds a scenario, and hands a verifying agent the URL
and the evidence.

## The interface is a CLI

The playground starts a DSH web profile from outside, so it cannot be a DSH plugin. A DSH
plugin runs inside the instance the playground would create.

Ship one npm package with a `dsh-playground` bin. The CLI is the interface for both a
human operator and a verifying agent. The commands for the first slice are `doctor`,
`list`, `prepare`, and `stop`. Every command accepts `--json` and returns a
stable data shape an agent can read. Report and analysis are plugin-side, not core.

Flags are overrides, not a second configuration surface. `--config`, `--scenario`, and
`--json` are enough to start. A `run` command that drives the whole loop belongs later,
after the manual flow works in the field.

## The container command is a Docker-compatible CLI

OCI standardises image formats, the Distribution API, and the Runtime Spec's bundle
`config.json` and lifecycle operations. The [Runtime Spec](https://github.com/opencontainers/runtime-spec/blob/main/runtime.md#runtime-operations)
says its operations do not specify a command-line API. OCI therefore does not make
`docker`, `podman`, and `nerdctl` interchangeable. Docker CLI compatibility is a
convention those tools maintain. The [Podman manual](https://docs.podman.io/en/latest/markdown/podman.1.html)
calls it Docker-CLI comparable and says `alias docker=podman` works. [nerdctl](https://github.com/containerd/nerdctl)
calls itself a Docker-compatible CLI for containerd.

Do not define a `SandboxDriver` interface. The dsh-pstack playground already has the seam
in two internal functions: `containerSpec()` builds the spec data and `dockerRunArgs()`
turns it into argv. Keep them. The config has one required field and no default:

```ts
runtime: {
  containerCommand: ["docker"], // required; ["podman"] and ["nerdctl"] also fit
}
```

The command array is the whole extension point. A user sets `["podman"]` or
`["nerdctl", "--namespace", "dsh-playground"]`. `doctor` runs the same `run` path as a
smoke test and reports the command it executed. Compatibility is proved by that test,
not assumed. Add a real driver interface only when a second backend exists that is not
a CLI.

[`dockerode`](https://www.npmjs.com/package/dockerode) is a Docker Engine API client, not
an OCI layer, and it uses the Docker socket. [`oci-distribution`](https://www.npmjs.com/package/oci-distribution)
is a TypeScript client for the OCI Distribution Spec, which covers registry blobs and
manifests only. Neither replaces the CLI. npm has no usable OCI runtime client; the spec
ships JSON Schema files, not a client library.

[`microsandbox`](https://github.com/superradcompany/microsandbox) is the npm package that
runs container-like workloads without Docker. It ships a Node SDK that boots a microVM as
a child process, pulls OCI images, and needs no daemon. Its README lists Linux with KVM,
macOS Apple Silicon, and Windows with WHP as requirements, and calls the project beta.
This host runs Docker 29.10.0 and has no `/dev/kvm`, so microsandbox cannot replace
Docker here. It is a separate backend, not a container command. Consider it after the
CLI path is proven.

Cloud sandbox SDKs do not fit the first slice: they need an account and a network round
trip. Process sandboxes such as bubblewrap or seatbelt are not a separate backend here:
they add platform-specific setup and still share the host OS user and network.

A host-process backend that spawns `dsh --profile web` with a temporary DSH_HOME is the
cheapest option for a host without Docker, because DSH is a Node application. Its
isolation is weaker: it shares the OS user and network. Keep it opt-in, not the default.

## What to take from Vite's architecture

Vite's shape is a small core around an ordered plugin pipeline. A plugin is a plain
object with named hooks, and the plugin array in config is the composition root. Hooks
run in array order, can move with `enforce: "pre" | "post"`, and each hook is declared
sequential or parallel. The `config` hook changes the raw config before it resolves;
`configResolved` exposes the frozen result. A plugin's `apply` filters it by `command`
and `mode`, so one plugin covers serve and build.

Borrow three things. Resolve config in two phases and expose only the resolved object,
`ResolvedPlaygroundConfig`. Model the lifecycle as named stages (`validate`, `seed`,
`start`, `ready`, `collect`, `stop`), not an event bus. A stage runs its contributors
in config order and a return value flows to the next stage. Make one config path feed
every command.

Do not build a general plugin API yet: no `enforce`, hook kinds, environment API, or
third-party plugin loader before a second implementation exists. Vite needs those for
its ecosystem. This playground has no plugin ecosystem.

## Configuration is the scenario format

Two file kinds carry the configuration:

- `playground.config.ts`, one per project, holds the machine-level choices: container
  command, model and provider wiring, output directories, port range.
- `scenarios/<id>.ts` holds one check: `steps`, `rubric`, setup files, and screenshot
  flags. The config lists a glob for this directory.

Use [`c12`](https://github.com/unjs/c12) as the loader. It reads TypeScript, JavaScript,
JSON, YAML, and TOML, merges layered `extends`, supports environment-specific blocks, and
accepts a Standard Schema in `loadConfig({ schema })` for one validation pass. Keep
`loadConfig` scoped to the project file: disable the rc and package.json lookups so the
result does not depend on the user's home directory. Ship a `defineConfig()` helper from
c12's `createDefineConfig` so the config file is typed.

`cosmiconfig` and `lilconfig` search for config files well, but have no layers or schema
and need a separate TypeScript loader. A hand-written `import()` loader avoids a
dependency but loses YAML, layers, and validation.

Validate the merged config once, at the boundary, with a Standard Schema library such as
`zod` or `valibot`, and return a typed `PlaygroundConfig`. Internal code trusts that
type.

For the CLI itself, [`citty`](https://github.com/unjs/citty) gives typed subcommands, lazy
loading, and help text without more code than a switch statement. The config file is the
contract; flags only select what to do.

## Scenario setup is data

A scenario seeds the worker before it starts:

- `workspace.files` holds inline file text keyed by destination path. `workspace.assets`
  is a destination-keyed map to a repository-relative source path, or to
  `{ source, root }` where `root` defaults to `workspace` and may be `home`. Files go
  in before boot and fail the run when a target already exists.
- `profile.install` lists package specs to add to the web profile.
- `profile.patch` is a list of ordinary `cordis.patch.yml` rows in the DSH loader patch
  dialect: id-targeted config, `insert` rows, `disabled`. A DSH profile is a stack of
  patch layers: the bundle layers, the profile's `cordis.patch.yml`, the worker's
  `$DSH_HOME/cordis.patch.yml`, then `--patch` overlays. Name the layer that a seed
  writes. dsh-pstack writes its seed rows to the home layer. An id-targeted patch
  replaces the matched row's config whole; do not assume a deep merge. This is the
  generic way to set initial web profile config: `agent-default-model`, the `llm-*`
  provider rows, the permission preset, `agent-team` defaults, `workspace-controller`.
  Do not add one config field per DSH setting. A small sugar layer can cover the default
  model.
- DSH has no generic per-profile JSON settings file. Do not invent a `profile.settings`
  field. Settings persist as patch rows. Plugin-specific files such as
  `$DSH_HOME/pstack/settings.json` are plain files in the worker home; a home file
  entry covers them.
- `env` carries worker environment variables, with `${VAR}` references resolved from
  the host at load time.

## The only built-in evidence is a full screenshot

The playground does not own analysis. It prepares the worker, then the verifying agent
reads the worker's files and judges.

The one built-in capture is a full screenshot. It must include the content of every
scrollable area: expand elements whose scrollHeight exceeds clientHeight (set height
auto, max-height none, overflow visible), wait for paint, take the page screenshot,
then restore the styles. This is a skill instruction, not a browser driver in the
package.

A scenario step carries one optional field:

```ts
interface ScenarioStep {
  text: string;
  screenshot?: "before" | "after" | "both";
}
```

Screenshot is a requirement the verifying agent reads, not a runner action. The runner
never operates a browser. The skill tells the agent to take the full screenshot at that
boundary with its own browser tool. A missing screenshot means the requirement was not met.
No field means no screenshot. Do not build a timer, event subscription, analyzers, or a
general hook API: the runner does not see the agent finish a step.

Session files already exist in the worker home after a run. The playground prints the
path and does not parse or transform the files. If a check needs a fact from them, the
verifying agent reads them.

## Browser work and shipped instructions

Do not ship a browser driver, selectors, or a Playwright dependency. The verifying agent
uses its own browser tool. The package defines the URL, the worker home path, the
scenario text, and the file naming, not how to click.

Ship the workflow as a skill in the package: `skills/dsh-web-profile-playground/SKILL.md`
covers the CLI commands, the full-screenshot rule, where the session files are, and
what the verifying agent writes back. The CLI prints the path to the skill.

A short AGENTS.md snippet in the docs can point at the skill for hosts that do not load
skills. Do not copy the rules into a generated AGENTS.md: AGENTS.md is always loaded
and belongs to the host project. The skill is loaded on demand and changes with the
package.

Open gaps from the 2026-12-26 review are listed in [playground-direction-gaps.md](./playground-direction-gaps.md).
