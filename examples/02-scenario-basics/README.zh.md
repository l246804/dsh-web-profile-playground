# 02 场景基础

<p><a href="./README.md">English</a> · 中文</p>

两个自然语言场景，不需要安装被测插件。

共用前提和命令入口见[示例总览](../README.zh.md)。运行场景使用[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)，或执行 `node ../../dist/cli.mjs skill` 获取技能文件路径。

## 演示内容

`workspace-note` 预置默认工作区，并检查新建会话读取到的内容。`settings-page` 检查「设置」页面显示的默认模型和默认权限预设是否与 `unattended` 目标的 `profile.patch` 一致。两个场景都只在 `unattended` 目标上运行。

## 文件与配置

- `playground.config.ts`：加载本目录 `.env`，用 `PLAYGROUND_CONTAINER_COMMAND` 组装 `runtime.containerCommand`，并注册 `targets` 与 `./scenarios/*.ts` 匹配规则。
- `targets.ts`：定义空配置的 `baseline` 与 `unattended`。`baseline` 只用于手动查看空白环境，不是场景运行必需。`unattended` 声明 `env` `${DEEPSEEK_API_KEY}`，并应用 `modelPatch` 和 `unattendedApprovalPatch`。
- `patches.ts`：`modelPatch` 把 `agent-default-model` 设为 `deepseek-official` / `deepseek-flash`，`reasoningEffort` 设为 `"low"`。`unattendedApprovalPatch` 把 `approval` 的 `policy` 设为 `"never"`，并把 `permission` 的默认预设设为 `unattended`（`sandbox: "workspace-write"`、`approval: "never"`）。文件末尾有以注释形式给出的 `llm-pi-ai` 网关行。
- `scenarios/workspace-note.ts`：id 为 `workspace-note`；预置 `README.md`、`notes/todo.md` 和 `fixtures/sample.txt`，前两个步骤带 `screenshot: "after"` 标记，再让新建会话列出并读取这些文件。
- `scenarios/settings-page.ts`：id 为 `settings-page`；检查设置页的模型路由与默认权限预设。
- `fixtures/sample.txt`：由 `workspace.assets` 复制的文件。

## 运行与验证

按[示例总览](../README.zh.md)完成共用构建后，在本目录执行。

1. 准备模型凭据：把 `.env.example` 复制为 `.env` 并填入 `DEEPSEEK_API_KEY`，或在终端导出 `DEEPSEEK_API_KEY`。`unattended` 在 `env` 里固定声明 `${DEEPSEEK_API_KEY}`，所以 `prepare` 之前就要设置好宿主机变量。

2. 启动场景：

   ```sh
   node ../../dist/cli.mjs prepare --target unattended --scenario workspace-note
   ```

   完成标志：`prepare` 退出码为 0，并打印 `worker <slug>: <url>`，`slug` 为 `unattended--workspace-note`。

3. 按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)驱动页面并判定场景。
   完成标志：每个 `rubric` 项都有结论和证据指针。

4. 停止工作实例：

   ```sh
   node ../../dist/cli.mjs stop --target unattended --scenario workspace-note
   ```

   完成标志：`stop` 退出码为 0，并打印 `stopped <slug> (target <target>, scenario <scenario>)`。

要跑设置页检查，把上述命令里的 `--scenario` 换成 `settings-page`。

## 模型凭据

如果想把密钥放进 `$DSH_HOME/.env` 而不是容器的 `env`，在 `dshHome.files` 里加一条 `.env` 配置，并去掉 `unattended` 的 `env` 行。DSH 会读取 `$DSH_HOME/.env` 作为凭据回退。

## 自定义网关的 `baseURL`

`bridge` 网络模式以及容器访问宿主机网关的规则见根目录说明的[容器与网络](../../README.zh.md#containers-and-runtimes)章节。`patches.ts` 末尾有以注释形式给出的 `llm-pi-ai` 行，可以直接照抄。`bridge` 模式下 `baseURL` 写成 `http://host.docker.internal:<port>/v1`；`host` 模式下可以直接写 `http://127.0.0.1:<port>/v1`，注释里也有说明。
