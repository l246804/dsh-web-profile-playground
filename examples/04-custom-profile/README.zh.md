# 04 自定义 profile

<p><a href="./README.md">English</a> · 中文</p>

演示只用演练场的通用种子配置机制，把一个普通 `web` profile 定制成团队自己的工作台：自研工具插件、自定义智能体预设、团队技能只读挂载和 profile 附属文件，外加一个插件侧自己的汇总脚本。

通用前置条件、`dsh-playground` 命令的替代写法，以及怎样打开浏览器跑场景、截图和取证的完整流程，统一见[示例总览](../README.zh.md)与[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)（英文版 [SKILL.md](../../skills/dsh-web-profile-playground/SKILL.md)）。本 README 只说明这个示例特有的配置和汇总脚本。

## 文件

- `playground.config.ts`：用 `defineConfig` 组装配置（支持 `PLAYGROUND_NETWORK_MODE=host` 切换网络模式）。
- `targets.ts`：`baseline`（默认预设加模型/权限 patch）和 `teamReviewer`（完整团队定制）两个目标。
- `patches.ts`：`unattendedApproval`、`teamReviewerPresetRow` 和组装好的 profile patch 列表。
- `model-config.ts`：模型路由 `modelPatch`、API 密钥环境变量映射 `envForModel` 和 `.env` 加载。
- `plugin/`：`team-review-toolkit` 插件，用 `ctx.tools.register(...)` 注册自定义工具 `review_checklist`，并从自己的 `cordis.patch.yml` 行 `config.teamName` 读取团队名。
- `team-skills/review-policy/SKILL.md`：团队评审规范技能。
- `scripts/pack-toolkit.mjs`：把 `plugin/` 打包成 `vendor/team-review-toolkit-1.0.0.tgz`。
- `scripts/summarize.mjs`：插件侧自带的汇总脚本，通过运行中工作实例的 HTTP RPC 读取会话记录生成 `report.json`。

`teamReviewer` 目标用到的五种种子配置能力：

1. **`profile.packages`**：预装 `./vendor/team-review-toolkit-1.0.0.tgz`。
2. **`mounts`**：把 `./team-skills` 只读挂到容器内 `/dsh/team-skills`。
3. **`profile.patch`**：
   - 用 `{ insert: [...] }` 声明 `@deepseek-ai/dsh-agent-preset`，定义 `team-reviewer` 预设：人设提示词、文件读取工具、只指向 `/dsh/team-skills` 的技能目录和 `skill` 工具。
   - 把 `agent-preset-registry` 的 `default` 设为 `team-reviewer`。
   - 设置默认模型（`agent-default-model`）与无人值守权限（`approval`、`permission`）。
4. **`dshHome.files` 和 `profileHome.files`**：分别往 `$DSH_HOME/AGENTS.md` 写团队规则，往 `$DSH_HOME/profiles/web/team-profile-notes.md` 写说明文件。
5. **`scripts/summarize.mjs`**：在工作实例外部通过 DSH 会话查询接口读取证据，判断会话是否调用了 `review_checklist`、模型最终回复里是否把令牌（token）泄漏标成了 `P0` 等，输出到本目录的 `report.json`。核心不读取也不格式化这个报告。

## 准备插件安装包

在本目录先打包插件（默认 `pnpm pack`，也可设 `PLAYGROUND_PACK_COMMAND=npm`）：

```sh
node scripts/pack-toolkit.mjs
```

## 运行示例

按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)的流程准备并驱动场景：

1. 准备模型 API 密钥：把 `.env.example` 复制成 `.env` 填好 `DEEPSEEK_API_KEY`，或直接 `export DEEPSEEK_API_KEY=...`。
2. 准备工作实例：`dsh-playground prepare --target teamReviewer --scenario custom-reviewer-preset --json > prepare.json`。
3. **先打开页面跑完场景**：按验证技能的步骤，用浏览器工具打开 `prepare.json` 里的 `data.url`，读取 `data.scenarioFile` 中的 `steps`，在页面上逐条执行，直到智能体完成回复并拿到完整截图和页面证据。
4. **在停止前运行汇总脚本**：工作实例保持运行，在本目录执行：
   ```sh
   node scripts/summarize.mjs prepare.json
   cat report.json
   ```
   `summarize.mjs` 必须在打开过会话、跑过至少一轮对话之后执行（刚 `prepare` 完，还没有任何会话时，`session/list` 为空，脚本会报错退出）。
5. 用完按验证技能停止工作实例（例如 `dsh-playground stop --all`）。文件留在 `.dsh-playground/`；重跑加 `--reset` 时旧目录会归档到 `.dsh-playground/archive/`。

对比基线（不装插件、不改默认预设）：换成 `--target baseline --scenario stock-preset` 按同样流程执行。

### `summarize.mjs` 报告字段

脚本只从 `assistant/message` 事件里提取模型的最终文本（`replyPreview` 为前 500 个字符），从 `tool/call` 和 `tool/result` 事件里核对工具名与工具返回内容（不会把读到的源码或工具输出误当成模型的回答）：

- `turnCompleted` / `turnFailed` / `failureCode` / `failureMessage`：根据 `turn/end` 事件的 `reason.kind` 和结构化错误码填写。
- `calledReviewChecklist`：会话既调用了 `review_checklist` 工具，也收到了包含 `Core Platform checklist` 的工具结果。
- `mentionsTokenLeak` / `mentionsP0`：模型的助手回复文本里提到了令牌（token）泄漏问题以及 `P0` 严重级别。该脚本输出的是插件侧摘要，最终判定仍以验证技能的流程和截图为准。

## 模型 API 密钥与自定义网关

`model-config.ts` 默认走 `deepseek-official` / `deepseek-flash`。如果要用本机 OpenAI 兼容网关，在 `patches.ts` 的 profile patch 列表里加一行 `llm-pi-ai` 提供商（provider）配置（`bridge` 网络下网关地址写 `http://host.docker.internal:<端口>/v1`），并用环境变量 `PLAYGROUND_MODEL_PROVIDER` 和 `PLAYGROUND_MODEL_ID` 指定路由（必要时用 `PLAYGROUND_MODEL_EFFORT` 指定推理强度；若模型不支持 `reasoningEffort` 就不要设它，并在模型条目声明 `reasoning: true`）：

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

同时在目标的 `env` 里加上 `LOCAL_LLM_KEY: "${LOCAL_LLM_KEY}"`。
