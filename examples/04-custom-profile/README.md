# 04 Custom profile

<p>English · <a href="./README.zh.md">中文</a></p>

This example uses only the playground's general seed fields to turn an ordinary `web` profile into a team workbench: a custom tool plugin, a custom agent preset, a read-only team skill mount, profile files, and a plugin-side summary script.

Common prerequisites, the `dsh-playground` command alternative, and the full workflow for opening a browser, running a scenario, taking screenshots and collecting evidence are in the [Examples overview](../README.md) and the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md). This README covers only the configuration and summary script specific to this example.

## Files

- `playground.config.ts`: assembles the config with `defineConfig` (set `PLAYGROUND_NETWORK_MODE=host` to switch the network mode).
- `targets.ts`: two targets, `baseline` (the default preset plus the model and permission patch) and `teamReviewer` (the full team customization).
- `patches.ts`: `unattendedApproval`, `teamReviewerPresetRow` and the assembled profile patch list.
- `model-config.ts`: the model route `modelPatch`, the API key `envForModel` and `.env` loading.
- `plugin/`: the `team-review-toolkit` plugin. It registers the custom tool `review_checklist` with `ctx.tools.register(...)` and reads the team name from `config.teamName` in its own `cordis.patch.yml` row.
- `team-skills/review-policy/SKILL.md`: the team review policy skill.
- `scripts/pack-toolkit.mjs`: packs `plugin/` into `vendor/team-review-toolkit-1.0.0.tgz`.
- `scripts/summarize.mjs`: the plugin-side summary script. It reads session records through the running worker's HTTP RPC and writes `report.json`.

The five seed capabilities the `teamReviewer` target uses:

1. **`profile.packages`**: preinstalls `./vendor/team-review-toolkit-1.0.0.tgz`.
2. **`mounts`**: mounts `./team-skills` read-only at `/dsh/team-skills` in the container.
3. **`profile.patch`**:
   - `{ insert: [...] }` declares `@deepseek-ai/dsh-agent-preset` and defines the `team-reviewer` preset: a persona prompt, file read tools, a skill directory that points only at `/dsh/team-skills`, and the `skill` tool.
   - Sets the `agent-preset-registry` `default` to `team-reviewer`.
   - Sets the default model (`agent-default-model`) and unattended permissions (`approval`, `permission`).
4. **`dshHome.files` and `profileHome.files`**: write the team rules to `$DSH_HOME/AGENTS.md` and a notes file to `$DSH_HOME/profiles/web/team-profile-notes.md`.
5. **`scripts/summarize.mjs`**: reads evidence outside the worker through the DSH session query interface, checks whether the session called `review_checklist` and whether the model's final reply marked the `process.env.TOKEN` leak as `P0`, and writes `report.json` in this directory. Core does not read or format this report.

## Prepare the tarball

Pack the plugin in this directory first (default `pnpm pack`; set `PLAYGROUND_PACK_COMMAND=npm` to use npm):

```sh
node scripts/pack-toolkit.mjs
```

## Run the example

Follow the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md) workflow to prepare and drive the scenario:

1. Prepare a model key: copy `.env.example` to `.env` and fill in `DEEPSEEK_API_KEY`, or run `export DEEPSEEK_API_KEY=...`.
2. Prepare the worker: `dsh-playground prepare --target teamReviewer --scenario custom-reviewer-preset --json > prepare.json`.
3. **Open the page and run the scenario first**: follow the steps in `SKILL.md`, open the `data.url` from `prepare.json` with your browser tool, read the `steps` in `data.scenarioFile`, and perform them in order on the page until the agent finishes its reply and you have the complete screenshot and page evidence.
4. **Run the summary script before stopping**: keep the worker running and run from this directory:
   ```sh
   node scripts/summarize.mjs prepare.json
   cat report.json
   ```
   Run `summarize.mjs` only after you have opened a session and completed at least one turn. Right after `prepare`, before any session exists, `session/list` is empty and the script exits with an error.
5. When done, stop the worker as `SKILL.md` describes (for example `dsh-playground stop --all`). Files stay in `.dsh-playground/`. When you rerun with `--reset`, the old directory is archived to `.dsh-playground/archive/`.

To compare with the baseline (no plugin, no default preset change), use `--target baseline --scenario stock-preset` and follow the same workflow.

### `summarize.mjs` report fields

The script takes the model's final text only from `assistant/message` events (`replyPreview` is the first 500 characters). It checks tool names and tool results from `tool/call` and `tool/result` events, so source code or tool output read during the run is not mistaken for the model's answer:

- `turnCompleted` / `turnFailed` / `failureCode` / `failureMessage`: filled from the `turn/end` event's `reason.kind` and the structured error code.
- `calledReviewChecklist`: the session called the `review_checklist` tool and also received a tool result that contains `Core Platform checklist`.
- `mentionsTokenLeak` / `mentionsP0`: the model's assistant reply text mentions the token leak issue and the `P0` severity. The script outputs a plugin-side summary; the final judgment still follows the verification skill's workflow and screenshots.

## Model API key and custom gateway

`model-config.ts` defaults to `deepseek-official` / `deepseek-flash`. To use a local OpenAI-compatible gateway, add an `llm-pi-ai` provider row to the profile patch list in `patches.ts` (in bridge mode, write the gateway address as `http://host.docker.internal:<port>/v1`), then select the route with the `PLAYGROUND_MODEL_PROVIDER` and `PLAYGROUND_MODEL_ID` environment variables. Set `PLAYGROUND_MODEL_EFFORT` for reasoning effort when the model supports it. If the model does not support `reasoningEffort`, do not set it, and declare `reasoning: true` in its model entry:

```ts
{
  id: "llm-pi-ai",
  name: "@deepseek-ai/dsh-llm-pi-ai",
  config: {
    providers: {
      local: {
        apiKeyEnv: "LOCAL_LLM_KEY",
        api: "openai-completions",
        baseURL: "http://host.docker.internal:8317/v1",
        models: [{ id: "my-model", name: "My Model", contextWindow: 128000, maxTokens: 8192, input: ["text"], reasoning: true }],
      },
    },
  },
}
```

Also add `LOCAL_LLM_KEY: "${LOCAL_LLM_KEY}"` to the target's `env`.
