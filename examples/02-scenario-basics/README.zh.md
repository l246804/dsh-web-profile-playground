# 02 场景基础

<p><a href="./README.md">English</a> · 中文</p>

两个普通自然语言场景，不需要安装额外的被测插件，用来演示工作区种子配置、截图标记与设置页 `profile.patch` 校验。

通用前置条件、CLI 命令的替代写法，以及怎样打开浏览器跑场景、取证和 `stop` 的完整流程见[示例总览](../README.zh.md)与[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)（英文版 [SKILL.md](../../skills/dsh-web-profile-playground/SKILL.md)）。

## 文件

- `playground.config.ts`：加载本目录 `.env`，组装 `runtime.containerCommand`（读取 `PLAYGROUND_CONTAINER_COMMAND`）、`targets` 和 `scenarios` 匹配模式。
- `targets.ts`：`baseline: {}` 和 `unattended` 两个目标。`unattended` 通过 `env` 传 `${DEEPSEEK_API_KEY}`，并用 `patches.ts` 的 patch 行设置模型与权限。
- `patches.ts`：
  - `modelPatch`：把 `agent-default-model` 设为 `deepseek-official` / `deepseek-flash`、`reasoningEffort: "low"`。
  - `unattendedApprovalPatch`：把 `approval`（`policy: "never"`）和 `permission`（默认预设 `unattended`，`sandbox: "workspace-write"`、`approval: "never"`）写入 `profile.patch`。
  - 文件末尾有注释掉的 `llm-pi-ai` 网关示例。
- `scenarios/workspace-note.ts`：预置 `workspace.files` 和 `workspace.assets`，检查默认工作区文件内容与新建会话读取的结果。
- `scenarios/settings-page.ts`：检查「设置」页面上的默认模型和默认权限预设与 `unattended` 的 `profile.patch` 一致。
- `fixtures/sample.txt`：被 `workspace.assets` 复制的文件。

## 运行示例

在本目录先准备好模型 API 密钥（推荐 `export DEEPSEEK_API_KEY=...`，或把 `.env.example` 复制成 `.env` 填入），然后：

```sh
dsh-playground list --json
dsh-playground prepare --target unattended --scenario workspace-note --json
# 打开返回的 data.url，按验证技能跑完场景后：
dsh-playground stop --target unattended --scenario workspace-note
```

跑 `settings-page` 时换成 `--scenario settings-page` 即可。

也可以把密钥写在 `$DSH_HOME/.env`：在目标的 `dshHome.files` 里写 `".env": "DEEPSEEK_API_KEY=..."`。DSH 会读 `$DSH_HOME/.env` 作为凭据回退。不要在 `.env` 里写 `DSH_HOME`。

`prepare --json` 返回的宿主目录字段以包 [README](../../README.zh.md#cli-contract) 的 `data` 表为准。如果要让智能体查会话证据，使用验证技能里的会话查询方法，或读取 `data.dshHome` 下的 DSH 数据目录（不要到 `data.home` 找会话，那是容器操作系统家目录）。

## 自定义网关的 `baseURL`

`runtime.networkMode` 默认是 `"bridge"`，容器里的 `127.0.0.1` 指容器自身。宿主机本地端口上的网关（例如 `http://127.0.0.1:8317/v1`）要在 `profile.patch` 的 `llm-pi-ai` 行里把 `baseURL` 写成 `http://host.docker.internal:8317/v1`（bridge 模式下 CLI 已加 `--add-host host.docker.internal:host-gateway`）。只有 `networkMode: "host"` 时才直接写 `127.0.0.1`。`patches.ts` 末尾有注释好的 `llm-pi-ai` 片段可照抄。
