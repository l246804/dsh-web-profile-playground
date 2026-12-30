# 04 自定义 profile

<p><a href="./README.md">English</a> · 中文</p>

只用演练场的通用种子配置字段定制的 `web` profile，另带一个归插件侧维护的汇总脚本。

共用前提和命令入口见[示例总览](../README.zh.md)。运行场景使用[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)，或执行 `node ../../dist/cli.mjs skill` 获取技能文件路径。

## 演示内容

`teamReviewer` 目标加入带 `review_checklist` 工具的 `team-review-toolkit` 插件，定义 `team-reviewer` 智能体预设，只读挂载 `review-policy` 技能，并把 `team-reviewer` 设为默认预设。`baseline` 目标保留出厂预设，只加模型与权限行，因此 `stock-preset` 场景可以对比两者；这个对照目标只服务于本示例的演示，不是通用必需配置。

## 文件与配置

- `playground.config.ts`：`defineConfig` 入口，读取 `PLAYGROUND_CONTAINER_COMMAND` 和 `PLAYGROUND_NETWORK_MODE`（设为 `host` 时切换为宿主机网络模式），并匹配 `./scenarios/*.ts`。
- `targets.ts`：`baseline`（只有模型与权限 patch）和 `teamReviewer`（完整团队定制）。
- `patches.ts`：`unattendedApproval`、`teamReviewerPresetRow`、`baselineProfilePatch` 和 `teamReviewerProfilePatch`。
- `model-config.ts`：`modelPatch`（默认路由 `deepseek-official` / `deepseek-flash`，`reasoningEffort: "low"`）、`envForModel` 和 `.env` 加载逻辑。
- `plugin/`：`team-review-toolkit` 插件，用 `ctx.tools.register(...)` 注册 `review_checklist` 工具，并从自己那条 `cordis.patch.yml` 行读取 `config.teamName`（`"Core Platform"`）。
- `team-skills/review-policy/SKILL.md`：`review-policy` 团队技能，定义 `P0`、`P1`、`P2` 严重级别。
- `scripts/pack-toolkit.mjs`：用 `pnpm pack` 或 `PLAYGROUND_PACK_COMMAND` 把 `plugin/` 打进 `vendor/`。脚本期望的安装包文件名、`plugin/package.json` 里的版本号和 `targets.ts` 里的 `packages` 路径都指向同一个文件 `vendor/team-review-toolkit-1.0.0.tgz`；升级版本时这三处要一起改。
- `scripts/summarize.mjs`：归本示例维护的报告脚本，见下文。
- `scenarios/custom-reviewer-preset.ts`：id 为 `custom-reviewer-preset`；从 `fixtures/sample-service.ts` 预置 `src/sample-service.ts`，再让智能体按团队规范和检查清单评审该文件；目标为 `teamReviewer`。
- `scenarios/stock-preset.ts`：id 为 `stock-preset`；检查出厂标准预设是否为默认；目标为 `baseline`。
- `fixtures/sample-service.ts`：预置进工作区的示例文件，其中记录 `process.env.TOKEN` 的日志正是评审要发现的问题。

## `teamReviewer` 目标的种子配置

1. `profile.packages`：预装 `pack-toolkit.mjs` 打包出的 `team-review-toolkit-1.0.0.tgz`。
2. `mounts`：把 `./team-skills` 只读挂载到 `/dsh/team-skills`。
3. `profile.patch`：`teamReviewerProfilePatch` 写入以下配置：
   - 一条 `insert` 行声明 `@deepseek-ai/dsh-agent-preset`，定义 `team-reviewer` 预设，包含人设提示词、`agent-instructions`、`tool-fs`、`customSkillDirs` 为 `["/dsh/team-skills"]` 且 `includeDefaultRoots: false` 的 `skill-filesystem` 提供者，以及 `skill` 工具；
   - 把 `agent-preset-registry` 的 `default` 设为 `team-reviewer`；
   - 设置默认模型 `agent-default-model` 与无人值守权限 `approval`、`permission`。
4. `dshHome.files` 和 `profileHome.files`：分别往 `$DSH_HOME/AGENTS.md` 写团队规则，往 `$DSH_HOME/profiles/web/team-profile-notes.md` 写说明文件。

## 运行与验证

按[示例总览](../README.zh.md)完成共用构建后，在本目录执行。

