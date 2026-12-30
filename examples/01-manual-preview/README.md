# 01 Manual preview

<p>English · <a href="./README.zh.md">中文</a></p>

A manual preview example with `clean` and `seeded` targets and symmetric `prepare` and `stop` commands.

Shared prerequisites and CLI entry points are in the [Examples overview](../README.md).

## What it shows

Start either target without `--scenario`, open the returned page and explore it yourself. `clean` starts from the bare isolation baseline. `seeded` adds workspace files, DSH home files, a container OS home dotfile, a profile patch and credentials. The two targets cover the two starting states manual previews usually need; declare just one of them when you do not need a baseline comparison.

## Files and configuration

- `playground.config.ts`: `defineConfig` entry with `scenarios: []`.
- `targets.ts`: defines the `clean` and `seeded` targets.
- `env.ts`: loads this directory's `.env`, and exports `apiKeyEnv` and `containerCommand` (reads `PLAYGROUND_CONTAINER_COMMAND`).
- `fixtures/hello.txt`: the asset copied into the workspace by the `seeded` target.

### The two targets

| Target | Contents |
| --- | --- |
| `clean` | Empty seed (`{}`); only the core isolation baseline |
| `seeded` | Workspace `README.md` and `notes/todo.md`, asset `fixtures/hello.txt`, `$DSH_HOME/AGENTS.md`, `~/.profile`, `profile.patch` and `env` |

The `seeded` target's `profile.patch` sets:

- `locale` to `{ preference: "zh" }` for a Chinese UI.
- The `permission` `defaultPreset` to `unattended` (`sandbox: "workspace-write"`, `approval: "never"`).

To try another default model, uncomment the `agent-default-model` row in `targets.ts` as its comment shows.

## Run and verify

Run from this directory after the shared build in the [overview](../README.md). `prepare` and `stop` pair up with the same `--target` argument:

1. Start the target without `--scenario`:

   ```sh
   node ../../dist/cli.mjs prepare --target clean
   ```

   Done when `prepare` prints `worker <slug>: <url>` and exits 0; the `clean` target's `slug` is `clean`.

2. Open the URL in a browser and operate the page yourself.
   Done when the page loads and shows the workspace for the chosen target.

3. Stop the worker when finished:

   ```sh
   node ../../dist/cli.mjs stop --target clean
   ```

   Done when `stop` exits 0 and prints `stopped <slug> (target <target>, scenario -)`.

4. To rebuild a worker while keeping its old files, add `--reset` to `prepare`. The previous worker directory moves to `stateDir/archive/<slug>/<timestamp>/` first.
   Done when `prepare` prints the new URL and, when an old worker existed, an `archived <path>` line.

Run the same commands with `--target seeded` for the seeded environment; its `slug` becomes `seeded` and `stop` takes `--target seeded` too.

### Paired scripts in your own project

After copying this example into a project that has `dsh-web-profile-playground` installed, add paired scripts to that project's `package.json` `scripts` (start and stop take the same arguments):

```json
{
  "scripts": {
    "playground:prepare": "dsh-wpp prepare --config ./playground.config.ts",
    "playground:stop": "dsh-wpp stop --config ./playground.config.ts"
  }
}
```

Use `pnpm run playground:prepare --target clean` to start and `pnpm run playground:stop --target clean` to stop. The example directory in this repository does not ship its own `package.json`, so run the `node ../../dist/cli.mjs` commands above directly here.

## Model credentials

Copy `.env.example` to `.env` and fill `DEEPSEEK_API_KEY`, or export it in the shell as the [overview](../README.md) describes. `seeded` passes `${DEEPSEEK_API_KEY}` through `env` when the host has the key. Without it `env` is `{}`: the page still opens, and sessions have no model credentials.
