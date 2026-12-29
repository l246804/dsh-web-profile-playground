---
name: dsh-web-profile-playground
description: Prepare an isolated DSH web profile worker, run scenarios with dual visual and session-log evidence, and collect complete screenshots.
---

# dsh-web-profile-playground

Use this skill when a task asks you to check a DSH Web profile scenario against the real
DSH Web UI.

## Commands

1. `dsh-playground doctor --json` checks the environment. If it reports a missing image,
   run `dsh-playground image build`.
2. `dsh-playground prepare --scenario <id> --target <name> --json` starts a worker and
   returns `key`, `url`, `workspace`, `documents`, `dshHome`, `home`, `profileHome`,
   `stateFile`, `scenarioFile`, `skillPath`, `warnings`, and `archiveDir` when this run
   archived an old worker. `warnings` lists non-fatal DSH startup warnings such as a
   plugin that failed to activate (`Error: cannot get property "tools" without inject`).
   Read `warnings` before driving the page: a broken plugin still lets the page open.
3. `dsh-playground prepare --target <name> --json` is a manual preview. It has no
   scenario and no screenshot or rubric requirement.
4. `dsh-playground stop --target <name> --scenario <id>` stops a scenario worker; add
   `--scenario` whenever `prepare` used `--scenario`. `stop --target <name>` stops a
   manual preview. `stop --all` stops every worker. Stopping is idempotent and keeps
   its files.
5. `dsh-playground list --json` returns the known scenarios (`id`, `file`, `targets`),
   the workers (`state` fields plus `paths`) and `skillPath`.
6. `prepare --port <n>` picks the host port (1-65535); omit it to pick a free port.
7. `prepare --reset` rebuilds an existing worker: the old directory is moved to
   `<stateDir>/archive/<key>-<timestamp>-<pid>/` (reported as `archiveDir`) rather than
   deleted, then a clean worker directory is created.

Every command accepts `--json`. stdout is exactly one JSON object: success
`{ "ok": true, "command": "<name>", "data": ... }`; failure
`{ "ok": false, "command": "<name>", "error": { "code": "<CODE>", "message": "..." } }`.
A failed `doctor` also carries `data: { checks, skillPath }`, and its code is
`ENVIRONMENT`. Exit codes: 0 success, 1 config or usage error (`CONFIG`, `USAGE`),
2 environment or container failure (`ENVIRONMENT`, `START_FAILED`). `skillPath` is the
absolute path of this file.

## Seeding a worker

A target in the config and a scenario export share the same seed fields. The target
seed is applied first and the scenario seed adds to it. Declaring the same destination
path, env key or mount target in both is an error. Four roots accept `{ files, assets }`
with the exact same shape: `files` maps a relative path to literal text content, and
`assets` maps a relative path to a source path or `{ source, readonly? }` (copied from
a path relative to the config file, either a file or a directory). Never declare the
same path in both `files` and `assets`.

| Seed root | Container directory | Host path returned by `prepare` | Use it for |
| --- | --- | --- | --- |
| `workspace` | `/dsh/documents/deepseek-harness/default-workspace` | `data.workspace` | Default workspace files the agent and user see |
| `dshHome` | `/dsh/dsh-home` (`$DSH_HOME`) | `data.dshHome` | DSH data root: `.env` (API keys), `AGENTS.md` (`$DSH_HOME/AGENTS.md` global instructions), plugin settings files such as `<plugin>/settings.json` |
| `home` | `/dsh/home` (`HOME`, `~`, `os.homedir()`) | `data.home` | OS user home files: `.bashrc`, `.profile`, and `~/.agents/skills` / `~/.agents/AGENTS.md` when `DSH_AGENTS_HOME` is not set |
| `profileHome` | `/dsh/dsh-home/profiles/web` | `data.profileHome` | Extra files inside the web profile folder (not `cordis.patch.yml` or `package.json`) |

Reserved files: do not write `cordis.patch.yml` through `dshHome` or `profileHome` file
seeds (use `profile.patch`), and do not write `package.json` in `profileHome` (use
`profile.packages`).

Other seed fields:

- `profile.packages`: tarball paths relative to the config directory. Core stages a
  copy in `<dshHome>/.playground-packages/` and installs it with
  `dsh plugin --profile web add` inside a one-shot container of the worker image, so
  the pnpm store and tarball paths recorded in the profile stay valid inside the worker.
- `profile.patch`: loader patch rows written to the profile layer
  `<profileHome>/cordis.patch.yml` (the file the Settings page reads). Either an `id`
  row (`{ id, name?, disabled?, config? }`, `config` replaces the row config wholesale)
  or `{ insert: [...] }`. Plain strings stay literal strings; `!!js` tag expressions
  are not available from JS config objects. Core writes the isolation baseline
  (`hmr` and `client-hmr` disabled, `workspace-controller.documentsDirectory`
  `/dsh/documents`) to `$DSH_HOME/cordis.patch.yml` and yields any id you set in
  `profile.patch`.
