# 02 scenario basics

两个普通自然语言场景，不需要安装额外被测插件，用来演示 workspace 种子、截图标记与设置页 `profile.patch` 校验。

通用前置条件、CLI 命令替换方式以及怎么开浏览器跑场景、取证和 `stop` 的完整流程见 [示例总览](../README.md) 与 [验证 skill](../../skills/dsh-web-profile-playground/SKILL.md)。

## 文件

- `playground.config.ts`：加载本目录 `.env`，组装 `runtime.containerCommand`（读 `PLAYGROUND_CONTAINER_COMMAND`）、`targets` 和 `scenarios` glob。
- `targets.ts`：`baseline: {}` 和 `unattended` 两个 target。`unattended` 通过 `env` 传 `${DEEPSEEK_API_KEY}`，并用 `patches.ts` 的 patch 行设置模型与权限。
- `patches.ts`：
  - `modelPatch`：把 `agent-default-model` 设为 `deepseek-official` / `deepseek-flash`、`reasoningEffort: "low"`。
  - `unattendedApprovalPatch`：把 `approval`（`policy: "never"`）和 `permission`（默认预设 `unattended`，`sandbox: "workspace-write"`、`approval: "never"`）写入 `profile.patch`。
  - 文件末尾有注释掉的 `llm-pi-ai` 网关示例。
- `scenarios/workspace-note.ts`：预置 `workspace.files` 和 `workspace.assets`，检查默认 workspace 文件内容和新建会话读取结果。
- `scenarios/settings-page.ts`：检查 Settings 页面上的默认模型和默认权限预设与 `unattended` 的 `profile.patch` 一致。
- `fixtures/sample.txt`：被 `workspace.assets` 复制的文件。

## 运行示例

在本目录先准备好模型 key（推荐 `export DEEPSEEK_API_KEY=...`，或把 `.env.example` 复制成 `.env` 填入），然后：

```sh
dsh-playground list --json
dsh-playground prepare --target unattended --scenario workspace-note --json
# 打开返回的 data.url，按验证 skill 跑完 scenario 后：
dsh-playground stop --target unattended --scenario workspace-note
```

跑 `settings-page` 时换成 `--scenario settings-page` 即可。

也可以改成把 key 写在 `$DSH_HOME/.env`：在 target 的 `dshHome.files` 里写 `".env": "DEEPSEEK_API_KEY=..."`（DSH 会读 `$DSH_HOME/.env` 作为凭据回退，不要在 `.env` 里写 `DSH_HOME`）。

`prepare --json` 返回的宿主目录字段以包 [README](../../README.md#cli-contract) 的 `data` 表为准。如果要让 agent 查会话证据，使用验证 skill 里的会话查询方法或读取 `data.dshHome` 下的 DSH 数据目录（不要到 `data.home` 找会话，那是容器 OS 家目录）。

## 自定义网关的 baseURL

默认 `runtime.networkMode` 是 `"bridge"`，容器里的 `127.0.0.1` 指容器自身。宿主机本地端口上的网关（例如 `http://127.0.0.1:8317/v1`）要在 `profile.patch` 的 `llm-pi-ai` 行里把 `baseURL` 写成 `http://host.docker.internal:8317/v1`（bridge 模式下 CLI 已加 `--add-host host.docker.internal:host-gateway`）。只有 `networkMode: "host"` 时才直接写 `127.0.0.1`。`patches.ts` 末尾有注释好的 `llm-pi-ai` 片段可照抄。
