# 02 场景基础

<p><a href="./README.md">English</a> · 中文</p>

两个自然语言场景，不需要安装额外的被测插件，用来演示工作区种子配置、截图标记与设置页 `profile.patch` 校验。

共用前提、命令入口以及跑场景与取证的流程见[示例总览](../README.zh.md)与随包[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)。

## 文件

- `playground.config.ts`：加载本目录 `.env`，组装 `runtime.containerCommand`、`targets` 和 `scenarios` 匹配规则，其中 `runtime.containerCommand` 读取 `PLAYGROUND_CONTAINER_COMMAND`。
- `targets.ts`：定义空配置的 `baseline` 与 `unattended` 两个目标。`unattended` 通过 `env` 传 `${DEEPSEEK_API_KEY}`，并用 `patches.ts` 的 patch 行设置模型与权限。
- `patches.ts`：
  - `modelPatch`：把 `agent-default-model` 的 `provider` 和 `model` 设为 `deepseek-official` / `deepseek-flash`，`reasoningEffort` 设为 `"low"`。
  - `unattendedApprovalPatch`：通过 `profile.patch` 把 `approval` 的 `policy` 设为 `"never"`，并把 `permission` 的默认预设设为 `unattended`（`sandbox: "workspace-write"`、`approval: "never"`）。
  - 文件末尾有注释掉的 `llm-pi-ai` 网关示例。
- `scenarios/workspace-note.ts`：预置工作区文本文件与资产文件，检查默认工作区内容与新建会话读取的结果。
- `scenarios/settings-page.ts`：检查「设置」页面上的默认模型和默认权限预设与 `unattended` 目标的 `profile.patch` 一致。
- `fixtures/sample.txt`：由 `workspace.assets` 复制的文件。

## 运行示例

先在本目录准备好模型密钥，执行 `export DEEPSEEK_API_KEY=...` 或把 `.env.example` 复制成 `.env` 填入，然后用仓库内构建好的命令行工具按场景 id 启动：

```sh
node ../../dist/cli.mjs prepare --target unattended --scenario workspace-note
```

如果是在已安装本包为开发依赖的其他项目中运行，把 `node ../../dist/cli.mjs` 换成 `pnpm exec dsh-wpp`。由验证智能体按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)驱动页面并对照 `rubric` 判定，完成后用 `stop` 停止工作实例。要跑 `settings-page` 就换成 `--scenario settings-page`。

也可以把密钥写进 `$DSH_HOME/.env`：在目标的 `dshHome.files` 里加一条 `.env` 配置。DSH 会读取 `$DSH_HOME/.env` 作为凭据回退。不要在 `.env` 里写 `DSH_HOME`。

## 自定义网关的 `baseURL`

`bridge` 网络模式下的网络与网关访问规则见根 README 的[容器与网络](../../README.zh.md#containers-and-runtimes)章节。`patches.ts` 末尾有以注释形式给出的 `llm-pi-ai` 示例，可以直接照抄，其中宿主机网关 `baseURL` 写成 `http://host.docker.internal:<port>/v1`。
