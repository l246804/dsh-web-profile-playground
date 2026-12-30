# 04 Custom profile

<p>English · <a href="./README.zh.md">中文</a></p>

A custom `web` profile built from the playground's general seed fields, with a plugin-owned summary script.

Shared prerequisites and CLI entry points are in the [Examples overview](../README.md). Run scenarios with the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md), or run `node ../../dist/cli.mjs skill` to print its path.

## What it shows

The `teamReviewer` target adds the `team-review-toolkit` plugin with the `review_checklist` tool, defines the `team-reviewer` agent preset, mounts the `review-policy` skill read-only and makes `team-reviewer` the default preset. The `baseline` target keeps the stock preset with only the model and permission rows, so the `stock-preset` scenario can compare the two; this comparison target serves only this example's demo and is not required config.

## Files and configuration

- `playground.config.ts`: `defineConfig` entry using `PLAYGROUND_CONTAINER_COMMAND` and `PLAYGROUND_NETWORK_MODE` (`host` switches to host networking), with the `./scenarios/*.ts` glob.
- `targets.ts`: `baseline` (model and permission patch only) and `teamReviewer` (full team customization).
- `patches.ts`: `unattendedApproval`, `teamReviewerPresetRow`, `baselineProfilePatch` and `teamReviewerProfilePatch`.
- `model-config.ts`: `modelPatch` (default route `deepseek-official` / `deepseek-flash` with `reasoningEffort: "low"`), `envForModel` and `.env` loading.
- `plugin/`: the `team-review-toolkit` plugin. It registers the `review_checklist` tool with `ctx.tools.register(...)` and reads `config.teamName` from its `cordis.patch.yml` row (`"Core Platform"`).
- `team-skills/review-policy/SKILL.md`: the `review-policy` team skill with `P0`, `P1` and `P2` severity labels.
- `scripts/pack-toolkit.mjs`: packs `plugin/` into `vendor/` with `pnpm pack` or `PLAYGROUND_PACK_COMMAND`. The script's expected tarball filename, the version in `plugin/package.json` and the `packages` path in `targets.ts` all name the same file `vendor/team-review-toolkit-1.0.0.tgz`; bump the version in all three places together.
- `scripts/summarize.mjs`: the example-owned report script described below.
- `scenarios/custom-reviewer-preset.ts`: id `custom-reviewer-preset`; seeds `src/sample-service.ts` from `fixtures/sample-service.ts`, then asks the agent to review it under the team policy and checklist; targets `teamReviewer`.
- `scenarios/stock-preset.ts`: id `stock-preset`; checks the stock standard preset is the default; targets `baseline`.
- `fixtures/sample-service.ts`: the sample file seeded into the workspace; its `process.env.TOKEN` logging is what the review should flag.

## What the `teamReviewer` target seeds

1. `profile.packages`: preinstalls `team-review-toolkit-1.0.0.tgz` built by `pack-toolkit.mjs`.
2. `mounts`: mounts `./team-skills` read-only at `/dsh/team-skills`.
3. `profile.patch`: `teamReviewerProfilePatch` writes:
   - an `insert` row declaring `@deepseek-ai/dsh-agent-preset` to define the `team-reviewer` preset: persona prompt, `agent-instructions`, `tool-fs`, a `skill-filesystem` provider with `customSkillDirs: ["/dsh/team-skills"]` and `includeDefaultRoots: false`, and the `skill` tool;
   - the `agent-preset-registry` `default` set to `team-reviewer`;
   - the default model (`agent-default-model`) and unattended permissions (`approval`, `permission`).
4. `dshHome.files` and `profileHome.files`: write team rules to `$DSH_HOME/AGENTS.md` and notes to `$DSH_HOME/profiles/web/team-profile-notes.md`.

## Run and verify

Run from this directory after the shared build in the [overview](../README.md).

1. Set model credentials. Copy `.env.example` to `.env` and fill `DEEPSEEK_API_KEY`, or export `DEEPSEEK_API_KEY` in the shell. `envForModel` passes the key into a worker only when the host has it, and the `custom-reviewer-preset` workflow needs model turns.

2. Pack the plugin:

   ```sh
   node scripts/pack-toolkit.mjs
   ```

   Done when the script prints `pack-toolkit: wrote .../vendor/team-review-toolkit-1.0.0.tgz` and exits 0.

3. Start the scenario and save the `prepare --json` envelope for the summary script:

   ```sh
   node ../../dist/cli.mjs prepare --target teamReviewer --scenario custom-reviewer-preset --json > prepare.json
   ```

   Done when `prepare.json` holds a JSON line with `"ok": true` and `data.url`.

4. Drive the scenario with the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md) and judge its `rubric`. Keep the worker running for the summary step.
   Done when the scenario session has at least one conversation turn and every `rubric` item has a verdict with an evidence pointer.

5. Run the summary script against the running worker:

   ```sh
   node scripts/summarize.mjs prepare.json
   cat report.json
   ```

   Done when the script exits 0, prints `summarize: wrote .../report.json`, and `report.json` contains a `sessions` entry with `turnCompleted`, `calledReviewChecklist` and `replyPreview`.

6. Stop the worker:

   ```sh
   node ../../dist/cli.mjs stop --target teamReviewer --scenario custom-reviewer-preset
   ```

   Done when `stop` exits 0 and prints `stopped <slug> (target <target>, scenario <scenario>)`.

To compare the stock preset, run `node ../../dist/cli.mjs prepare --target baseline --scenario stock-preset`, verify it with the verification skill, then stop it with `node ../../dist/cli.mjs stop --target baseline --scenario stock-preset`.

## summarize.mjs report fields

This script belongs to the example; the playground core never runs or reads `report.json`. It reads the worker URL in the prepare JSON to query session records and writes `report.json` in this example directory. Without an argument it reads `prepare.json`. When the worker has no sessions, `session/list` returns an empty list and the script exits non-zero. When sessions exist but all are blank, the script still writes a report with `blankFallback: true`.

The script extracts the model's final text only from `assistant/message` events (`replyPreview` holds the first 500 characters), and checks tool names and outputs from `tool/call` and `tool/result` events so source code read during the run is not mistaken for the model's answer:

- `turnCompleted`, `turnFailed`, `failureCode`, `failureMessage`: from `turn/end` events, using `reason.kind` and structured error details.
- `calledReviewChecklist`: the session called `review_checklist` and a tool result contains `Core Platform checklist`.
- `mentionsTokenLeak`, `mentionsP0`: the reply mentions a `process.env.TOKEN` leak and the `P0` severity. These are plugin-side hints; final scenario judgments still follow the verification skill and screenshots.

## Model API key and custom gateway

`model-config.ts` defaults to `deepseek-official` / `deepseek-flash` with `reasoningEffort: "low"`. Setting `PLAYGROUND_MODEL_PROVIDER` turns on the custom row, which uses `PLAYGROUND_MODEL_ID` (default `deepseek-flash`) and optional `PLAYGROUND_MODEL_EFFORT`.

To use a local OpenAI-compatible gateway, add an `llm-pi-ai` provider row to the patch list in `patches.ts` and select the route with `PLAYGROUND_MODEL_PROVIDER` and `PLAYGROUND_MODEL_ID`. Use `http://host.docker.internal:<port>/v1` as `baseURL` in `bridge` network mode. Set `PLAYGROUND_MODEL_EFFORT` for reasoning effort when the model supports it. For a model without `reasoningEffort`, leave `PLAYGROUND_MODEL_EFFORT` unset and declare `reasoning: true` in its model entry:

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