- `env`: environment variables passed to the worker container. `"${VAR}"` is resolved
  from the host environment at prepare time and a missing host variable is an error
  naming it. Core variables (`DSH_HOME`, `HOME`, `XDG_RUNTIME_DIR`, `TMPDIR`,
  `DSH_PORT`, `DSH_HOST`) cannot be overridden.
- `mounts`: extra mounts `{ source, target, readonly? }` (read-only by default).
  `source` is relative to the config directory, `target` must be a new top-level
  directory under `/dsh` (for example `/dsh/team-skills`), not overlapping built-in
  mount points (`/dsh/documents`, `/dsh/dsh-home`, `/dsh/home`, `/dsh/tmp`, `/dsh/runtime`).

Credentials: `dshHome.files: { ".env": "DEEPSEEK_API_KEY=..." }` writes `$DSH_HOME/.env`
and `env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" }` sets the container environment;
both work as the DSH credential fallback. Never put bootstrap-only variables such as
`DSH_HOME`, `DSH_PORT`, `HOME`, `XDG_RUNTIME_DIR` or `TMPDIR` in `$DSH_HOME/.env`: DSH
refuses to start.

Networking: in the default `bridge` network mode the container's `127.0.0.1` and
`localhost` mean the container itself. If a model gateway or local service listens on a
host port (for example `http://127.0.0.1:8317/v1`), write the provider `baseURL` in the
`profile.patch` row (for example an `llm-pi-ai` provider) as
`http://host.docker.internal:<port>/...`; the playground adds
`--add-host host.docker.internal:host-gateway` in bridge mode. With
`networkMode: "host"`, `127.0.0.1` works directly.

The worker image includes `pnpm` (via an offline corepack cache) and `git`, so a
plugin can be installed from the page at runtime. Files created at runtime inside the
container only survive `--reset` as part of the archived directory; tmpfs `/tmp` is
wiped on every start.

## Driving a scenario and judging with dual evidence

Read `scenarioFile` to get its `steps`, `steps[i].screenshot` and `rubric`.

**Isolation of the rubric.** `rubric` is only for you, the verifying agent. Never paste
`rubric`, your evaluation checklist, or expected verdict wording into the session under
test. Send only the task text from `steps[i].text` to that session.

**Judge every scenario with both observation channels.** A scenario verdict is only
valid when you check both the UI (screenshots) and the session log evidence, and they
agree. UI screenshots alone can look right while the agent failed to call a tool or
exited with a hidden turn error; session logs alone can show tool calls while the UI
renders an error, wrong layout or a broken plugin card.

1. **Visual observation (screenshots and live page).** Follow `steps` in the browser at
   `url`. When a step has `screenshot` (`before`, `after` or `both`), take a complete
   screenshot at that boundary. A complete screenshot includes every scrollable area:
   find elements whose `scrollHeight` exceeds `clientHeight`, set `height: auto`,
   `max-height: none` and `overflow: visible`, wait for paint, take the page screenshot,
   then restore the original styles. A normal viewport screenshot is not enough. Even
   when a step omits `screenshot`, inspect the final page state before judging.
2. **Session log observation.** Session transcripts live on the host under
   `<dshHome>/sessions/<encoded-cwd>/<session-id>/session.v4.jsonl.zstd` (zstd-compressed
   JSONL; `node:zlib.zstdDecompressSync` reads them, and `data.dshHome` gives you
   `dshHome`). Identify the session you created (check timestamps or `cwd`), then verify
   from its events that:
   - the run finished with `turn/end` reason `kind: "completed"` (not `error`, and no
     `MISSING_CREDENTIAL` / `UNSUPPORTED_REASONING_EFFORT` failure);
   - the expected tools were actually called (`assistant/message` tool-call blocks and
     matching `tool/result` entries), and their outputs are real rather than tool
     errors;
   - the assistant's final reply and recorded model (`provider` / `model`) match the
     scenario's target configuration.

   `storages/session_projcache/sessions/<id>.json` and worker `web.log` can help you find
   sessions, but the `.jsonl.zstd` transcript is the primary evidence.

3. **Cross-check against `rubric`.** State your verdict against `rubric` and cite the
   evidence for both sides: which screenshots show the UI result and which session
   events confirm behavior. If one channel is missing (for example screenshots were
   required but you could not capture them, or session files cannot be found), report
   the scenario as incomplete rather than passing it on the other channel alone.

## Model notes

When setting a `reasoningEffort` on `agent-default-model`, check the model's entry
in `llm-deepseek` / `llm-pi-ai`: a custom `pi-ai` model without `reasoning: true`
rejects `reasoningEffort` with `UNSUPPORTED_REASONING_EFFORT` when a session runs.

## Boundaries

The playground itself does not judge, report or analyze; judgement belongs to you (or
a report script owned by the plugin project, reading `prepare --json` and session files).
The playground never operates a browser; use your own browser tool.
