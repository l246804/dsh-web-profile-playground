# 02 场景基础

<p><a href="./README.md">English</a> · 中文</p>

两个自然语言场景，不需要被测插件。共用前提和入口见[示例总览](../README.zh.md)；使用[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)，或执行 `node ../../dist/cli.mjs skill`。

## 演示内容

`workspace-note` 预置默认工作区，检查新会话读取到的内容。`settings-page` 检查「设置」页的模型和权限预设是否与 `unattended` 目标的 `profile.patch` 一致。两个场景都只在 `unattended` 上运行。

## 文件与配置

- `playground.config.ts`：加载 `.env`，用 `PLAYGROUND_CONTAINER_COMMAND` 组装 `runtime.containerCommand`，匹配 `./scenarios/*.ts`。
- `targets.ts`：`baseline` 为空配置、只用于手动查看；`unattended` 声明 `${DEEPSEEK_API_KEY}`，应用 `modelPatch` 和 `unattendedApprovalPatch`。
- `patches.ts`：`modelPatch` 选择 `deepseek-official` / `deepseek-flash`，`reasoningEffort: "low"`；`unattendedApprovalPatch` 设置 `approval.policy: "never"` 和 `unattended` 权限预设（`sandbox: "workspace-write"`、`approval: "never"`）。末尾有注释形式的 `llm-pi-ai` 行。
- `scenarios/workspace-note.ts`：预置 `README.md`、`notes/todo.md`、`fixtures/sample.txt`，前两个步骤标记 `screenshot: "after"`，再让会话列出并读取文件。
- `scenarios/settings-page.ts`：检查设置页模型路由和默认权限预设。
- `fixtures/sample.txt`：由 `workspace.assets` 复制。

## 运行与验证

完成共用构建后在本目录执行。复制 `.env.example` 为 `.env` 并设置 `DEEPSEEK_API_KEY`，或导出变量；`unattended` 固定引用它，宿主变量不存在时 `prepare` 会失败。

```sh
node ../../dist/cli.mjs prepare --target unattended --scenario workspace-note
# prepare 打印 worker <slug>: <url>，slug 是 unattended--workspace-note。
node ../../dist/cli.mjs stop --target unattended --scenario workspace-note
# stop 打印 stopped <slug> (target <target>, scenario <scenario>)。
```

用验证技能操作并判定场景。把 `workspace-note` 换成 `settings-page` 可运行设置页检查。

## 模型凭据

要用 `$DSH_HOME/.env` 代替容器 `env`，在 `dshHome.files` 添加 `.env` 并删除 `unattended` 的 `env` 行。DSH 会把它作为凭据回退。

## 自定义网关 `baseURL`

`bridge` 网络规则见根目录的[容器与网络](../../README.zh.md#containers-and-runtimes)。复制 `patches.ts` 末尾注释的 `llm-pi-ai` 行：`bridge` 用 `http://host.docker.internal:<port>/v1`，`host` 用 `http://127.0.0.1:<port>/v1`。
