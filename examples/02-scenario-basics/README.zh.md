# 02 场景基础

<p><a href="./README.md">English</a> · 中文</p>

两个自然语言场景，不需要安装额外的被测插件，用来演示工作区种子配置、截图标记与设置页 `profile.patch` 校验。

共用前提、命令入口以及跑场景与取证的流程见[示例总览](../README.zh.md)与随包[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)。

## 文件

- `playground.config.ts`：加载本目录 `.env`，组装 `runtime.containerCommand`（读取 `PLAYGROUND_CONTAINER_COMMAND`）、`targets` 和 `scenarios` 匹配规则。
- `targets.ts`：`baseline`（空配置）和 `unattended` 两个目标。`unattended` 通过 `env` 传 `${DEEPSEEK_API_KEY}`，并用 `patches.ts` 的 patch 行设置模型与权限。
- `patches.ts`：
  - `modelPatch`：把 `agent-default-model` 设为 `deepseek-official` / `deepseek-flash`、`reasoningEffort: "low"`。
  - `unattendedApprovalPatch`：通过 `profile.patch` 把 `approval` 设为 `policy: "never"`，并把 `permission` 默认预设设为 `unattended`（`sandbox: "workspace-write"`、`approval: "never"`）。
  - 文件末尾有注释掉的 `llm-pi-ai` 网关示例。
- `scenarios/workspace-note.ts`：预置工作区文本文件与资产文件，检查默认工作区内容与新建会话读取的结果。
- `scenarios/settings-page.ts`：检查「设置」页面上的默认模型和默认权限预设与 `unattended` 目标的 `profile.patch` 一致。
- `fixtures/sample.txt`：由 `workspace.assets` 复制的文件。

## 运行示例

先在本目录准备好模型密钥，执行 `export DEEPSEEK_API_KEY=...` 或把 `.env.example` 复制成 `.env` 填入，然后用仓库内构建好的命令行工具按场景 id 启动：

```sh
node ../../dist/cli.mjs prepare --target unattended --scenario workspace-note
```

如果是在已安装本包为开发依赖的其他项目中运行，把 `node ../../dist/cli.mjs` 换成 `pnpm exec dsh-playground`。由验证者按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)驱动页面并对照 `rubric` 判定，完成后用 `stop` 停止工作实例。要跑 `settings-page` 就换成 `--scenario settings-page`。

也可以把密钥写进 `$DSH_HOME/.env`：在目标的 `dshHome.files` 里加一条 `.env` 配置。DSH 会读取 `$DSH_HOME/.env` 作为凭据回退。不要在 `.env` 里写 `DSH_HOME`。

## 自定义网关的 `baseURL`

`runtime.networkMode` 为 `"bridge"` 时，容器里的 `127.0.0.1` 指向容器自身。容器要访问宿主机本机端口上的网关，请在 `profile.patch` 的 `llm-pi-ai` 行里把 `baseURL` 写成 `http://host.docker.internal:<端口>/v1`。当 `networkMode` 为 `"host"` 时才直接写 `127.0.0.1`。`patches.ts` 末尾有注释好的 `llm-pi-ai` 片段可以照抄。
