# 02 scenario basics

两个普通场景，不需要安装任何被测插件。它们验证真实页面，并留下真实的会话证据。

## 文件

- `playground.config.ts`：加载 `.env`、`runtime.containerCommand` 和 `defineConfig` 组装。
- `targets.ts`：`baseline: {}` 和 `unattended` 两个 target；`unattended` 通过 `env` 传 `DEEPSEEK_API_KEY`，`profile.patch` 用 `patches.ts` 的 patch 行组装。
- `patches.ts`：`modelPatch` 设 `agent-default-model` 为 `deepseek-official/deepseek-flash`、`reasoningEffort: "low"`；`unattendedApprovalPatch` 把 approval policy 设为 `never`。注释里还有 `llm-pi-ai` 网关示例。
- `scenarios/workspace-note.ts`：预置 workspace 文件和 asset，检查默认 workspace 与新建会话。
- `scenarios/settings-page.ts`：检查 Settings 页面的模型路由与 `profile.patch` 一致。
- `fixtures/sample.txt`：被 `workspace.assets` 复制的真实小文件。

## 模型 API key 的两种配法

`unattended` 的 `env` 写的是 `DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}"`。CLI 在启动前从宿主环境解析这个引用，读不到就报错。

1. 推荐：在宿主设 `DEEPSEEK_API_KEY`，例如 `export DEEPSEEK_API_KEY=...`。也可以把 `.env.example` 复制成 `.env` 并填 key，`playground.config.ts` 在加载时读它。
2. 另一种：在 target 的 `dshHome.files` 放 `.env`，内容写 `DEEPSEEK_API_KEY=...`（DSH 会读取 `$DSH_HOME/.env` 作为 credential fallback）。不要在 `.env` 里写 `DSH_HOME` 这类 bootstrap-only 变量。

## 运行

在本目录执行：

```sh
dsh-playground doctor
dsh-playground list --json
dsh-playground prepare --target unattended --scenario workspace-note --json
dsh-playground stop --target unattended --scenario workspace-note
```

没有链接包时用 `node ../../dist/cli.mjs` 代替 `dsh-playground`（先在仓库根执行 `vp install && vp run build`）。

`list --json` 的 `data.scenarios` 列出每个 scenario 的 `id`、`file`、`targets`，并返回 `skillPath`。

`prepare --json` 的 `data` 有 `key`、`url`、`home`、`workspace`、`documents`、`stateFile`、`scenarioFile`、`skillPath`。验证 agent 的流程是：读 `scenarioFile` 的 `steps` 和 `rubric`，用自己的浏览器工具打开 `url`，按步骤操作，在 `screenshot` 标记的 `before` / `after` / `both` 边界截完整截图，然后读 `home` 里的会话文件。`rubric` 给验证 agent 判断，不进被测会话。

## 停止与重置

`stop --target <name> --scenario <id>` 停容器并保留文件，可重复执行。`prepare ... --reset` 会先停旧容器，把旧 worker 目录移到 `.dsh-playground/archive/<key>-<timestamp>/`（返回值带 `archiveDir`），再重建。要保留证据就看 archive 目录。

## 自定义网关的 baseURL

默认 `runtime.networkMode` 是 `"bridge"`。容器里的 `127.0.0.1` 和 `localhost` 指容器自己。宿主机本地端口上的网关（比如 `http://127.0.0.1:8317/v1`）要在 `profile.patch` 的 `llm-pi-ai` 行里把 `baseURL` 写成 `http://host.docker.internal:8317/v1`。bridge 模式下 CLI 自动加 `--add-host host.docker.internal:host-gateway`。只有 `networkMode: "host"` 时才能直接写 `127.0.0.1`。CLI 不会改写你的 patch 字符串。`patches.ts` 里有一段注释掉的 `llm-pi-ai` 行可以照抄。
