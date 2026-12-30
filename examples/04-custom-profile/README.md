# 04 Custom profile

<p>English · <a href="./README.zh.md">中文</a></p>

This example uses only the playground's general seed fields to turn an ordinary `web` profile into a team workbench: a custom tool plugin, a custom agent preset, a read-only team skill mount and profile files. It also includes a plugin-owned summary script.

Shared prerequisites, CLI entry points and the workflow for running scenarios and collecting evidence are in the [Examples overview](../README.md) and the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md). This README covers only what is specific to this example.

## Files

- `playground.config.ts`: assembles the config with `defineConfig` and switches network mode when `PLAYGROUND_NETWORK_MODE=host`.
- `targets.ts`: two targets, `baseline` (default preset with model and permission patch) and `teamReviewer` (full team customization).
- `patches.ts`: `unattendedApproval`, `teamReviewerPresetRow` and the assembled profile patch list.
- `model-config.ts`: the model route `modelPatch`, the API key mapping `envForModel` and `.env` loading.
- `plugin/`: the `team-review-toolkit` plugin. It registers the custom tool `review_checklist` with `ctx.tools.register(...)` and reads the team name from `config.teamName` in its own `cordis.patch.yml` row.
- `team-skills/review-policy/SKILL.md`: the team review policy skill.
- `scripts/pack-toolkit.mjs`: packs `plugin/` into `vendor/`. The expected tarball filename in the script, the version in `plugin/package.json` and the `packages` path in `targets.ts` are all tied to the same filename; update all three when bumping the plugin version.

## What the `teamReviewer` target seeds

1. **`profile.packages`**: preinstalls the `team-review-toolkit` tarball built by `pack-toolkit.mjs`.
2. **`mounts`**: mounts `./team-skills` read-only at `/dsh/team-skills` in the container.
3. **`profile.patch`**:
   - Uses `{ insert: [...] }` to declare `@deepseek-ai/dsh-agent-preset` and define the `team-reviewer` preset: persona prompt, file read tools, a skill directory pointing at `/dsh/team-skills`, and the `skill` tool.
   - Sets the `agent-preset-registry` `default` to `team-reviewer`.
   - Sets the default model (`agent-default-model`) and unattended permissions (`approval`, `permission`).
4. **`dshHome.files` and `profileHome.files`**: write team rules to `$DSH_HOME/AGENTS.md` and notes to `$DSH_HOME/profiles/web/team-profile-notes.md`.

## Pack the plugin tarball

Pack the plugin in this directory first with `node scripts/pack-toolkit.mjs`. By default it runs `pnpm pack`; set `PLAYGROUND_PACK_COMMAND=npm` to use `npm` instead.

## Run the example

Follow the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md) to prepare a worker for the `custom-reviewer-preset` scenario on `teamReviewer` and drive it in a browser. Run the verifying agent only after preparing model credentials by copying `.env.example` to `.env` and setting `DEEPSEEK_API_KEY`, or exporting it in your shell. To compare against the default preset without the plugin, run the `stock-preset` scenario on `baseline` instead.

Once the scenario has opened a session and completed at least one conversation turn, and before you stop the worker, run this example's plugin-side summary script against the running worker:

```sh
node scripts/summarize.mjs <prepare-json-file>
cat report.json
```

Pass `prepare --json` output saved to a file as `<prepare-json-file>`. The script uses the worker URL in it to query session records and writes `report.json` in this directory. Running it before any session exists in the worker fails because `session/list` returns an empty list. Sessions that exist but have no turns yet still produce a report with `blankFallback: true`.

### `summarize.mjs` report fields

This script is owned by the example, not the playground core; core never runs or formats `report.json`. It extracts the model's final text only from `assistant/message` events (`replyPreview` is the first 500 characters), and checks tool names and tool results from `tool/call` and `tool/result` events so source code read during the run is not mistaken for the model's answer:

- `turnCompleted` / `turnFailed` / `failureCode` / `failureMessage`: derived from `turn/end` events (`reason.kind` and structured error details).
- `calledReviewChecklist`: the session called `review_checklist` and received a tool result containing `Core Platform checklist`.
- `mentionsTokenLeak` / `mentionsP0`: the assistant reply mentions a `process.env.TOKEN` leak and the `P0` severity. This is a plugin-side hint; final scenario judgments still follow the verification skill and screenshots.

## Model API key and custom gateway

`model-config.ts` defaults to `deepseek-official` / `deepseek-flash`. To use a local OpenAI-compatible gateway, add an `llm-pi-ai` provider entry to the patch list in `patches.ts` (use `http://host.docker.internal:<port>/v1` as `baseURL` when `networkMode` is `"bridge"`) and select the route with `PLAYGROUND_MODEL_PROVIDER` and `PLAYGROUND_MODEL_ID`. Set `PLAYGROUND_MODEL_EFFORT` for reasoning effort when the model supports it. If the model does not support `reasoningEffort`, leave `PLAYGROUND_MODEL_EFFORT` unset and declare `reasoning: true` in its model entry:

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

Also pass `LOCAL_LLM_KEY` to the target's `env` with the host variable reference `"${LOCAL_LLM_KEY}"`.
