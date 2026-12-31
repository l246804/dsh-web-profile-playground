# 04 自定义 profile

<p><a href="./README.md">English</a> · 中文</p>

用通用种子字段定制 `web` profile，并附带插件侧汇总脚本。共用前提和入口见[示例总览](../README.zh.md)；使用[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)，或执行 `node ../../dist/cli.mjs skill`。

## 演示内容

`teamReviewer` 安装带 `review_checklist` 的 `team-review-toolkit`，定义 `team-reviewer` 预设，只读挂载 `review-policy`，并设为默认。`baseline` 保留出厂预设和模型、权限行，只用于 `stock-preset` 对比。

## 文件与配置

- `playground.config.ts`：读取 `PLAYGROUND_CONTAINER_COMMAND`、`PLAYGROUND_NETWORK_MODE`（`host` 切换宿主机网络），匹配 `./scenarios/*.ts`。
- `targets.ts`：`baseline` 和完整定制的 `teamReviewer`。
- `patches.ts`：权限、预设和 profile patch 行。
- `model-config.ts`：默认 `deepseek-official` / `deepseek-flash`、`reasoningEffort: "low"`、`envForModel` 和 `.env` 加载。
- `plugin/`：用 `ctx.tools.register(...)` 注册 `review_checklist`，从 patch 行读取 `config.teamName`（`"Core Platform"`）。
- `team-skills/review-policy/SKILL.md`：`P0`、`P1`、`P2` 严重级别。
- `scripts/pack-toolkit.mjs`：用 `pnpm pack` 或 `PLAYGROUND_PACK_COMMAND` 打包。包版本、期望文件名和 `targets.ts` 路径必须都是 `vendor/team-review-toolkit-1.0.0.tgz`，修改时三处一起改。
- `scripts/summarize.mjs`：本示例维护的报告脚本。
- `scenarios/custom-reviewer-preset.ts`：预置 `src/sample-service.ts`，让 `teamReviewer` 按团队规范和检查清单评审。
- `scenarios/stock-preset.ts`：检查 `baseline` 的出厂默认预设。
- `fixtures/sample-service.ts`：预置文件，其中 `process.env.TOKEN` 日志应被指出。

## `teamReviewer` 种子配置

1. `profile.packages` 预装 `team-review-toolkit-1.0.0.tgz`。
2. `mounts` 把 `./team-skills` 只读挂到 `/dsh/team-skills`。
3. `profile.patch` 定义 `team-reviewer` 预设（人设、`agent-instructions`、`tool-fs`、`skill-filesystem` 提供者，`customSkillDirs: ["/dsh/team-skills"]`、`includeDefaultRoots: false` 和 `skill` 工具），设置注册表默认值、默认模型以及无人值守的 `approval`/`permission` 行。
4. `dshHome.files` 把团队规则写入 `$DSH_HOME/AGENTS.md`；`profileHome.files` 把说明写入 `$DSH_HOME/profiles/web/team-profile-notes.md`。

## 运行与验证

完成共用构建后在本目录执行。复制 `.env.example` 为 `.env` 并设置 `DEEPSEEK_API_KEY`，或导出变量。`envForModel` 只在变量存在时传入，`custom-reviewer-preset` 需要模型对话。

```sh
node scripts/pack-toolkit.mjs
# 打印 pack-toolkit: wrote .../vendor/team-review-toolkit-1.0.0.tgz
node ../../dist/cli.mjs prepare --target teamReviewer --scenario custom-reviewer-preset --json > prepare.json
# prepare.json 有一行包含 "ok": true 和 data.url 的 JSON
node scripts/summarize.mjs prepare.json
cat report.json
node ../../dist/cli.mjs stop --target teamReviewer --scenario custom-reviewer-preset
```

验证技能操作场景和执行 `summarize.mjs` 时保持工作实例运行。场景至少要完成一轮对话，每个 `rubric` 项都有结论和证据指针。汇总脚本应退出 0、打印 `summarize: wrote .../report.json`，并在 `sessions` 条目写入 `turnCompleted`、`calledReviewChecklist` 和 `replyPreview`。

对比出厂预设时，运行 `node ../../dist/cli.mjs prepare --target baseline --scenario stock-preset`，完成验证后用对应命令停止。

## `summarize.mjs` 报告字段

核心不运行也不读取 `report.json`。脚本默认读取 `prepare.json`，从其中的网址查询会话并在本目录写出报告。没有会话时 `session/list` 为空且退出非零；全是空会话时仍写出 `blankFallback: true`。最终文本只取自 `assistant/message`（`replyPreview` 是前 500 个字符），工具名和结果从 `tool/call`、`tool/result` 核对。

- `turnCompleted`、`turnFailed`、`failureCode`、`failureMessage`：来自 `turn/end` 的 `reason.kind` 和结构化错误。
- `calledReviewChecklist`：调用 `review_checklist` 且结果含 `Core Platform checklist`。
- `mentionsTokenLeak`、`mentionsP0`：回复提到 `process.env.TOKEN` 和 `P0`；这些是插件提示，不是最终判定。

## 模型 API 密钥与自定义网关

`model-config.ts` 默认使用 `deepseek-official` / `deepseek-flash`，`reasoningEffort` 为 `"low"`。设置 `PLAYGROUND_MODEL_PROVIDER` 启用自定义行，模型取 `PLAYGROUND_MODEL_ID`（默认 `deepseek-flash`），可选 `PLAYGROUND_MODEL_EFFORT`。

使用本机 OpenAI 兼容网关时，在 `patches.ts` 加 `llm-pi-ai` 行，用这些变量选择路由，`bridge` 模式的 `baseURL` 为 `http://host.docker.internal:<port>/v1`。支持时设置 `PLAYGROUND_MODEL_EFFORT`，否则留空并设置 `reasoning: true`：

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

同时把 `"${LOCAL_LLM_KEY}"` 放进目标 `env` 传给容器。
