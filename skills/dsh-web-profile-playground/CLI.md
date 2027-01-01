# CLI reference

This file is on-demand reference for `dsh-web-profile-playground/SKILL.md`. Use the installed command's `--help` output when it differs.

## Config lookup and format

- Pass `--config <path>` after the subcommand when the config is outside the working directory, unless an existing project task or script already supplies it.
- Put options directly after the subcommand; an extra `--` separator is forwarded to `dsh-wpp` literally and fails with `USAGE`.
- Without `--config`, the CLI looks only for `playground.config` in the current working directory.
- Write configs and scenarios as script modules with the default exports described in the skill. The `CONFIG` error message lists accepted script extensions.
- Validation rejects unknown fields, non-script scenario matches, overlapping `files`/`assets` destinations, duplicate mount targets and unset `${VAR}` variables.
- Manage reserved files through `profile.patch` and `profile.packages`: `cordis.patch.yml` under `dshHome` or `profileHome`, and `package.json` under `profileHome`.

## Commands

| Command | Purpose |
| --- | --- |
| `dsh-wpp skill [--zh] [--json]` | Print the bundled skill path; `--zh` selects `SKILL.zh.md`. |
| `dsh-wpp doctor [--config <path>] [--json]` | Check Node, the container CLI, host `dsh`, the image and config seed checks. |
| `dsh-wpp image build [--timeout <seconds>] [--config <path>] [--json]` | Build the worker image matching host `dsh --version`. Progress streams to stderr, with `--json` too. The build times out after 30 minutes by default; `--timeout <seconds>` overrides the limit. |
| `dsh-wpp list --config <path> [--json]` | List matched scenarios and workers with status, URL and host paths. |
| `dsh-wpp prepare --target <name> [--scenario <id>] [--reuse] [--reset] [--port <n>] --config <path> [--json]` | Start a worker and return its identifiers, URL, host paths and warnings. With `--reuse`, return the recorded URL of a healthy running manual worker without restarting it; `--reset` takes precedence and adds a warning to `warnings` when both are passed. |
| `dsh-wpp stop (--target <name> [--scenario <id>] \| --all) --config <path> [--json]` | Stop containers and keep disk files. |
| `dsh-wpp clean (--stopped \| --archived) --config <path> [--json]` | Remove stopped or failed worker directories, or archive buckets. |

## JSON and errors

With `--json`, stdout is one JSON line. `--help` and `--version` remain plain text.

- Success: `{ "ok": true, "command", "data" }`.
- Failure: `{ "ok": false, "command", "error": { "code", "message" } }` with optional `data`.

| Error code | Exit | Response |
| --- | --- | --- |
| `USAGE` | 1 | Read `error.message`, adjust flags or ask the user. |
| `CONFIG` | 1 | Fix the named config, scenario, state file or seed reference. |
| `ENVIRONMENT` | 2 | Run `doctor --json` and resolve the failing environment check. |
| `START_FAILED` | 2 | Read `web.log` and container logs. |
| `INTERNAL` | 1 | Report `error.message` and the stderr stack trace. |

Use `dsh-wpp <subcommand> --help` for the exact flags and current details. Treat `error.message` as the next-step guidance for the installed version.
