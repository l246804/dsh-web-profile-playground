# 04 Custom profile

<p>English · <a href="./README.zh.md">中文</a></p>

A custom `web` profile built from general seed fields, with a plugin-owned summary script. Shared prerequisites and entry points are in the [Examples overview](../README.md); use the [verification skill](../../skills/dsh-web-profile-playground/SKILL.md) or `node ../../dist/cli.mjs skill`.

## What it shows

`teamReviewer` installs `team-review-toolkit` with `review_checklist`, defines the `team-reviewer` preset, mounts `review-policy` read-only and makes it the default. `baseline` keeps the stock preset with model and permission rows for the `stock-preset` comparison only.

## Files and configuration

- `playground.config.ts`: uses `PLAYGROUND_CONTAINER_COMMAND`, `PLAYGROUND_NETWORK_MODE` (`host` selects host networking) and `./scenarios/*.ts`.
- `targets.ts`: `baseline` and full-custom `teamReviewer`.
- `patches.ts`: approval, preset and profile patch rows.
- `model-config.ts`: default `deepseek-official` / `deepseek-flash` with `reasoningEffort: "low"`, `envForModel` and `.env` loading.
- `plugin/`: registers `review_checklist` with `ctx.tools.register(...)` and reads `config.teamName` (`"Core Platform"`) from its patch row.
- `team-skills/review-policy/SKILL.md`: `P0`, `P1` and `P2` severity labels.
- `scripts/pack-toolkit.mjs`: packs `plugin/` with `pnpm pack` or `PLAYGROUND_PACK_COMMAND`. The package version, expected filename and `targets.ts` path must stay `vendor/team-review-toolkit-1.0.0.tgz`; change all three together.
- `scripts/summarize.mjs`: example-owned report script.
- `scenarios/custom-reviewer-preset.ts`: seeds `src/sample-service.ts`, asks `teamReviewer` to review it under the team policy and checklist.
- `scenarios/stock-preset.ts`: checks the stock default on `baseline`.
- `fixtures/sample-service.ts`: seeded file whose `process.env.TOKEN` log should be flagged.

## `teamReviewer` seed

1. `profile.packages` preinstalls `team-review-toolkit-1.0.0.tgz`.
2. `mounts` maps `./team-skills` read-only to `/dsh/team-skills`.
3. `profile.patch` defines the `team-reviewer` preset with persona, `agent-instructions`, `tool-fs`, a `skill-filesystem` provider (`customSkillDirs: ["/dsh/team-skills"]`, `includeDefaultRoots: false`) and `skill`; sets the registry default, model and unattended `approval`/`permission` rows.
4. `dshHome.files` writes team rules to `$DSH_HOME/AGENTS.md`; `profileHome.files` writes notes to `$DSH_HOME/profiles/web/team-profile-notes.md`.

## Run and verify

Run from this directory after the shared build. Set credentials by copying `.env.example` to `.env` and setting `DEEPSEEK_API_KEY`, or exporting it. `envForModel` passes it only when present, and `custom-reviewer-preset` needs model turns.

```sh
node scripts/pack-toolkit.mjs
# prints pack-toolkit: wrote .../vendor/team-review-toolkit-1.0.0.tgz
node ../../dist/cli.mjs prepare --target teamReviewer --scenario custom-reviewer-preset --json > prepare.json
# prepare.json contains an "ok": true JSON line with data.url
node scripts/summarize.mjs prepare.json
cat report.json
node ../../dist/cli.mjs stop --target teamReviewer --scenario custom-reviewer-preset
```

Keep the worker running while the verification skill drives the scenario and while `summarize.mjs` runs. The scenario needs at least one completed turn and a verdict with an evidence pointer for each `rubric` item. The summary exits 0, prints `summarize: wrote .../report.json`, and writes `sessions` entries with `turnCompleted`, `calledReviewChecklist` and `replyPreview`.

Run `node ../../dist/cli.mjs prepare --target baseline --scenario stock-preset`, verify it, then stop it with the matching command to compare the stock preset.

## `summarize.mjs` report fields

The core never runs or reads `report.json`. The script reads `prepare.json` by default, queries sessions from its URL and writes the report here. No sessions make `session/list` empty and exit non-zero; all blank sessions still write `blankFallback: true`. It takes final text only from `assistant/message` (`replyPreview` is the first 500 characters), and verifies tool names/results from `tool/call` and `tool/result`.

- `turnCompleted`, `turnFailed`, `failureCode`, `failureMessage`: `turn/end` `reason.kind` and structured errors.
- `calledReviewChecklist`: a `review_checklist` call and a result containing `Core Platform checklist`.
- `mentionsTokenLeak`, `mentionsP0`: reply text mentions `process.env.TOKEN` and `P0`; these are plugin hints, not final verdicts.

## Model API key and custom gateway

`model-config.ts` defaults to `deepseek-official` / `deepseek-flash` with `reasoningEffort: "low"`. `PLAYGROUND_MODEL_PROVIDER` enables the custom row, using `PLAYGROUND_MODEL_ID` (default `deepseek-flash`) and optional `PLAYGROUND_MODEL_EFFORT`.

For a local OpenAI-compatible gateway, add the `llm-pi-ai` row to `patches.ts`, select it with those variables, and use `http://host.docker.internal:<port>/v1` in `bridge` mode. Set `PLAYGROUND_MODEL_EFFORT` when supported; otherwise leave it unset and set `reasoning: true`:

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

Also pass `"${LOCAL_LLM_KEY}"` in the target's `env`.