1. 准备模型凭据：把 `.env.example` 复制为 `.env` 并填入 `DEEPSEEK_API_KEY`，或在终端导出 `DEEPSEEK_API_KEY`。`envForModel` 只在宿主机存在密钥时把它传进工作实例，而 `custom-reviewer-preset` 流程需要模型对话。

2. 打包插件：

   ```sh
   node scripts/pack-toolkit.mjs
   ```

   完成标志：脚本退出码为 0，并打印 `pack-toolkit: wrote .../vendor/team-review-toolkit-1.0.0.tgz`。

3. 启动场景，并保存 `prepare --json` 的输出供汇总脚本使用：

   ```sh
   node ../../dist/cli.mjs prepare --target teamReviewer --scenario custom-reviewer-preset --json > prepare.json
   ```

   完成标志：`prepare.json` 里有一行包含 `"ok": true` 和 `data.url` 的 JSON。

4. 按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)驱动场景并判定 `rubric`，暂时不要停止工作实例，下一步还要读取它。
   完成标志：场景会话至少跑完一轮对话，且每个 `rubric` 项都有结论和证据指针。

5. 在工作实例仍运行时执行汇总脚本：

   ```sh
   node scripts/summarize.mjs prepare.json
   cat report.json
   ```

   完成标志：脚本退出码为 0，打印 `summarize: wrote .../report.json`，且 `report.json` 的 `sessions` 条目里包含 `turnCompleted`、`calledReviewChecklist` 和 `replyPreview`。

6. 停止工作实例：

   ```sh
   node ../../dist/cli.mjs stop --target teamReviewer --scenario custom-reviewer-preset
   ```

   完成标志：`stop` 退出码为 0，并打印 `stopped <slug> (target <target>, scenario <scenario>)`。

要对比出厂预设，先执行 `node ../../dist/cli.mjs prepare --target baseline --scenario stock-preset`，按验证技能完成验证，再执行 `node ../../dist/cli.mjs stop --target baseline --scenario stock-preset` 停止。

## `summarize.mjs` 报告字段

这个脚本归本示例自己维护，演练场核心不运行也不读取 `report.json`。脚本从 prepare JSON 里的实例网址查询会话记录，并在本示例目录写出 `report.json`。不传参数时默认读取 `prepare.json`。工作实例里没有任何会话时，`session/list` 返回空列表，脚本以非零状态退出；已有会话但都是空会话时，脚本仍会写出报告，其中 `blankFallback` 为 `true`。

脚本只从 `assistant/message` 事件里提取模型的最终文本（`replyPreview` 为前 500 个字符），并从 `tool/call` 与 `tool/result` 事件里核对工具名和输出，避免把读到的源码误当成模型的回答：

- `turnCompleted`、`turnFailed`、`failureCode`、`failureMessage`：来自 `turn/end` 事件中的 `reason.kind` 与结构化错误信息。
- `calledReviewChecklist`：会话既调用了 `review_checklist`，也收到了包含 `Core Platform checklist` 的工具结果。
- `mentionsTokenLeak`、`mentionsP0`：回复文本提到 `process.env.TOKEN` 泄漏和 `P0` 严重级别。这些字段只是插件侧提示，场景最终判定仍按验证技能流程和截图执行。

## 模型 API 密钥与自定义网关

`model-config.ts` 默认走 `deepseek-official` / `deepseek-flash`，`reasoningEffort` 为 `"low"`。设置 `PLAYGROUND_MODEL_PROVIDER` 会启用自定义路由行，其中模型取 `PLAYGROUND_MODEL_ID`（默认 `deepseek-flash`），并可设置 `PLAYGROUND_MODEL_EFFORT`。

如果要用本机 OpenAI 兼容网关，在 `patches.ts` 的 patch 列表里加一项 `llm-pi-ai` 提供商配置，并用 `PLAYGROUND_MODEL_PROVIDER` 和 `PLAYGROUND_MODEL_ID` 指定模型路由。`bridge` 网络模式下 `baseURL` 写成 `http://host.docker.internal:<port>/v1`。模型支持推理强度时用 `PLAYGROUND_MODEL_EFFORT` 指定；不支持 `reasoningEffort` 的模型则不设置 `PLAYGROUND_MODEL_EFFORT`，并在模型条目里声明 `reasoning: true`：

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

同时把宿主机变量引用 `"${LOCAL_LLM_KEY}"` 加到目标的 `env` 里传给容器。
