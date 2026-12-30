# 04 自定义 profile

<p><a href="./README.md">English</a> · 中文</p>

演示只用演练场的通用种子配置机制，把一个普通的 `web` profile 定制成团队自己的工作台：自研工具插件、自定义智能体预设、团队技能只读挂载、`dshHome` 与 `profileHome` 文件。另附带一个插件侧自己的汇总脚本。

共用前提、命令入口以及跑场景与取证的流程见[示例总览](../README.zh.md)和随包[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)。本文件只说明这个示例特有的内容。

## 文件

- `playground.config.ts`：用 `defineConfig` 组装配置，`PLAYGROUND_NETWORK_MODE=host` 时切换为宿主机网络模式。
- `targets.ts`：`baseline` 与 `teamReviewer` 两个目标，前者用默认预设加模型与权限 `patch`，后者做完整团队定制。
- `patches.ts`：`unattendedApproval`、`teamReviewerPresetRow` 和组装好的 `profile` patch 列表。
- `model-config.ts`：模型路由 `modelPatch`、API 密钥映射 `envForModel` 和 `.env` 加载逻辑。
- `plugin/`：`team-review-toolkit` 插件，用 `ctx.tools.register(...)` 注册自定义工具 `review_checklist`，团队名从自己那条 `cordis.patch.yml` 行的 `config.teamName` 读取。
- `team-skills/review-policy/SKILL.md`：团队评审规范技能。
- `scripts/pack-toolkit.mjs`：把 `plugin/` 打包到 `vendor/`。脚本期望的安装包文件名、`plugin/package.json` 里的版本号和 `targets.ts` 里的 `packages` 路径都绑定在同一个文件名上，升级插件版本时这三处要一起改。

## `teamReviewer` 目标的种子配置

1. **`profile.packages`**：预装 `pack-toolkit.mjs` 打包出的 `team-review-toolkit` 安装包。
2. **`mounts`**：把 `./team-skills` 只读挂载到容器内 `/dsh/team-skills`。
3. **`profile.patch`**：
   - 用 `{ insert: [...] }` 声明 `@deepseek-ai/dsh-agent-preset`，定义 `team-reviewer` 预设，包含人设提示词、文件读取工具、指向 `/dsh/team-skills` 的技能目录和 `skill` 工具。
   - 把 `agent-preset-registry` 的 `default` 设为 `team-reviewer`。
   - 设置默认模型 `agent-default-model` 与无人值守权限 `approval`、`permission`。
4. **`dshHome.files` 和 `profileHome.files`**：分别往 `$DSH_HOME/AGENTS.md` 写团队规则，往 `$DSH_HOME/profiles/web/team-profile-notes.md` 写说明文件。

## 准备插件安装包

先在本目录执行 `node scripts/pack-toolkit.mjs` 打包插件。默认运行 `pnpm pack`，设置 `PLAYGROUND_PACK_COMMAND=npm` 可改用 `npm`。

## 运行示例

先准备好模型密钥，例如把 `.env.example` 复制成 `.env` 填入 `DEEPSEEK_API_KEY`，或直接在终端导出环境变量，再按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)在 `teamReviewer` 目标上准备 `custom-reviewer-preset` 场景并用浏览器驱动执行。要对比没有插件和自定义预设的默认表现，改跑 `baseline` 目标上的 `stock-preset` 场景。

在场景已经打开会话、至少跑完一轮对话之后，并在停止工作实例之前，于实例运行期间执行本示例自带的汇总脚本：

```sh
node scripts/summarize.mjs <prepare-json-file>
cat report.json
```

把 `prepare --json` 的输出保存到文件后作为 `<prepare-json-file>` 传入。脚本会从其中的实例网址查询会话记录，并在本示例目录写出 `report.json`。工作实例里还没有任何会话时，`session/list` 返回空列表，脚本会直接报错退出；已经创建但还没跑对话轮次的会话仍会生成报告，报告里 `blankFallback` 为 `true`。

### `summarize.mjs` 报告字段

这个脚本归本示例自己维护，演练场核心不运行也不格式化 `report.json`。脚本只从 `assistant/message` 事件里提取模型的最终文本（`replyPreview` 为前 500 个字符），并从 `tool/call` 与 `tool/result` 事件里核对工具名与返回内容，避免把读到的源码或工具输出误当成模型的回答：

- `turnCompleted` / `turnFailed` / `failureCode` / `failureMessage`：根据 `turn/end` 事件中的 `reason.kind` 与结构化错误信息填写。
- `calledReviewChecklist`：会话既调用了 `review_checklist` 工具，也收到了包含 `Core Platform checklist` 的工具结果。
- `mentionsTokenLeak` / `mentionsP0`：助手的回复文本里提到了 `process.env.TOKEN` 泄漏和 `P0` 严重级别。该字段只是插件侧提示，场景最终判定仍以验证技能流程和截图为准。

## 模型 API 密钥与自定义网关

`model-config.ts` 默认走 `deepseek-official` / `deepseek-flash`。如果要用本机 OpenAI 兼容网关，在 `patches.ts` 的 patch 列表里加一项 `llm-pi-ai` 提供商配置，并在 `networkMode` 为 `"bridge"` 时把 `baseURL` 写成 `http://host.docker.internal:<port>/v1`。然后用 `PLAYGROUND_MODEL_PROVIDER` 和 `PLAYGROUND_MODEL_ID` 环境变量指定模型路由。模型支持推理强度时可用 `PLAYGROUND_MODEL_EFFORT` 指定；不支持 `reasoningEffort` 的模型则不要设置 `PLAYGROUND_MODEL_EFFORT`，并在模型条目里声明 `reasoning: true`：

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
