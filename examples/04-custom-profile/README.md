# 04 自定义组合档案

演示怎样只用 playground 的通用机制，把一个普通 web profile 定制成团队自己的工作台。不需要改 core，也不绑定任何特定插件生态。

## 文件

- `playground.config.ts`：入口，只做 `defineConfig` 组装（`runtime.containerCommand`、`runtime.networkMode`、targets 和 scenarios）。
- `targets.ts`：`baseline` 和 `teamReviewer` 两个 target 的定义。
- `patches.ts`：`unattendedApproval`、`teamReviewerPresetRow` 和组装好的 profile patch 列表。
- `model-config.ts`：模型路由 `modelPatch`、API key `envForModel` 和 `.env` 加载。

`teamReviewer` target 同时用了五种 seed 能力：

1. **`profile.packages`**：装本目录自带的 `plugin/` 包 `team-review-toolkit`，它用零外部依赖的 `ctx.tools.register(...)` 注册了一个自定义模型工具 `review_checklist`，并从自己 patch 行的 `config.teamName` 读取团队名。
2. **`mounts`**：把团队共享的 `./team-skills` 以只读方式挂到容器内 `/dsh/team-skills`，仓库源码不进容器也能用里面的 skill。
3. **`profile.patch`**：
   - 用 `{ insert: [...] }` 声明一行 `@deepseek-ai/dsh-agent-preset`，组成一个叫 `team-reviewer` 的自定义 Agent preset（自带人设提示词、文件读取工具、skill 发现目录 `customSkillDirs: ["/dsh/team-skills"]` 和 `skill` 工具）；
   - 修改 `agent-preset-registry` 把默认 preset 改成 `team-reviewer`；
   - 设置默认模型和无人值守权限，让验证 agent 自己就能把场景跑完。
4. **`dshHome.files` 和 `profileHome.files`**：分别往 `$DSH_HOME/AGENTS.md` 写团队规则文件，往 `$DSH_HOME/profiles/web/team-profile-notes.md` 写 profile 附属说明。
5. **插件侧报告脚本** `scripts/summarize.mjs`：在 playground 之外通过运行中 worker 的内置会话查询 HTTP 接口（`session/list`、`session/events`）读取会话证据，与底层会话存储格式无关；检查会话里是否真的调了 `review_checklist`、是否把 token 泄漏标成了 `P0`，输出 `report.json`。core 完全不感知这个脚本。要在 `dsh-playground stop` 停止 worker 之前运行。

## 准备 tarball

在本目录先打包示例插件（默认调 `pnpm pack`，也可以用 `PLAYGROUND_PACK_COMMAND=npm`）：

```sh
node scripts/pack-toolkit.mjs
```

## 运行

先在仓库根构建 CLI（如果还没构建过）：`vp install && vp run build`。然后在本目录执行（这里用 `node ../../dist/cli.mjs`，装了包或 link 之后可以直接写 `dsh-playground`）：

```sh
node ../../dist/cli.mjs image build
node ../../dist/cli.mjs prepare --target teamReviewer --scenario custom-reviewer-preset --json > prepare.json
node scripts/summarize.mjs prepare.json
cat report.json
```

`summarize.mjs` 通过运行中 worker 的内置会话查询 HTTP 接口读证据，与底层会话存储格式无关；必须在 `dsh-playground stop` 停止 worker 之前运行。

对比基线（不装插件、不改默认 preset）：

```sh
node ../../dist/cli.mjs prepare --target baseline --scenario stock-preset
```

用完停止（确认 `summarize.mjs` 已在 `dsh-playground stop` 之前跑完；文件保留；想重跑加 `--reset`，旧目录会归档到 `.dsh-playground/archive/` 而不是被删除）：

```sh
node ../../dist/cli.mjs stop --all
```

## 模型 API key 与模型路由

- **DeepSeek 官方 key**：把 `.env.example` 复制成 `.env` 填上 `DEEPSEEK_API_KEY`，或者直接 `export DEEPSEEK_API_KEY=...`。`model-config.ts` 的 `envForModel` 会把它通过 `env` 传进容器。
- **自定义模型网关**（例如本机 OpenAI 兼容网关）：默认 bridge 网络下，容器里的 `127.0.0.1` 是容器自己，网关地址要写 `http://host.docker.internal:<port>/v1`。在 `patches.ts` 的 profile patch 列表里加一行 `llm-pi-ai` provider 配置，并用 `PLAYGROUND_MODEL_PROVIDER` / `PLAYGROUND_MODEL_ID` 指定路由（模型路由片段见 `model-config.ts` 的 `modelPatch`；如果自定义模型不支持 `reasoningEffort`，请把该行里的 `reasoningEffort` 删掉，或者声明 `reasoning: true`）：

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

  同时 `env` 里传上 `LOCAL_LLM_KEY: "${LOCAL_LLM_KEY}"`。
