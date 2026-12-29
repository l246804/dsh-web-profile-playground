# 01 manual preview

不用写 scenario 的手动预览。`dsh-playground prepare --target <name>` 起一个隔离的 DSH web profile，把 URL 交给人自己打开。

## 文件

- `playground.config.ts`：入口，只做 `defineConfig` 组装。
- `targets.ts`：`clean` 和 `seeded` 两个 target 的定义。
- `env.ts`：`.env` 加载、`apiKeyEnv` 和 `containerCommand`。

## 两个 target

| target | 内容 |
| --- | --- |
| `clean` | 空 seed。只有 core 的隔离基线 |
| `seeded` | `workspace.files`、`workspace.assets`、`dshHome.files`、`home.files`、`profile.patch`、`env` |

`seeded` 的默认 workspace 预置 `README.md`、`notes/todo.md`，并由 `workspace.assets` 把 `fixtures/hello.txt` 复制为 `fixtures/hello.txt`。`dshHome.files` 写 `$DSH_HOME/AGENTS.md`（DSH 会读取它作为全局指令），`home.files` 往操作系统家目录（容器 `~`）写 `.profile`。`profile.patch` 把界面语言设为中文，把默认权限 preset 设为 `unattended`（sandbox 为 `workspace-write`，approval 为 `never`）。想换模型，按 `targets.ts` 里的注释加 `agent-default-model` 行。

## 运行

在本目录执行：

```sh
dsh-playground doctor
dsh-playground image build
dsh-playground prepare --target clean
dsh-playground prepare --target seeded
```

没有链接包时，用 `node ../../dist/cli.mjs` 代替 `dsh-playground`（先在仓库根执行 `vp install && vp run build`）。

`prepare` 打印 `key`、`url`、`home`、`workspace`、`documents`、`stateFile`、`skillPath`（加 `--json` 时是 `data` 里的字段）。打开 `url` 就是真实的 DSH web 页面。

## 传 DEEPSEEK_API_KEY

推荐：在宿主设置环境变量 `DEEPSEEK_API_KEY`，或者把 `.env.example` 复制成 `.env` 并填入 key。`env.ts` 在加载时读 `.env`。`seeded` 的 `env` 写的是 `"${DEEPSEEK_API_KEY}"`，CLI 在启动前从宿主环境解析这个引用，读不到会报错。

没有 key 时配置会省掉 `env`，页面仍能打开，但会话缺少凭据。`.env` 里不要写 `DSH_HOME` 这类 bootstrap 变量。

## 停止

```sh
dsh-playground stop --target clean
dsh-playground stop --target seeded
```

`stop` 只停容器，文件留在 `.dsh-playground/`。`prepare --target seeded --reset` 会先停旧容器，把旧 worker 目录移到 `.dsh-playground/archive/<key>-<timestamp>/`（返回值带 `archiveDir`），再重建。

## 配置要点

- `runtime.containerCommand` 读 `PLAYGROUND_CONTAINER_COMMAND`，默认 `["docker"]`。比如 `PLAYGROUND_CONTAINER_COMMAND="podman" dsh-playground doctor`。
- `scenarios: []`。本示例没有 scenario，传 `--scenario` 会报错。
- 所有相对路径相对 `playground.config.ts` 所在目录解析。
